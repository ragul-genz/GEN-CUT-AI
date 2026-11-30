import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";

export interface SubscriptionPlan {
  id: string;
  code: "free" | "pro" | "business" | string;
  name: string;
  description: string;
  monthly_price_cents: number;
  annual_price_cents: number;
  currency: string;
  monthly_credits: number;
  max_projects: number;
  max_resolution: string;
  features: string[];
  is_active: boolean;
}

export interface UserSubscription {
  id: string;
  user_id: string;
  plan_id: string;
  plan_code: string;
  plan_name: string;
  status: string;
  billing_cycle: "monthly" | "annual" | string;
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: boolean;
  provider: string;
  monthly_credits: number;
  max_projects: number;
  max_resolution: string;
}

export interface CreditBalance {
  user_id: string;
  available_credits: number;
  reserved_credits: number;
  lifetime_granted: number;
  lifetime_used: number;
  lifetime_refunded: number;
  low_credit_threshold: number;
  is_low_credit: boolean;
}

export interface CreditTransaction {
  id: string;
  user_id: string;
  tx_type: string;
  amount: number;
  balance_after: number;
  operation_type: string;
  reference_type: string | null;
  reference_id: string | null;
  idempotency_key: string;
  description: string;
  metadata_json: Record<string, unknown>;
  created_by_user_id: string | null;
  created_at: string;
}

export interface UsageBreakdownItem {
  operation_type: string;
  count: number;
  credits_charged: number;
  credits_refunded: number;
}

export interface BillingOverview {
  balance: CreditBalance;
  subscription: UserSubscription;
  monthly_credits_used: number;
  monthly_credits_refunded: number;
  monthly_ai_jobs: number;
  monthly_render_jobs: number;
  usage_breakdown: UsageBreakdownItem[];
  pricing_rules: Record<string, unknown>;
  payment_provider: string;
  payment_configured: boolean;
}

export interface CheckoutResponse {
  status: string;
  provider: string;
  configured: boolean;
  requires_payment: boolean;
  order_id: string | null;
  key_id: string | null;
  amount_cents: number;
  currency: string;
  plan_code: string;
  billing_cycle: string;
  message: string;
  subscription: UserSubscription | null;
}

export interface AdminBillingUserRow {
  user_id: string;
  email: string;
  full_name: string;
  role: string;
  plan_code: string;
  plan_name: string;
  subscription_status: string;
  available_credits: number;
  lifetime_used: number;
  lifetime_granted: number;
}

export interface AdminBillingOverview {
  total_users: number;
  total_available_credits: number;
  total_lifetime_used: number;
  total_lifetime_refunded: number;
  active_paid_subscriptions: number;
  users: AdminBillingUserRow[];
  recent_transactions: CreditTransaction[];
}

function resolveToken(token?: string | null): string | undefined {
  return token && token !== "dev-mock-token" ? token : undefined;
}

export const billingService = {
  listPlans: (token?: string | null) =>
    apiClient.get<SubscriptionPlan[]>(API_ENDPOINTS.billing.plans, {
      token: resolveToken(token),
    }),

  getSummary: (token?: string | null) =>
    apiClient.get<BillingOverview>(API_ENDPOINTS.billing.summary, {
      token: resolveToken(token),
    }),

  listTransactions: (token?: string | null, limit = 50) =>
    apiClient.get<CreditTransaction[]>(`${API_ENDPOINTS.billing.transactions}?limit=${limit}`, {
      token: resolveToken(token),
    }),

  checkout: (
    payload: { plan_code: "free" | "pro" | "business"; billing_cycle: "monthly" | "annual" },
    token?: string | null
  ) =>
    apiClient.post<CheckoutResponse>(API_ENDPOINTS.billing.checkout, payload, {
      token: resolveToken(token),
    }),

  getAdminOverview: (token?: string | null) =>
    apiClient.get<AdminBillingOverview>(API_ENDPOINTS.admin.billingOverview, {
      token: resolveToken(token),
    }),

  adminAdjustCredits: (
    userId: string,
    payload: { amount: number; reason: string; idempotency_key?: string },
    token?: string | null
  ) =>
    apiClient.post<CreditTransaction>(API_ENDPOINTS.admin.billingUserCredits(userId), payload, {
      token: resolveToken(token),
    }),

  adminAssignSubscription: (
    userId: string,
    payload: {
      plan_code: "free" | "pro" | "business";
      billing_cycle?: "monthly" | "annual";
      grant_plan_credits?: boolean;
      reason?: string;
    },
    token?: string | null
  ) =>
    apiClient.post<UserSubscription>(API_ENDPOINTS.admin.billingUserSubscription(userId), payload, {
      token: resolveToken(token),
    }),
};
