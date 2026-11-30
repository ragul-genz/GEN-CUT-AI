from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class SubscriptionPlanRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    code: str
    name: str
    description: str
    monthly_price_cents: int
    annual_price_cents: int
    currency: str
    monthly_credits: int
    max_projects: int
    max_resolution: str
    features: list[str]
    is_active: bool


class UserSubscriptionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    plan_id: str
    plan_code: str
    plan_name: str
    status: str
    billing_cycle: str
    current_period_start: datetime
    current_period_end: datetime
    cancel_at_period_end: bool
    provider: str
    monthly_credits: int
    max_projects: int
    max_resolution: str


class CreditBalanceRead(BaseModel):
    user_id: str
    available_credits: int
    reserved_credits: int
    lifetime_granted: int
    lifetime_used: int
    lifetime_refunded: int
    low_credit_threshold: int
    is_low_credit: bool


class CreditTransactionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    tx_type: str
    amount: int
    balance_after: int
    operation_type: str
    reference_type: str | None
    reference_id: str | None
    idempotency_key: str
    description: str
    metadata_json: dict[str, Any]
    created_by_user_id: str | None
    created_at: datetime


class UsageBreakdownItem(BaseModel):
    operation_type: str
    count: int
    credits_charged: int
    credits_refunded: int


class BillingOverviewRead(BaseModel):
    balance: CreditBalanceRead
    subscription: UserSubscriptionRead
    monthly_credits_used: int
    monthly_credits_refunded: int
    monthly_ai_jobs: int
    monthly_render_jobs: int
    usage_breakdown: list[UsageBreakdownItem]
    pricing_rules: dict[str, Any]
    payment_provider: str
    payment_configured: bool


class SubscriptionChangeRequest(BaseModel):
    plan_code: str = Field(pattern="^(free|pro|business)$")
    billing_cycle: str = Field(default="monthly", pattern="^(monthly|annual)$")


class CheckoutResponse(BaseModel):
    status: str
    provider: str
    configured: bool
    requires_payment: bool
    order_id: str | None = None
    key_id: str | None = None
    amount_cents: int = 0
    currency: str = "USD"
    plan_code: str
    billing_cycle: str
    message: str
    subscription: UserSubscriptionRead | None = None


class AdminCreditAdjustRequest(BaseModel):
    amount: int = Field(..., ge=-100000, le=100000)
    reason: str = Field(min_length=3, max_length=255)
    idempotency_key: str | None = Field(default=None, max_length=120)


class AdminSubscriptionAssignRequest(BaseModel):
    plan_code: str = Field(pattern="^(free|pro|business)$")
    billing_cycle: str = Field(default="monthly", pattern="^(monthly|annual)$")
    grant_plan_credits: bool = True
    reason: str = Field(default="Admin subscription update", max_length=255)


class AdminBillingUserRow(BaseModel):
    user_id: str
    email: str
    full_name: str
    role: str
    plan_code: str
    plan_name: str
    subscription_status: str
    available_credits: int
    lifetime_used: int
    lifetime_granted: int


class AdminBillingOverviewResponse(BaseModel):
    total_users: int
    total_available_credits: int
    total_lifetime_used: int
    total_lifetime_refunded: int
    active_paid_subscriptions: int
    users: list[AdminBillingUserRow]
    recent_transactions: list[CreditTransactionRead]
