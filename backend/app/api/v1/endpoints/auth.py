import base64
import hashlib
import hmac
import secrets
import struct
import time
from typing import Annotated
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import (
    REFRESH_COOKIE_NAME,
    SESSION_COOKIE_NAME,
    AuthenticatedUser,
    create_access_token,
    create_purpose_token,
    create_refresh_token,
    get_current_user,
    hash_password,
    verify_password,
    verify_purpose_token,
    verify_refresh_token,
)
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import (
    AuthMessageResponse,
    AuthTokenResponse,
    AuthUserRead,
    ForgotPasswordRequest,
    GoogleAuthUrlResponse,
    GoogleOAuthCallbackRequest,
    LoginRequest,
    RefreshTokenRequest,
    RegisterRequest,
    ResendVerificationRequest,
    ResetPasswordRequest,
    TwoFactorSetupResponse,
    TwoFactorVerifyRequest,
    VerifyEmailRequest,
)

router = APIRouter()


def _attach_session_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    """Set HttpOnly SameSite cookies for secure browser session persistence."""
    secure_cookie = settings.ENVIRONMENT == "production"
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=access_token,
        httponly=True,
        samesite="lax",
        secure=secure_cookie,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
    )
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        samesite="lax",
        secure=secure_cookie,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path="/",
    )


def _clear_session_cookies(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE_NAME, path="/")
    response.delete_cookie(REFRESH_COOKIE_NAME, path="/")


def _compute_totp(secret: str, for_time: int | None = None, step: int = 30) -> str:
    """Compute a standard RFC 6238 6-digit TOTP code from an unpadded Base32 secret."""
    padded = secret.strip().upper()
    padded += "=" * ((8 - len(padded) % 8) % 8)
    key = base64.b32decode(padded, casefold=True)
    counter = int((for_time if for_time is not None else time.time()) // step)
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = (struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF) % 1_000_000
    return f"{code_int:06d}"


def _verify_totp(secret: str | None, code: str, window: int = 1) -> bool:
    """Validate a 6-digit TOTP code against a stored Base32 secret within +-1 step."""
    if not secret:
        return False
    clean = code.strip()
    if len(clean) != 6 or not clean.isdigit():
        return False
    now = int(time.time())
    try:
        for offset in range(-window, window + 1):
            expected = _compute_totp(secret, for_time=now + offset * 30)
            if hmac.compare_digest(expected, clean):
                return True
    except Exception:
        return False
    return False


def _email_verification_code(user: User) -> str:
    """Derive a deterministic HMAC-SHA256 6-digit verification OTP bound to user identity."""
    msg = f"email_otp:{user.id}:{user.email}:{user.created_at.isoformat()}".encode("utf-8")
    digest = hmac.new(settings.JWT_SECRET_KEY.encode("utf-8"), msg, hashlib.sha256).digest()
    val = int.from_bytes(digest[:4], "big") % 1_000_000
    return f"{val:06d}"


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
async def register_user(
    payload: RegisterRequest,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthTokenResponse:
    """Register a new creator account and issue an email verification token."""
    normalized_email = payload.email.lower().strip()
    existing = await db.scalar(select(User).where(User.email == normalized_email))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=normalized_email,
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(payload.password),
        auth_provider="local",
        role="user",
        plan_tier="starter",
        email_verified=False,
        two_factor_enabled=False,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    from app.services.credit_engine import CreditEngine
    await CreditEngine.ensure_user_account(db, user.id, commit=True)

    access_token = create_access_token(user.id, user.email, user.role)
    refresh_token = create_refresh_token(user.id)
    verification_token = create_purpose_token(user.email, "email_verification", expires_minutes=60)
    _attach_session_cookies(response, access_token, refresh_token)

    return AuthTokenResponse(
        user=AuthUserRead.model_validate(user),
        access_token=access_token,
        refresh_token=refresh_token,
        verification_token=verification_token if settings.DEBUG else None,
    )


@router.post("/login", response_model=AuthTokenResponse)
async def login_user(
    payload: LoginRequest,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthTokenResponse:
    """Authenticate credentials and return JWT + secure cookies or a 2FA challenge."""
    normalized_email = payload.email.lower().strip()
    user = await db.scalar(select(User).where(User.email == normalized_email))
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated.",
        )

    if user.two_factor_enabled:
        challenge_token = create_purpose_token(user.id, "two_factor_login", expires_minutes=10)
        return AuthTokenResponse(
            requires_two_factor=True,
            challenge_token=challenge_token,
        )

    access_token = create_access_token(user.id, user.email, user.role)
    refresh_token = create_refresh_token(user.id)
    _attach_session_cookies(response, access_token, refresh_token)

    return AuthTokenResponse(
        user=AuthUserRead.model_validate(user),
        access_token=access_token,
        refresh_token=refresh_token,
    )


@router.post("/refresh", response_model=AuthTokenResponse)
async def refresh_session(
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: RefreshTokenRequest | None = None,
    refresh_cookie: Annotated[str | None, Cookie(alias=REFRESH_COOKIE_NAME)] = None,
) -> AuthTokenResponse:
    """Issue a fresh access token using a valid refresh token."""
    raw_refresh = (payload.refresh_token if payload else None) or refresh_cookie
    if not raw_refresh:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing refresh token.",
        )

    user_id = verify_refresh_token(raw_refresh)
    user = await db.scalar(select(User).where(User.id == user_id))
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account unavailable.",
        )

    new_access = create_access_token(user.id, user.email, user.role)
    new_refresh = create_refresh_token(user.id)
    _attach_session_cookies(response, new_access, new_refresh)
    return AuthTokenResponse(
        user=AuthUserRead.model_validate(user),
        access_token=new_access,
        refresh_token=new_refresh,
    )


@router.post("/logout", response_model=AuthMessageResponse)
async def logout_user(response: Response) -> AuthMessageResponse:
    """Clear HttpOnly session and refresh cookies."""
    _clear_session_cookies(response)
    return AuthMessageResponse(message="Signed out securely.")


@router.get("/oauth/google/url", response_model=GoogleAuthUrlResponse)
async def get_google_oauth_url() -> GoogleAuthUrlResponse:
    """Build a CSRF-protected Google OAuth 2.0 authorization URL."""
    state = create_purpose_token("google_oauth", "oauth_state", expires_minutes=10)
    if not settings.GOOGLE_CLIENT_ID:
        return GoogleAuthUrlResponse(
            configured=False,
            authorization_url=None,
            state=state,
            message="Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to activate Google OAuth.",
        )

    params = urlencode(
        {
            "client_id": settings.GOOGLE_CLIENT_ID,
            "redirect_uri": settings.GOOGLE_REDIRECT_URI,
            "response_type": "code",
            "scope": "openid email profile",
            "access_type": "offline",
            "prompt": "select_account",
            "state": state,
        }
    )
    return GoogleAuthUrlResponse(
        configured=True,
        authorization_url=f"https://accounts.google.com/o/oauth2/v2/auth?{params}",
        state=state,
        message="Google OAuth ready.",
    )


@router.post("/oauth/google/callback", response_model=AuthTokenResponse)
async def google_oauth_callback(
    payload: GoogleOAuthCallbackRequest,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthTokenResponse:
    """Exchange Google authorization code for a verified GEN CUT AI session."""
    verify_purpose_token(payload.state, "oauth_state")
    if not (settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET):
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Google OAuth client credentials are not configured on the server.",
        )

    async with httpx.AsyncClient(timeout=10.0) as client:
        token_resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": payload.code,
                "client_id": settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "redirect_uri": settings.GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
            },
        )
        if token_resp.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Failed to verify Google authorization code.",
            )
        access_google = token_resp.json().get("access_token")
        profile_resp = await client.get(
            "https://www.googleapis.com/oauth2/v3/userinfo",
            headers={"Authorization": f"Bearer {access_google}"},
        )
        if profile_resp.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Unable to retrieve Google profile.",
            )
        profile = profile_resp.json()

    email = str(profile.get("email", "")).lower().strip()
    sub = str(profile.get("sub", ""))
    full_name = str(profile.get("name", email.split("@")[0]))
    if not email:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Google account missing email.")

    user = await db.scalar(select(User).where(User.email == email))
    if not user:
        user = User(
            email=email,
            full_name=full_name,
            hashed_password=None,
            auth_provider="google",
            oauth_subject=sub,
            role="user",
            plan_tier="starter",
            email_verified=bool(profile.get("email_verified", True)),
        )
        db.add(user)
    else:
        user.oauth_subject = user.oauth_subject or sub
        user.email_verified = True

    await db.commit()
    await db.refresh(user)

    access_token = create_access_token(user.id, user.email, user.role)
    refresh_token = create_refresh_token(user.id)
    _attach_session_cookies(response, access_token, refresh_token)

    return AuthTokenResponse(
        user=AuthUserRead.model_validate(user),
        access_token=access_token,
        refresh_token=refresh_token,
    )


@router.post("/forgot-password", response_model=AuthMessageResponse)
async def forgot_password(
    payload: ForgotPasswordRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthMessageResponse:
    """Issue a password reset token without leaking account existence."""
    normalized_email = payload.email.lower().strip()
    user = await db.scalar(select(User).where(User.email == normalized_email))
    dev_token = None
    if user:
        dev_token = create_purpose_token(user.email, "password_reset", expires_minutes=30)

    return AuthMessageResponse(
        message="If an account exists for that email, reset instructions have been sent.",
        dev_token=dev_token if settings.DEBUG else None,
    )


@router.post("/reset-password", response_model=AuthMessageResponse)
async def reset_password(
    payload: ResetPasswordRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthMessageResponse:
    """Validate reset token and update user password hash."""
    email = verify_purpose_token(payload.token, "password_reset")
    user = await db.scalar(select(User).where(User.email == email))
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User account not found.",
        )

    user.hashed_password = hash_password(payload.new_password)
    await db.commit()
    return AuthMessageResponse(message="Password has been updated. You may now sign in.")


@router.post("/verify-email", response_model=AuthMessageResponse)
async def verify_email(
    payload: VerifyEmailRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthMessageResponse:
    """Confirm user email ownership via signed verification token or cryptographic 6-digit OTP."""
    if payload.token:
        target_email = verify_purpose_token(payload.token, "email_verification")
        user = await db.scalar(select(User).where(User.email == target_email))
        if not user:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")
    elif payload.email and payload.code and len(payload.code) == 6:
        target_email = payload.email.lower().strip()
        user = await db.scalar(select(User).where(User.email == target_email))
        if not user or not hmac.compare_digest(_email_verification_code(user), payload.code.strip()):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid email verification code.",
            )
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide a valid verification token or 6-digit verification code.",
        )

    user.email_verified = True
    await db.commit()
    return AuthMessageResponse(message="Email address verified successfully.")


@router.post("/resend-verification", response_model=AuthMessageResponse)
async def resend_verification(
    payload: ResendVerificationRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthMessageResponse:
    """Re-issue an email verification token for an unverified user."""
    normalized_email = payload.email.lower().strip()
    user = await db.scalar(select(User).where(User.email == normalized_email))
    dev_token = None
    if user and not user.email_verified:
        dev_token = create_purpose_token(user.email, "email_verification", expires_minutes=60)

    return AuthMessageResponse(
        message="Verification instructions sent if the account is pending verification.",
        dev_token=dev_token if settings.DEBUG else None,
    )


@router.post("/2fa/setup", response_model=TwoFactorSetupResponse)
async def setup_two_factor(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TwoFactorSetupResponse:
    """Generate a Base32 authenticator secret and backup recovery codes."""
    user = await db.scalar(select(User).where(User.id == current_user.user_id))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    raw_secret = base64.b32encode(secrets.token_bytes(20)).decode("utf-8").rstrip("=")
    user.two_factor_secret = raw_secret
    await db.commit()

    recovery_codes = [
        f"{secrets.token_hex(2).upper()}-{secrets.token_hex(2).upper()}"
        for _ in range(8)
    ]
    otpauth_uri = (
        f"otpauth://totp/GEN%20CUT%20AI:{user.email}"
        f"?secret={raw_secret}&issuer=GEN%20Z%20Neural-X"
    )
    return TwoFactorSetupResponse(
        secret=raw_secret,
        otpauth_uri=otpauth_uri,
        recovery_codes=recovery_codes,
    )


@router.post("/2fa/confirm", response_model=AuthMessageResponse)
async def confirm_two_factor_enrollment(
    payload: TwoFactorVerifyRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthMessageResponse:
    """Verify the first TOTP authenticator code and activate 2FA on the user account."""
    user = await db.scalar(select(User).where(User.id == current_user.user_id))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    if not _verify_totp(user.two_factor_secret, payload.code.replace("-", "").strip()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid authenticator verification code.",
        )
    user.two_factor_enabled = True
    await db.commit()
    return AuthMessageResponse(message="Two-factor authentication is now enabled.")


@router.post("/2fa/verify", response_model=AuthTokenResponse)
async def verify_two_factor(
    payload: TwoFactorVerifyRequest,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthTokenResponse:
    """Complete 2FA login challenge after cryptographic TOTP verification."""
    clean_code = payload.code.replace("-", "").strip()
    if len(clean_code) != 6 or not clean_code.isdigit():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid 2FA verification code.",
        )

    if not payload.challenge_token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing 2FA challenge token.",
        )

    user_id = verify_purpose_token(payload.challenge_token, "two_factor_login")
    user = await db.scalar(select(User).where(User.id == user_id))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if not _verify_totp(user.two_factor_secret, clean_code):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect 2FA verification code.",
        )

    access_token = create_access_token(user.id, user.email, user.role)
    refresh_token = create_refresh_token(user.id)
    _attach_session_cookies(response, access_token, refresh_token)

    return AuthTokenResponse(
        user=AuthUserRead.model_validate(user),
        access_token=access_token,
        refresh_token=refresh_token,
    )


@router.post("/2fa/disable", response_model=AuthMessageResponse)
async def disable_two_factor(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthMessageResponse:
    """Disable two-factor authentication for the authenticated user."""
    user = await db.scalar(select(User).where(User.id == current_user.user_id))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    user.two_factor_enabled = False
    user.two_factor_secret = None
    await db.commit()
    return AuthMessageResponse(message="Two-factor authentication has been disabled.")


@router.get("/me", response_model=AuthUserRead)
async def read_current_user(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthUserRead:
    """Return the authenticated user's profile."""
    user = await db.scalar(select(User).where(User.id == current_user.user_id))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    return AuthUserRead.model_validate(user)
