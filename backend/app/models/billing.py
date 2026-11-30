from datetime import datetime, timezone
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDTimestampMixin


class SubscriptionPlan(Base, UUIDTimestampMixin):
    """Configurable subscription tier definitions (Free, Pro, Business)."""

    __tablename__ = "subscription_plans"

    code: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    monthly_price_cents: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    annual_price_cents: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), default="USD", nullable=False)
    monthly_credits: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    max_projects: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    max_resolution: Mapped[str] = mapped_column(String(16), default="1080p", nullable=False)
    features: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class UserSubscription(Base, UUIDTimestampMixin):
    """Active subscription record for a creator workspace."""

    __tablename__ = "user_subscriptions"

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    plan_id: Mapped[str] = mapped_column(
        ForeignKey("subscription_plans.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(32), default="active", index=True, nullable=False)
    billing_cycle: Mapped[str] = mapped_column(String(16), default="monthly", nullable=False)
    current_period_start: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    current_period_end: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    cancel_at_period_end: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    provider: Mapped[str] = mapped_column(String(32), default="internal", nullable=False)
    provider_subscription_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    provider_order_id: Mapped[str | None] = mapped_column(String(128), nullable=True)


class UserCreditBalance(Base, UUIDTimestampMixin):
    """Atomic credit balance wallet for a user."""

    __tablename__ = "user_credit_balances"
    __table_args__ = (
        CheckConstraint("available_credits >= 0", name="ck_user_credit_balances_non_negative"),
    )

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    available_credits: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    reserved_credits: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    lifetime_granted: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    lifetime_used: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    lifetime_refunded: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    low_credit_threshold: Mapped[int] = mapped_column(Integer, default=20, nullable=False)


class CreditTransaction(Base, UUIDTimestampMixin):
    """Immutable credit ledger with idempotency keys preventing duplicate mutations."""

    __tablename__ = "credit_transactions"

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    tx_type: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    amount: Mapped[int] = mapped_column(Integer, nullable=False)
    balance_after: Mapped[int] = mapped_column(Integer, nullable=False)
    operation_type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    reference_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reference_id: Mapped[str | None] = mapped_column(String(128), index=True, nullable=True)
    idempotency_key: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    description: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    created_by_user_id: Mapped[str | None] = mapped_column(String(64), nullable=True)


class AiUsageRecord(Base, UUIDTimestampMixin):
    """Metered AI inference/processing usage record linked to credit transactions."""

    __tablename__ = "ai_usage_records"

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    project_id: Mapped[str | None] = mapped_column(
        ForeignKey("projects.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    job_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    operation_type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    model_name: Mapped[str | None] = mapped_column(String(64), nullable=True)
    duration_seconds: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    credits_charged: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    credits_refunded: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="charged", index=True, nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    details_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)


class RenderUsageRecord(Base, UUIDTimestampMixin):
    """Metered FFmpeg render & export usage record linked to credit transactions."""

    __tablename__ = "render_usage_records"

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    project_id: Mapped[str | None] = mapped_column(
        ForeignKey("projects.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    render_job_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    resolution: Mapped[str] = mapped_column(String(16), default="1080p", nullable=False)
    aspect_ratio: Mapped[str] = mapped_column(String(16), default="16:9", nullable=False)
    fps: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    duration_seconds: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    credits_charged: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    credits_refunded: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="charged", index=True, nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    details_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
