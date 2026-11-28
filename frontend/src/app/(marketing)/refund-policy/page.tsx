import { LegalDocument } from "@/components/marketing/legal-document";

export default function RefundPolicyPage() {
  return (
    <LegalDocument
      title="Refund Policy"
      effectiveDate="November 28, 2026"
      summary="We aim to keep GEN CUT AI billing transparent and fair for both individual creators and studio teams."
      sections={[
        {
          heading: "1. 14-Day Eligibility Window",
          body: "First-time Creator Pro and Studio Team subscriptions are eligible for a full refund within 14 calendar days of the initial charge if less than 15% of monthly render quota has been consumed.",
        },
        {
          heading: "2. Subscription Cancellations",
          body: "You can cancel future renewals at any time from your workspace Billing page. Access remains active through the end of your current billing period.",
        },
        {
          heading: "3. Duplicate or Billing Errors",
          body: "Duplicate charges or verified technical billing errors are refunded promptly in full regardless of usage.",
        },
        {
          heading: "4. Requesting a Refund",
          body: "Email support@genzneuralx.ai with your account email and invoice reference number; requests are reviewed within 2 business days.",
        },
      ]}
    />
  );
}
