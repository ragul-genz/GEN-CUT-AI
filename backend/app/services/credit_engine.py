import math
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.billing import (
    AiUsageRecord,
    CreditTransaction,
    RenderUsageRecord,
    SubscriptionPlan,
    UserCreditBalance,
    UserSubscription,
)
from app.models.user import User


class InsufficientCreditsError(Exception):
    """Raised when a user lacks sufficient credits for a metered operation."""

    def __init__(self, required: int, available: int, operation_type: str) -> None:
        self.required = required
        self.available = available
        self.operation_type = operation_type
        super().__init__(
            f"Insufficient credits for {operation_type}: requires {required}, available {available}."
        )


def raise_insufficient_credits_http(exc: InsufficientCreditsError) -> None:
    raise HTTPException(
        status_code=status.HTTP_402_PAYMENT_REQUIRED,
        detail={
            "code": "INSUFFICIENT_CREDITS",
            "operation_type": exc.operation_type,
            "required_credits": exc.required,
            "available_credits": exc.available,
            "message": str(exc),
        },
    ) from exc


def get_pricing_rules() -> dict[str, Any]:
    """Server-side configurable pricing table for AI and Render operations."""
    return {
        "ai_video_analysis": {"base": 3, "per_minute": 1, "description": "FFprobe + PySceneDetect + OpenCV frame analysis"},
        "ai_captions": {"base": 4, "per_minute": 1, "description": "Faster-Whisper speech-to-text & captions"},
        "ai_recommendations": {"base": 3, "per_minute": 0, "description": "Qwen AI edit plan, highlights, or shorts recommendations"},
        "ai_editing": {"base": 5, "per_minute": 0, "description": "Qwen AI timeline editing & auto-cut generation"},
        "video_render": {
            "720p": {"base": 5, "per_minute": 2},
            "1080p": {"base": 8, "per_minute": 3},
            "4K": {"base": 15, "per_minute": 5},
        },
        "export": {
            "720p": {"base": 5, "per_minute": 2},
            "1080p": {"base": 8, "per_minute": 3},
            "4K": {"base": 15, "per_minute": 5},
        },
    }


def calculate_ai_credits(operation_type: str, duration_seconds: float = 0.0) -> int:
    rules = get_pricing_rules()
    cfg = rules.get(operation_type, {"base": 3, "per_minute": 0})
    extra_minutes = max(0, math.floor(max(0.0, duration_seconds) / 60.0))
    return max(1, int(cfg["base"]) + extra_minutes * int(cfg["per_minute"]))


def calculate_render_credits(resolution: str = "1080p", duration_seconds: float = 0.0) -> int:
    rules = get_pricing_rules()["video_render"]
    res_cfg = rules.get(resolution, rules["1080p"])
    extra_minutes = max(0, math.floor(max(0.0, duration_seconds) / 60.0))
    return max(1, int(res_cfg["base"]) + extra_minutes * int(res_cfg["per_minute"]))


def _default_plan_specs() -> list[dict[str, Any]]:
    return [
        {
            "code": "free",
            "name": "Free",
            "description": "Starter creator tier with monthly free AI & FFmpeg render credits.",
            "monthly_price_cents": 0,
            "annual_price_cents": 0,
            "currency": "USD",
            "monthly_credits": settings.FREE_PLAN_MONTHLY_CREDITS,
            "max_projects": 5,
            "max_resolution": "1080p",
            "features": [
                f"{settings.FREE_PLAN_MONTHLY_CREDITS} AI & render credits / month",
                "Up to 1080p Full HD MP4 export",
                "Whisper English & Tamil captions",
                "Qwen AI editing & scene analysis",
            ],
            "is_active": True,
        },
        {
            "code": "pro",
            "name": "Pro",
            "description": "For active video creators producing daily reels, shorts, and long-form edits.",
            "monthly_price_cents": settings.PRO_PLAN_MONTHLY_PRICE_CENTS,
            "annual_price_cents": int(round(settings.PRO_PLAN_MONTHLY_PRICE_CENTS * 0.8)),
            "currency": "USD",
            "monthly_credits": settings.PRO_PLAN_MONTHLY_CREDITS,
            "max_projects": 50,
            "max_resolution": "4K",
            "features": [
                f"{settings.PRO_PLAN_MONTHLY_CREDITS} AI & render credits / month",
                "4K UHD MP4 export (source-validated)",
                "Priority Celery render queue",
                "Full Qwen Vision + Faster-Whisper pipeline",
            ],
            "is_active": True,
        },
        {
            "code": "business",
            "name": "Business",
            "description": "High-volume studio plan for teams, agencies, and automated video pipelines.",
            "monthly_price_cents": settings.BUSINESS_PLAN_MONTHLY_PRICE_CENTS,
            "annual_price_cents": int(round(settings.BUSINESS_PLAN_MONTHLY_PRICE_CENTS * 0.8)),
            "currency": "USD",
            "monthly_credits": settings.BUSINESS_PLAN_MONTHLY_CREDITS,
            "max_projects": 500,
            "max_resolution": "4K",
            "features": [
                f"{settings.BUSINESS_PLAN_MONTHLY_CREDITS} AI & render credits / month",
                "4K UHD + multi-ratio batch exports",
                "Dedicated studio quota & admin controls",
                "Full audit ledger & usage analytics",
            ],
            "is_active": True,
        },
    ]


class CreditEngine:
    """Database-backed transactional credit ledger, metering, and subscription manager."""

    @staticmethod
    async def ensure_default_plans(db: AsyncSession) -> dict[str, SubscriptionPlan]:
        plans: dict[str, SubscriptionPlan] = {}
        for spec in _default_plan_specs():
            stmt = (
                pg_insert(SubscriptionPlan)
                .values(**spec)
                .on_conflict_do_nothing(index_elements=["code"])
            )
            await db.execute(stmt)
        await db.flush()
        rows = (await db.scalars(select(SubscriptionPlan))).all()
        for row in rows:
            plans[row.code] = row
        return plans

    @staticmethod
    async def ensure_user_account(
        db: AsyncSession,
        user_id: str,
        *,
        commit: bool = True,
    ) -> tuple[UserCreditBalance, UserSubscription, SubscriptionPlan]:
        plans = await CreditEngine.ensure_default_plans(db)
        free_plan = plans["free"]

        bal_stmt = (
            pg_insert(UserCreditBalance)
            .values(
                user_id=user_id,
                available_credits=free_plan.monthly_credits,
                reserved_credits=0,
                lifetime_granted=free_plan.monthly_credits,
                lifetime_used=0,
                lifetime_refunded=0,
                low_credit_threshold=settings.CREDIT_LOW_THRESHOLD,
            )
            .on_conflict_do_nothing(index_elements=["user_id"])
        )
        await db.execute(bal_stmt)

        now = datetime.now(timezone.utc)
        sub_stmt = (
            pg_insert(UserSubscription)
            .values(
                user_id=user_id,
                plan_id=free_plan.id,
                status="active",
                billing_cycle="monthly",
                current_period_start=now,
                current_period_end=now + timedelta(days=30),
                cancel_at_period_end=False,
                provider="internal",
            )
            .on_conflict_do_nothing(index_elements=["user_id"])
        )
        await db.execute(sub_stmt)

        signup_ikey = f"signup_bonus:{user_id}"
        tx_stmt = (
            pg_insert(CreditTransaction)
            .values(
                user_id=user_id,
                tx_type="grant",
                amount=free_plan.monthly_credits,
                balance_after=free_plan.monthly_credits,
                operation_type="signup_bonus",
                reference_type="subscription",
                reference_id=free_plan.id,
                idempotency_key=signup_ikey,
                description=f"Initial {free_plan.name} plan credit allocation",
                metadata_json={"plan_code": free_plan.code},
            )
            .on_conflict_do_nothing(index_elements=["idempotency_key"])
        )
        await db.execute(tx_stmt)

        if commit:
            await db.commit()
        else:
            await db.flush()

        bal = await db.scalar(select(UserCreditBalance).where(UserCreditBalance.user_id == user_id))
        sub = await db.scalar(select(UserSubscription).where(UserSubscription.user_id == user_id))
        assert bal is not None and sub is not None
        active_plan = await db.scalar(select(SubscriptionPlan).where(SubscriptionPlan.id == sub.plan_id))
        assert active_plan is not None
        return bal, sub, active_plan

    @staticmethod
    async def get_balance(db: AsyncSession, user_id: str) -> UserCreditBalance:
        bal, _, _ = await CreditEngine.ensure_user_account(db, user_id, commit=True)
        return bal

    @staticmethod
    async def deduct_credits(
        db: AsyncSession,
        *,
        user_id: str,
        amount: int,
        operation_type: str,
        idempotency_key: str,
        reference_type: str | None = None,
        reference_id: str | None = None,
        description: str = "",
        metadata: dict[str, Any] | None = None,
        commit: bool = True,
    ) -> CreditTransaction:
        if amount <= 0:
            raise ValueError("Deduction amount must be positive.")

        await CreditEngine.ensure_user_account(db, user_id, commit=False)

        existing = await db.scalar(
            select(CreditTransaction).where(CreditTransaction.idempotency_key == idempotency_key)
        )
        if existing:
            return existing

        bal = await db.scalar(
            select(UserCreditBalance)
            .where(UserCreditBalance.user_id == user_id)
            .with_for_update()
        )
        assert bal is not None
        if bal.available_credits < amount:
            raise InsufficientCreditsError(amount, bal.available_credits, operation_type)

        bal.available_credits -= amount
        bal.lifetime_used += amount

        tx = CreditTransaction(
            user_id=user_id,
            tx_type="deduction",
            amount=-amount,
            balance_after=bal.available_credits,
            operation_type=operation_type,
            reference_type=reference_type,
            reference_id=reference_id,
            idempotency_key=idempotency_key,
            description=(description or f"Charged {amount} credits for {operation_type}")[:250],
            metadata_json=metadata or {},
        )
        db.add(tx)
        if commit:
            await db.commit()
            await db.refresh(tx)
        else:
            await db.flush()
        return tx

    @staticmethod
    async def refund_credits(
        db: AsyncSession,
        *,
        user_id: str,
        amount: int,
        operation_type: str,
        idempotency_key: str,
        reference_type: str | None = None,
        reference_id: str | None = None,
        description: str = "",
        metadata: dict[str, Any] | None = None,
        commit: bool = True,
    ) -> CreditTransaction:
        if amount <= 0:
            raise ValueError("Refund amount must be positive.")

        await CreditEngine.ensure_user_account(db, user_id, commit=False)

        existing = await db.scalar(
            select(CreditTransaction).where(CreditTransaction.idempotency_key == idempotency_key)
        )
        if existing:
            return existing

        bal = await db.scalar(
            select(UserCreditBalance)
            .where(UserCreditBalance.user_id == user_id)
            .with_for_update()
        )
        assert bal is not None
        bal.available_credits += amount
        bal.lifetime_refunded += amount

        tx = CreditTransaction(
            user_id=user_id,
            tx_type="refund",
            amount=amount,
            balance_after=bal.available_credits,
            operation_type=operation_type,
            reference_type=reference_type,
            reference_id=reference_id,
            idempotency_key=idempotency_key,
            description=(description or f"Refunded {amount} credits for failed {operation_type}")[:250],
            metadata_json=metadata or {},
        )
        db.add(tx)
        if commit:
            await db.commit()
            await db.refresh(tx)
        else:
            await db.flush()
        return tx

    @staticmethod
    async def admin_adjust_credits(
        db: AsyncSession,
        *,
        target_user_id: str,
        admin_user_id: str,
        amount: int,
        reason: str,
        idempotency_key: str | None = None,
    ) -> CreditTransaction:
        if amount == 0:
            raise HTTPException(status_code=400, detail="Adjustment amount cannot be zero.")

        ikey = idempotency_key or f"admin_adj:{target_user_id}:{uuid4().hex}"
        existing = await db.scalar(
            select(CreditTransaction).where(CreditTransaction.idempotency_key == ikey)
        )
        if existing:
            return existing

        await CreditEngine.ensure_user_account(db, target_user_id, commit=False)
        bal = await db.scalar(
            select(UserCreditBalance)
            .where(UserCreditBalance.user_id == target_user_id)
            .with_for_update()
        )
        assert bal is not None

        if bal.available_credits + amount < 0:
            raise HTTPException(
                status_code=400,
                detail=f"Adjustment would result in negative balance ({bal.available_credits + amount}).",
            )

        bal.available_credits += amount
        if amount > 0:
            bal.lifetime_granted += amount
        else:
            bal.lifetime_used += abs(amount)

        tx = CreditTransaction(
            user_id=target_user_id,
            tx_type="admin_adjustment",
            amount=amount,
            balance_after=bal.available_credits,
            operation_type="admin_adjustment",
            reference_type="admin",
            reference_id=admin_user_id,
            idempotency_key=ikey,
            description=reason[:250],
            metadata_json={"adjusted_by": admin_user_id},
            created_by_user_id=admin_user_id,
        )
        db.add(tx)
        await db.commit()
        await db.refresh(tx)
        return tx

    @staticmethod
    async def charge_ai_operation(
        db: AsyncSession,
        *,
        user_id: str,
        project_id: str | None,
        job_id: str | None,
        operation_type: str,
        model_name: str | None,
        duration_seconds: float,
        idempotency_key: str,
        details: dict[str, Any] | None = None,
    ) -> AiUsageRecord:
        existing_rec = await db.scalar(
            select(AiUsageRecord).where(AiUsageRecord.idempotency_key == idempotency_key)
        )
        if existing_rec:
            return existing_rec

        cost = calculate_ai_credits(operation_type, duration_seconds)
        await CreditEngine.deduct_credits(
            db,
            user_id=user_id,
            amount=cost,
            operation_type=operation_type,
            idempotency_key=idempotency_key,
            reference_type=operation_type,
            reference_id=job_id,
            description=f"{operation_type} ({model_name or 'server'})",
            metadata={"project_id": project_id, "duration_seconds": duration_seconds},
            commit=False,
        )
        rec = AiUsageRecord(
            user_id=user_id,
            project_id=project_id,
            job_id=job_id,
            operation_type=operation_type,
            model_name=model_name,
            duration_seconds=duration_seconds,
            credits_charged=cost,
            credits_refunded=0,
            status="charged",
            idempotency_key=idempotency_key,
            details_json=details or {},
        )
        db.add(rec)
        await db.commit()
        await db.refresh(rec)
        return rec

    @staticmethod
    async def charge_render_operation(
        db: AsyncSession,
        *,
        user_id: str,
        project_id: str | None,
        render_job_id: str,
        resolution: str,
        aspect_ratio: str,
        fps: int,
        duration_seconds: float,
        idempotency_key: str,
        details: dict[str, Any] | None = None,
    ) -> RenderUsageRecord:
        existing_rec = await db.scalar(
            select(RenderUsageRecord).where(RenderUsageRecord.idempotency_key == idempotency_key)
        )
        if existing_rec:
            return existing_rec

        cost = calculate_render_credits(resolution, duration_seconds)
        await CreditEngine.deduct_credits(
            db,
            user_id=user_id,
            amount=cost,
            operation_type="video_render",
            idempotency_key=idempotency_key,
            reference_type="render_job",
            reference_id=render_job_id,
            description=f"FFmpeg {resolution} {aspect_ratio} @ {fps} FPS render",
            metadata={"project_id": project_id, "resolution": resolution, "duration_seconds": duration_seconds},
            commit=False,
        )
        rec = RenderUsageRecord(
            user_id=user_id,
            project_id=project_id,
            render_job_id=render_job_id,
            resolution=resolution,
            aspect_ratio=aspect_ratio,
            fps=fps,
            duration_seconds=duration_seconds,
            credits_charged=cost,
            credits_refunded=0,
            status="charged",
            idempotency_key=idempotency_key,
            details_json=details or {},
        )
        db.add(rec)
        await db.commit()
        await db.refresh(rec)
        return rec

    @staticmethod
    async def ensure_render_retry_credits(
        db: AsyncSession,
        *,
        user_id: str,
        project_id: str | None,
        render_job_id: str,
        resolution: str,
        aspect_ratio: str,
        fps: int,
        duration_seconds: float,
    ) -> RenderUsageRecord | None:
        """
        Enforce retry idempotency:
        - If an active ('charged' or 'completed') usage record exists, never deduct twice.
        - If the previous attempt was refunded on failure/cancellation, charge once for the new attempt.
        """
        records = (
            await db.scalars(
                select(RenderUsageRecord)
                .where(RenderUsageRecord.render_job_id == render_job_id)
                .order_by(RenderUsageRecord.created_at.desc())
            )
        ).all()
        if any(r.status in ("charged", "completed") for r in records):
            return records[0]

        attempt_num = len(records) + 1
        return await CreditEngine.charge_render_operation(
            db,
            user_id=user_id,
            project_id=project_id,
            render_job_id=render_job_id,
            resolution=resolution,
            aspect_ratio=aspect_ratio,
            fps=fps,
            duration_seconds=duration_seconds,
            idempotency_key=f"render_deduct:{render_job_id}:attempt_{attempt_num}",
            details={"retry_attempt": attempt_num},
        )

    @staticmethod
    async def settle_render_usage(
        db: AsyncSession,
        *,
        render_job_id: str,
        success: bool,
        reason: str = "",
    ) -> None:
        rec = await db.scalar(
            select(RenderUsageRecord)
            .where(
                RenderUsageRecord.render_job_id == render_job_id,
                RenderUsageRecord.status == "charged",
            )
            .order_by(RenderUsageRecord.created_at.desc())
        )
        if not rec:
            return
        if success:
            rec.status = "completed"
            await db.commit()
            return

        refund_ikey = f"refund:render_job:{render_job_id}:{rec.id}"
        await CreditEngine.refund_credits(
            db,
            user_id=rec.user_id,
            amount=rec.credits_charged,
            operation_type="video_render",
            idempotency_key=refund_ikey,
            reference_type="render_job",
            reference_id=render_job_id,
            description=reason or "Automatic refund for failed or cancelled render",
            metadata={"usage_record_id": rec.id},
            commit=False,
        )
        rec.status = "refunded"
        rec.credits_refunded = rec.credits_charged
        await db.commit()

    @staticmethod
    async def settle_ai_usage(
        db: AsyncSession,
        *,
        job_id: str,
        success: bool,
        reason: str = "",
    ) -> None:
        rec = await db.scalar(
            select(AiUsageRecord)
            .where(
                AiUsageRecord.job_id == job_id,
                AiUsageRecord.status == "charged",
            )
            .order_by(AiUsageRecord.created_at.desc())
        )
        if not rec:
            return
        if success:
            rec.status = "completed"
            await db.commit()
            return

        refund_ikey = f"refund:ai_job:{job_id}:{rec.id}"
        await CreditEngine.refund_credits(
            db,
            user_id=rec.user_id,
            amount=rec.credits_charged,
            operation_type=rec.operation_type,
            idempotency_key=refund_ikey,
            reference_type=rec.operation_type,
            reference_id=job_id,
            description=reason or f"Automatic refund for failed {rec.operation_type}",
            metadata={"usage_record_id": rec.id},
            commit=False,
        )
        rec.status = "refunded"
        rec.credits_refunded = rec.credits_charged
        await db.commit()

    @staticmethod
    async def assign_plan(
        db: AsyncSession,
        *,
        user_id: str,
        plan_code: str,
        billing_cycle: str = "monthly",
        grant_credits: bool = True,
        provider: str = "internal",
        provider_order_id: str | None = None,
        provider_subscription_id: str | None = None,
        idempotency_key: str | None = None,
        actor_user_id: str | None = None,
    ) -> tuple[UserSubscription, SubscriptionPlan]:
        plans = await CreditEngine.ensure_default_plans(db)
        plan = plans.get(plan_code)
        if not plan:
            raise HTTPException(status_code=404, detail=f"Plan '{plan_code}' not found.")

        await CreditEngine.ensure_user_account(db, user_id, commit=False)
        sub = await db.scalar(
            select(UserSubscription)
            .where(UserSubscription.user_id == user_id)
            .with_for_update()
        )
        assert sub is not None
        now = datetime.now(timezone.utc)
        period_days = 365 if billing_cycle == "annual" else 30

        sub.plan_id = plan.id
        sub.status = "active"
        sub.billing_cycle = billing_cycle
        sub.current_period_start = now
        sub.current_period_end = now + timedelta(days=period_days)
        sub.cancel_at_period_end = False
        sub.provider = provider
        if provider_order_id:
            sub.provider_order_id = provider_order_id
        if provider_subscription_id:
            sub.provider_subscription_id = provider_subscription_id

        user = await db.scalar(select(User).where(User.id == user_id))
        if user:
            user.plan_tier = plan.code

        if grant_credits and plan.monthly_credits > 0:
            ikey = idempotency_key or f"plan_grant:{user_id}:{plan.code}:{uuid4().hex[:12]}"
            existing = await db.scalar(
                select(CreditTransaction).where(CreditTransaction.idempotency_key == ikey)
            )
            if not existing:
                bal = await db.scalar(
                    select(UserCreditBalance)
                    .where(UserCreditBalance.user_id == user_id)
                    .with_for_update()
                )
                assert bal is not None
                # Upgrade/grant sets at least monthly_credits or adds difference cleanly
                bal.available_credits += plan.monthly_credits
                bal.lifetime_granted += plan.monthly_credits
                db.add(
                    CreditTransaction(
                        user_id=user_id,
                        tx_type="subscription_renewal",
                        amount=plan.monthly_credits,
                        balance_after=bal.available_credits,
                        operation_type="plan_upgrade",
                        reference_type="subscription",
                        reference_id=sub.id,
                        idempotency_key=ikey,
                        description=f"Activated {plan.name} ({billing_cycle}) plan (+{plan.monthly_credits} credits)",
                        metadata_json={"plan_code": plan.code, "billing_cycle": billing_cycle},
                        created_by_user_id=actor_user_id,
                    )
                )

        await db.commit()
        await db.refresh(sub)
        return sub, plan

    @staticmethod
    async def list_transactions(db: AsyncSession, user_id: str, limit: int = 50) -> list[CreditTransaction]:
        stmt = (
            select(CreditTransaction)
            .where(CreditTransaction.user_id == user_id)
            .order_by(CreditTransaction.created_at.desc())
            .limit(limit)
        )
        return list((await db.scalars(stmt)).all())

    @staticmethod
    async def get_monthly_usage_stats(db: AsyncSession, user_id: str) -> dict[str, Any]:
        month_start = datetime.now(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        ai_rows = (
            await db.scalars(
                select(AiUsageRecord).where(
                    AiUsageRecord.user_id == user_id,
                    AiUsageRecord.created_at >= month_start,
                )
            )
        ).all()
        render_rows = (
            await db.scalars(
                select(RenderUsageRecord).where(
                    RenderUsageRecord.user_id == user_id,
                    RenderUsageRecord.created_at >= month_start,
                )
            )
        ).all()

        breakdown: dict[str, dict[str, int]] = {}
        total_used = 0
        total_refunded = 0

        for r in ai_rows:
            bucket = breakdown.setdefault(r.operation_type, {"count": 0, "charged": 0, "refunded": 0})
            bucket["count"] += 1
            bucket["charged"] += r.credits_charged
            bucket["refunded"] += r.credits_refunded
            total_used += r.credits_charged
            total_refunded += r.credits_refunded

        for r in render_rows:
            bucket = breakdown.setdefault("video_render", {"count": 0, "charged": 0, "refunded": 0})
            bucket["count"] += 1
            bucket["charged"] += r.credits_charged
            bucket["refunded"] += r.credits_refunded
            total_used += r.credits_charged
            total_refunded += r.credits_refunded

        return {
            "monthly_credits_used": total_used,
            "monthly_credits_refunded": total_refunded,
            "monthly_ai_jobs": len(ai_rows),
            "monthly_render_jobs": len(render_rows),
            "breakdown": [
                {
                    "operation_type": op,
                    "count": vals["count"],
                    "credits_charged": vals["charged"],
                    "credits_refunded": vals["refunded"],
                }
                for op, vals in sorted(breakdown.items())
            ],
        }
