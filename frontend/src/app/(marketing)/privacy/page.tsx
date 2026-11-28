import { LegalDocument } from "@/components/marketing/legal-document";

export default function PrivacyPolicyPage() {
  return (
    <LegalDocument
      title="Privacy Policy"
      effectiveDate="November 28, 2026"
      summary="GEN Z Neural-X respects the privacy of your account information and the confidentiality of all video assets uploaded to GEN CUT AI."
      sections={[
        {
          heading: "1. Information We Collect",
          body: "We collect account registration details (name, email address, workspace role), billing metadata processed by our payment provider, and operational telemetry required to process video render jobs.",
        },
        {
          heading: "2. Media & Project Confidentiality",
          body: "Raw footage, audio stems, reference files, and exported videos remain scoped strictly to your tenant workspace. Media files are never published or shared with third parties without explicit authorization.",
        },
        {
          heading: "3. Data Retention & Deletion",
          body: "You may delete individual media assets, projects, or your entire workspace at any time. Deleted assets are scheduled for permanent purge from object storage and database indexes.",
        },
        {
          heading: "4. Contact",
          body: "For privacy inquiries or data export requests, contact support@genzneuralx.ai.",
        },
      ]}
    />
  );
}
