import { LegalDocument } from "@/components/marketing/legal-document";

export default function TermsPage() {
  return (
    <LegalDocument
      title="Terms of Service"
      effectiveDate="November 28, 2026"
      summary="These Terms of Service govern your access to and use of GEN CUT AI, operated by GEN Z Neural-X."
      sections={[
        {
          heading: "1. Account & Workspace Responsibilities",
          body: "You are responsible for maintaining the security of your account credentials and for all content uploaded or rendered under your workspace.",
        },
        {
          heading: "2. Content Ownership",
          body: "You retain 100% ownership and intellectual property rights over your raw footage, reference inputs, timelines, and final exported videos.",
        },
        {
          heading: "3. Acceptable Use",
          body: "You agree not to upload unlawful content, infringe third-party copyrights, or attempt to disrupt our distributed render infrastructure.",
        },
        {
          heading: "4. Subscriptions & Service Availability",
          body: "Paid plans renew on your selected billing cycle until canceled. We strive for high availability across our API and render queues.",
        },
      ]}
    />
  );
}
