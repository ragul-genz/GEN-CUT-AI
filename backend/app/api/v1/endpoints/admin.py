from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.roles import ADMIN_PORTAL_ROLES, UserRole, get_permissions_for_role
from app.core.security import AuthenticatedUser, require_permission, require_role
from app.db.session import get_db
from app.models.billing import (
    CreditTransaction,
    SubscriptionPlan,
    UserCreditBalance,
    UserSubscription,
)
from app.models.user import User
from app.schemas.auth import AuthUserRead
from app.schemas.billing import (
    AdminBillingOverviewResponse,
    AdminBillingUserRow,
    AdminCreditAdjustRequest,
    AdminSubscriptionAssignRequest,
    CreditTransactionRead,
    UserSubscriptionRead,
)
from app.services.credit_engine import CreditEngine

router = APIRouter()


class RoleUpdateRequest(BaseModel):
    role: UserRole


@router.get("/overview")
async def get_admin_overview(
    admin_user: Annotated[
        AuthenticatedUser,
        Depends(require_role(*ADMIN_PORTAL_ROLES)),
    ],
) -> dict[str, object]:
    """Server-side RBAC gate for all admin-portal roles."""
    return {
        "status": "authorized",
        "admin_id": admin_user.user_id,
        "role": admin_user.role,
        "permissions": get_permissions_for_role(admin_user.role),
    }


@router.get("/users", response_model=list[AuthUserRead])
async def list_admin_users(
    _admin: Annotated[AuthenticatedUser, Depends(require_permission("admin:users:read"))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[AuthUserRead]:
    """List tenant users (Super Admin, Admin, Support)."""
    rows = (await db.scalars(select(User).order_by(User.created_at.desc()).limit(100))).all()
    return [AuthUserRead.model_validate(u) for u in rows]


@router.patch("/users/{user_id}/role", response_model=AuthUserRead)
async def update_user_role(
    user_id: str,
    payload: RoleUpdateRequest,
    _super_admin: Annotated[AuthenticatedUser, Depends(require_role(UserRole.SUPER_ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthUserRead:
    """Assign RBAC roles (strictly restricted to Super Admin)."""
    target = await db.scalar(select(User).where(User.id == user_id))
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    target.role = payload.role.value
    await db.commit()
    await db.refresh(target)
    return AuthUserRead.model_validate(target)


@router.get("/jobs")
async def get_admin_jobs(
    admin_user: Annotated[AuthenticatedUser, Depends(require_permission("admin:jobs:read"))],
) -> dict[str, object]:
    """Render queue telemetry (Super Admin, Admin, Support)."""
    return {
        "authorized_role": admin_user.role,
        "queues": ["video.probe_media", "video.render_timeline"],
        "status": "operational",
    }


@router.get("/finance")
async def get_admin_finance(
    admin_user: Annotated[AuthenticatedUser, Depends(require_permission("admin:finance"))],
) -> dict[str, object]:
    """Revenue, billing, and credit ledger overview (Super Admin, Admin, Finance Manager)."""
    return {
        "authorized_role": admin_user.role,
        "currency": "USD",
        "billing_status": "ready",
    }


@router.get("/billing/overview", response_model=AdminBillingOverviewResponse)
async def get_admin_billing_overview(
    _admin: Annotated[AuthenticatedUser, Depends(require_permission("admin:finance"))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AdminBillingOverviewResponse:
    """Full tenant credit balances, subscription tiers, and recent ledger audit trail."""
    await CreditEngine.ensure_default_plans(db)
    await db.commit()

    users = (await db.scalars(select(User).order_by(User.created_at.desc()).limit(100))).all()
    balances = {
        b.user_id: b
        for b in (await db.scalars(select(UserCreditBalance))).all()
    }
    subs = {
        s.user_id: s
        for s in (await db.scalars(select(UserSubscription))).all()
    }
    plans = {
        p.id: p
        for p in (await db.scalars(select(SubscriptionPlan))).all()
    }

    user_rows: list[AdminBillingUserRow] = []
    total_avail = 0
    total_used = 0
    total_refunded = 0
    active_paid = 0

    for u in users:
        bal = balances.get(u.id)
        sub = subs.get(u.id)
        plan = plans.get(sub.plan_id) if sub else None
        avail = bal.available_credits if bal else 0
        used = bal.lifetime_used if bal else 0
        granted = bal.lifetime_granted if bal else 0
        refunded = bal.lifetime_refunded if bal else 0
        p_code = plan.code if plan else u.plan_tier
        p_name = plan.name if plan else u.plan_tier.title()
        s_status = sub.status if sub else "active"

        total_avail += avail
        total_used += used
        total_refunded += refunded
        if p_code in ("pro", "business") and s_status == "active":
            active_paid += 1

        user_rows.append(
            AdminBillingUserRow(
                user_id=u.id,
                email=u.email,
                full_name=u.full_name,
                role=u.role,
                plan_code=p_code,
                plan_name=p_name,
                subscription_status=s_status,
                available_credits=avail,
                lifetime_used=used,
                lifetime_granted=granted,
            )
        )

    recent_tx = (
        await db.scalars(select(CreditTransaction).order_by(CreditTransaction.created_at.desc()).limit(50))
    ).all()

    return AdminBillingOverviewResponse(
        total_users=len(users),
        total_available_credits=total_avail,
        total_lifetime_used=total_used,
        total_lifetime_refunded=total_refunded,
        active_paid_subscriptions=active_paid,
        users=user_rows,
        recent_transactions=[CreditTransactionRead.model_validate(t) for t in recent_tx],
    )


@router.post("/billing/users/{user_id}/credits", response_model=CreditTransactionRead)
async def admin_adjust_user_credits(
    user_id: str,
    payload: AdminCreditAdjustRequest,
    admin_user: Annotated[AuthenticatedUser, Depends(require_permission("admin:finance"))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CreditTransactionRead:
    """Grant or deduct credits for a user with immutable audit logging."""
    target = await db.scalar(select(User).where(User.id == user_id))
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    tx = await CreditEngine.admin_adjust_credits(
        db,
        target_user_id=user_id,
        admin_user_id=admin_user.user_id,
        amount=payload.amount,
        reason=payload.reason,
        idempotency_key=payload.idempotency_key,
    )
    return CreditTransactionRead.model_validate(tx)


@router.post("/billing/users/{user_id}/subscription", response_model=UserSubscriptionRead)
async def admin_assign_user_subscription(
    user_id: str,
    payload: AdminSubscriptionAssignRequest,
    admin_user: Annotated[AuthenticatedUser, Depends(require_permission("admin:finance"))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserSubscriptionRead:
    """Assign or upgrade/downgrade a user's subscription tier from Admin controls."""
    target = await db.scalar(select(User).where(User.id == user_id))
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    sub, plan = await CreditEngine.assign_plan(
        db,
        user_id=user_id,
        plan_code=payload.plan_code,
        billing_cycle=payload.billing_cycle,
        grant_credits=payload.grant_plan_credits,
        provider="admin",
        actor_user_id=admin_user.user_id,
    )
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
