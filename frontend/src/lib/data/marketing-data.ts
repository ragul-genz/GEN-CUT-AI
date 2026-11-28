export interface CapabilityItem {
  id: string;
  tag: string;
  title: string;
  summary: string;
  metrics: string;
}

export interface WorkflowStep {
  step: string;
  title: string;
  description: string;
  detail: string;
}

export interface PricingTier {
  id: string;
  name: string;
  description: string;
  monthlyPrice: number;
  annualPrice: number;
  featured?: boolean;
  ctaLabel: string;
  specs: string[];
}

export interface FaqItem {
  question: string;
  answer: string;
}

export const CAPABILITIES: CapabilityItem[] = [
  {
    id: "reference-editing",
    tag: "REFERENCE ENGINE",
    title: "Reference-Matched Pacing",
    summary:
      "Provide a benchmark video or edit style. GEN CUT AI extracts cut cadence, shot length variance, and transition timing to structure your raw sequence.",
    metrics: "±1 frame cut alignment",
  },
  {
    id: "b-roll-intelligence",
    tag: "B-ROLL INTELLIGENCE",
    title: "Contextual Cutaway Placement",
    summary:
      "Automatically identifies spoken topics and selects matching B-roll clips from your media bin, inserting J-cuts and L-cuts cleanly over dialogue.",
    metrics: "Semantic clip indexing",
  },
  {
    id: "noise-removal",
    tag: "AUDIO MASTERING",
    title: "Broadcast Noise Removal",
    summary:
      "Isolates dialogue from room echo, HVAC hum, and mic handling noise while normalizing output levels to streaming broadcast loudness standards.",
    metrics: "-14 LUFS master target",
  },
  {
    id: "color-grading",
    tag: "COLOR PIPELINE",
    title: "Automated Color Grading",
    summary:
      "Balances exposure, transforms camera Log profiles to Rec.709, protects natural skin tones, and applies consistent film-grade look profiles.",
    metrics: "10-bit pipeline ready",
  },
];

export const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    step: "01",
    title: "Upload Raw Footage",
    description:
      "Drop A-roll interviews, multi-cam takes, and B-roll folders directly into your workspace.",
    detail: "Supports MP4, MOV, ProRes, and multi-track audio stems.",
  },
  {
    step: "02",
    title: "Attach Your Reference",
    description:
      "Select a reference video, pacing template, or brand look preset to define the creative direction.",
    detail: "Captures cut rhythm, framing ratios, and color balance.",
  },
  {
    step: "03",
    title: "Automated Rough & Fine Cut",
    description:
      "GEN CUT AI trims dead air, removes background noise, aligns B-roll cutaways, and grades every shot.",
    detail: "Fully editable non-linear timeline—adjust any cut manually.",
  },
  {
    step: "04",
    title: "Render & Deliver",
    description:
      "Export frame-accurate 16:9, 9:16, or 1:1 masters powered by distributed FFmpeg render workers.",
    detail: "Up to 4K 60 FPS with lossless audio mastering.",
  },
];

export const PRICING_TIERS: PricingTier[] = [
  {
    id: "starter",
    name: "Starter",
    description: "For solo creators testing automated rough cuts and timeline workflows.",
    monthlyPrice: 0,
    annualPrice: 0,
    ctaLabel: "Start Free",
    specs: [
      "30 mins source ingest / month",
      "720p & 1080p MP4 exports",
      "Noise removal & silence trimming",
      "1 active workspace",
    ],
  },
  {
    id: "creator",
    name: "Creator Pro",
    description: "For YouTubers, editors, and commercial freelancers shipping weekly.",
    monthlyPrice: 29,
    annualPrice: 24,
    featured: true,
    ctaLabel: "Get Started",
    specs: [
      "300 mins source ingest / month",
      "Reference editing & B-roll intelligence",
      "Automated color grading & -14 LUFS audio",
      "4K 60 FPS priority FFmpeg renders",
    ],
  },
  {
    id: "studio",
    name: "Studio Team",
    description: "For agencies, media houses, and multi-editor post-production teams.",
    monthlyPrice: 79,
    annualPrice: 64,
    ctaLabel: "Scale with Studio",
    specs: [
      "1,200 mins source ingest / month",
      "Shared brand LUTs & reference libraries",
      "Multi-seat role permissions (RBAC)",
      "Dedicated Celery render concurrency",
    ],
  },
];

export const FAQ_ITEMS: FaqItem[] = [
  {
    question: "What does Reference Editing actually do?",
    answer:
      "When you supply a reference video, GEN CUT AI analyzes its average shot duration, rhythm across intro/body/outro segments, transition cadence, and color mood—then applies that structural blueprint to your own raw footage.",
  },
  {
    question: "Can I manually edit the timeline after GEN CUT AI finishes?",
    answer:
      "Yes. Every automated cut, B-roll overlay, audio normalization curve, and color adjustment lands on a non-destructive multi-track timeline inside the Studio Editor so you retain full frame-level control.",
  },
  {
    question: "What video formats and resolutions are supported?",
    answer:
      "You can upload H.264, H.265/HEVC, and ProRes footage in 16:9, 9:16, 1:1, or 4:5 aspect ratios, and export up to 4K at 60 FPS through our distributed FFmpeg pipeline.",
  },
  {
    question: "Does noise removal affect voice quality?",
    answer:
      "Our vocal isolation stage targets steady-state background hum, wind, and room reflections while preserving natural vocal warmth and consonant clarity, then levels speech to -14 LUFS.",
  },
  {
    question: "How is my raw footage stored and protected?",
    answer:
      "All media assets are scoped per tenant workspace with encrypted transport and isolated storage keys. Your private footage is never shared across accounts.",
  },
  {
    question: "Can I upgrade, downgrade, or cancel anytime?",
    answer:
      "Yes. You can change plans or cancel directly from your workspace billing settings, backed by our transparent 14-day Refund Policy for qualifying first-time subscriptions.",
  },
];
