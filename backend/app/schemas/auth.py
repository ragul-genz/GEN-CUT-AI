from pydantic import BaseModel, ConfigDict, EmailStr, Field


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=255)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RefreshTokenRequest(BaseModel):
    refresh_token: str | None = None


class GoogleAuthUrlResponse(BaseModel):
    configured: bool
    authorization_url: str | None = None
    state: str
    message: str


class GoogleOAuthCallbackRequest(BaseModel):
    code: str = Field(min_length=4)
    state: str = Field(min_length=4)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=8)
    new_password: str = Field(min_length=8, max_length=128)


class VerifyEmailRequest(BaseModel):
    email: EmailStr | None = None
    token: str | None = None
    code: str | None = Field(default=None, min_length=6, max_length=6)


class ResendVerificationRequest(BaseModel):
    email: EmailStr


class TwoFactorVerifyRequest(BaseModel):
    code: str = Field(min_length=6, max_length=12)
    challenge_token: str | None = None


class TwoFactorSetupResponse(BaseModel):
    secret: str
    otpauth_uri: str
    recovery_codes: list[str]


class AuthUserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    full_name: str
    auth_provider: str
    role: str
    plan_tier: str
    email_verified: bool
    two_factor_enabled: bool


class AuthTokenResponse(BaseModel):
    user: AuthUserRead | None = None
    access_token: str | None = None
    refresh_token: str | None = None
    token_type: str = "bearer"
    requires_two_factor: bool = False
    challenge_token: str | None = None
    verification_token: str | None = None


class AuthMessageResponse(BaseModel):
    status: str = "ok"
    message: str
    dev_token: str | None = None
