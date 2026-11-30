import hashlib
import hmac
import json
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import AuthenticatedUser, get_current_user
from app.db.session import get_db
from app.models.billing import SubscriptionPlan
from app.schemas.billing import (
    BillingOverviewRead,
    CheckoutResponse,
    CreditBalanceRead,
    CreditTransactionRead,
    SubscriptionChangeRequest,
    SubscriptionPlanRead,
    UserSubscriptionRead,
)
from app.services.credit_engine import CreditEngine, get_pricing_rules

router = APIRouter()


def _to_subscription_read(sub: Any, plan: SubscriptionPlan) -> UserSubscriptionRead:
    return UserSubscriptionRead(
        id=sub.id,
        user_id=sub.user_id,
        plan_id=plan.id,
        plan_code=plan.code,
        plan_name=plan.name,
        status=sub.status,
        billing_cycle=sub.billing_cycle,
        current_period_start=sub.current_period_start,
        current_period_end=sub.current_period_end,
        cancel_at_period_end=sub.cancel_at_period_end,
        provider=sub.provider,
        monthly_credits=plan.monthly_credits,
        max_projects=plan.max_projects,
        max_resolution=plan.max_resolution,
    )


def _is_razorpay_configured() -> bool:
    return bool(
        settings.PAYMENT_PROVIDER == "razorpay"
        and settings.RAZORPAY_KEY_ID.strip()
        and settings.RAZORPAY_KEY_SECRET.strip()
    )


@router.get("/plans", response_model=list[SubscriptionPlanRead])
async def list_subscription_plans(
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[SubscriptionPlanRead]:
    """List active subscription tiers (Free, Pro, Business)."""
    await CreditEngine.ensure_default_plans(db)
    await db.commit()
    rows = (
        await db.scalars(
            select(SubscriptionPlan)
            .where(SubscriptionPlan.is_active.is_(True))
            .order_by(SubscriptionPlan.monthly_price_cents.asc())
        )
    ).all()
    return [SubscriptionPlanRead.model_validate(r) for r in rows]


@router.get("/summary", response_model=BillingOverviewRead)
async def get_billing_summary(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BillingOverviewRead:
    """Return real database-backed credit balance, subscription, and monthly usage analytics."""
    bal, sub, plan = await CreditEngine.ensure_user_account(db, current_user.user_id, commit=True)
    usage = await CreditEngine.get_monthly_usage_stats(db, current_user.user_id)

    return BillingOverviewRead(
        balance=CreditBalanceRead(
            user_id=bal.user_id,
            available_credits=bal.available_credits,
            reserved_credits=bal.reserved_credits,
            lifetime_granted=bal.lifetime_granted,
            lifetime_used=bal.lifetime_used,
            lifetime_refunded=bal.lifetime_refunded,
            low_credit_threshold=bal.low_credit_threshold,
            is_low_credit=bal.available_credits <= bal.low_credit_threshold,
        ),
        subscription=_to_subscription_read(sub, plan),
        monthly_credits_used=usage["monthly_credits_used"],
        monthly_credits_refunded=usage["monthly_credits_refunded"],
        monthly_ai_jobs=usage["monthly_ai_jobs"],
        monthly_render_jobs=usage["monthly_render_jobs"],
        usage_breakdown=usage["breakdown"],
        pricing_rules=get_pricing_rules(),
        payment_provider=settings.PAYMENT_PROVIDER,
        payment_configured=_is_razorpay_configured(),
    )


@router.get("/transactions", response_model=list[CreditTransactionRead])
async def list_billing_transactions(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    limit: int = Query(default=50, ge=1, le=200),
) -> list[CreditTransactionRead]:
    """List immutable credit ledger transactions for the authenticated user."""
    await CreditEngine.ensure_user_account(db, current_user.user_id, commit=True)
    rows = await CreditEngine.list_transactions(db, current_user.user_id, limit=limit)
    return [CreditTransactionRead.model_validate(r) for r in rows]


@router.post("/checkout", response_model=CheckoutResponse)
async def create_subscription_checkout(
    payload: SubscriptionChangeRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CheckoutResponse:
    """
    Switch to Free directly or initiate Razorpay order checkout for paid tiers.
    Never pretends a paid upgrade completed when payment credentials are absent.
    """
    plans = await CreditEngine.ensure_default_plans(db)
    target_plan = plans.get(payload.plan_code)
    if not target_plan:
        raise HTTPException(status_code=404, detail="Selected subscription plan not found.")

    if payload.plan_code == "free":
        sub, plan = await CreditEngine.assign_plan(
            db,
            user_id=current_user.user_id,
            plan_code="free",
            billing_cycle=payload.billing_cycle,
            grant_credits=False,
            provider="internal",
        )
        return CheckoutResponse(
            status="completed",
            provider="internal",
            configured=True,
            requires_payment=False,
            amount_cents=0,
            currency=plan.currency,
            plan_code=plan.code,
            billing_cycle=payload.billing_cycle,
            message="Switched to Free plan.",
            subscription=_to_subscription_read(sub, plan),
        )

    amount_cents = (
        target_plan.annual_price_cents * 12
        if payload.billing_cycle == "annual"
        else target_plan.monthly_price_cents
    )

    if not _is_razorpay_configured():
        return CheckoutResponse(
            status="provider_not_configured",
            provider=settings.PAYMENT_PROVIDER,
            configured=False,
            requires_payment=True,
            amount_cents=amount_cents,
            currency=target_plan.currency,
            plan_code=target_plan.code,
            billing_cycle=payload.billing_cycle,
            message=(
                "Payment provider (Razorpay) is not configured in this environment. "
                "Configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET or ask an Admin to assign your plan."
            ),
        )

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                "https://api.razorpay.com/v1/orders",
                auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET),
                json={
                    "amount": amount_cents,
                    "currency": target_plan.currency,
                    "receipt": f"gencut_{current_user.user_id[:8]}_{target_plan.code}",
                    "notes": {
                        "user_id": current_user.user_id,
                        "plan_code": target_plan.code,
                        "billing_cycle": payload.billing_cycle,
                    },
                },
            )
        if resp.status_code >= 400:
            raise HTTPException(
                status_code=502,
                detail=f"Razorpay order creation failed ({resp.status_code}).",
            )
        order = resp.json()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Razorpay connection error: {exc}") from exc

    return CheckoutResponse(
        status="order_created",
        provider="razorpay",
        configured=True,
        requires_payment=True,
        order_id=order.get("id"),
        key_id=settings.RAZORPAY_KEY_ID,
        amount_cents=amount_cents,
        currency=target_plan.currency,
        plan_code=target_plan.code,
        billing_cycle=payload.billing_cycle,
        message="Razorpay order created. Complete payment to activate plan.",
    )


@router.post("/webhooks/razorpay")
async def handle_razorpay_webhook(
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    x_razorpay_signature: str | None = Header(default=None, alias="X-Razorpay-Signature"),
) -> dict[str, Any]:
    """Verify Razorpay HMAC-SHA256 webhook signature and activate subscription idempotently."""
    secret = settings.RAZORPAY_WEBHOOK_SECRET.strip()
    if not secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Razorpay webhook secret is not configured.",
        )

    raw_body = await request.body()
    if not x_razorpay_signature:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing X-Razorpay-Signature.")

    expected_sig = hmac.new(
        secret.encode("utf-8"),
        raw_body,
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(expected_sig, x_razorpay_signature.strip()):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Razorpay webhook signature.")

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="Invalid JSON webhook payload.") from exc

    event_type = str(payload.get("event") or "")
    if event_type not in ("payment.captured", "order.paid"):
        return {"status": "ignored", "event": event_type}

    entity = (
        (payload.get("payload") or {}).get("payment", {}).get("entity")
        or (payload.get("payload") or {}).get("order", {}).get("entity")
        or {}
    )
    notes = entity.get("notes") or {}
    user_id = str(notes.get("user_id") or "").strip()
    plan_code = str(notes.get("plan_code") or "").strip()
    billing_cycle = str(notes.get("billing_cycle") or "monthly").strip()
    payment_id = str(entity.get("id") or payload.get("account_id") or "")

    if not user_id or plan_code not in ("pro", "business"):
        raise HTTPException(status_code=400, detail="Missing user_id or valid plan_code in webhook notes.")

    sub, plan = await CreditEngine.assign_plan(
        db,
        user_id=user_id,
        plan_code=plan_code,
        billing_cycle=billing_cycle if billing_cycle in ("monthly", "annual") else "monthly",
        grant_credits=True,
        provider="razorpay",
        provider_order_id=entity.get("order_id") or payment_id,
        idempotency_key=f"razorpay_webhook:{payment_id or event_type}:{user_id}:{plan_code}",
    )
    return {
        "status": "processed",
        "event": event_type,
        "user_id": user_id,
        "plan_code": plan.code,
        "subscription_id": sub.id,
    }
