import type { VideoProject } from "@/types";

export const WORKSPACE_PROJECTS: VideoProject[] = [
  {
    id: "demo-project",
    ownerId: "usr_demo_creator",
    title: "Product Launch Reel — Q4",
    description: "16:9 hero trailer with synced B-roll and -14 LUFS master",
    aspectRatio: "16:9",
    fps: 60,
    durationSeconds: 74,
    status: "ready",
    updatedAt: "12 mins ago",
  },
  {
    id: "neural-keynote-cut",
    ownerId: "usr_demo_creator",
    title: "GEN Z Neural-X Keynote Cutdown",
    description: "Vertical 9:16 social cut matched to benchmark pacing",
    aspectRatio: "9:16",
    fps: 30,
    durationSeconds: 45,
    status: "processing",
    updatedAt: "1 hour ago",
  },
  {
    id: "founder-interview-ep4",
    ownerId: "usr_demo_creator",
    title: "Studio Founder Interview — Ep. 4",
    description: "Dual-cam A-roll with room noise removal & Rec.709 LUT",
    aspectRatio: "16:9",
    fps: 24,
    durationSeconds: 612,
    status: "draft",
    updatedAt: "Yesterday",
  },
  {
    id: "feature-walkthrough-v3",
    ownerId: "usr_demo_creator",
    title: "Color Pipeline Walkthrough",
    description: "Screen capture + voiceover stem",
    aspectRatio: "16:9",
    fps: 60,
    durationSeconds: 185,
    status: "ready",
    updatedAt: "3 days ago",
  },
  {
    id: "creator-case-study-01",
    ownerId: "usr_demo_creator",
    title: "Agency Case Study — Berlin Studio",
    description: "Square 1:1 documentary cutdown with dynamic lower thirds",
    aspectRatio: "1:1",
    fps: 30,
    durationSeconds: 92,
    status: "ready",
    updatedAt: "5 days ago",
  },
  {
    id: "shorts-batch-november",
    ownerId: "usr_demo_creator",
    title: "Weekly Tips Vertical Series #12",
    description: "9:16 tight silence-trimmed talking head edit",
    aspectRatio: "9:16",
    fps: 60,
    durationSeconds: 58,
    status: "draft",
    updatedAt: "Nov 21, 2026",
  },
];

export interface EditingTemplate {
  id: string;
  name: string;
  category: "YouTube" | "Reels / Shorts" | "Commercial" | "Podcast";
  aspectRatio: "16:9" | "9:16" | "1:1";
  fps: number;
  avgCutCadence: string;
  summary: string;
}

export const EDITING_TEMPLATES: EditingTemplate[] = [
  {
    id: "yt-documentary",
    name: "YouTube Tech Documentary",
    category: "YouTube",
    aspectRatio: "16:9",
    fps: 24,
    avgCutCadence: "3.2s cadence",
    summary: "Tight A-roll pacing, J-cut transitions, B-roll callouts, and -14 LUFS master.",
  },
  {
    id: "reels-high-retention",
    name: "High-Retention Vertical Cut",
    category: "Reels / Shorts",
    aspectRatio: "9:16",
    fps: 60,
    avgCutCadence: "1.4s cadence",
    summary: "Fast opening hook, aggressive silence trim, and center-framed subject crop.",
  },
  {
    id: "product-launch-film",
    name: "SaaS Product Launch Film",
    category: "Commercial",
    aspectRatio: "16:9",
    fps: 60,
    avgCutCadence: "2.1s cadence",
    summary: "Beat-synced UI captures paired with clean Kodak 2383 studio color LUT.",
  },
  {
    id: "podcast-highlight",
    name: "Multi-Cam Podcast Highlights",
    category: "Podcast",
    aspectRatio: "1:1",
    fps: 30,
    avgCutCadence: "4.0s cadence",
    summary: "Speaker-driven angle switching, de-reverb vocal isolation, and chapter markers.",
  },
  {
    id: "yt-tutorial-walkthrough",
    name: "Software Walkthrough & Demo",
    category: "YouTube",
    aspectRatio: "16:9",
    fps: 60,
    avgCutCadence: "2.8s cadence",
    summary: "Screen-capture zoom keyframes, clean voiceover leveling, and chapter titles.",
  },
  {
    id: "commercial-ad-15s",
    name: "15s Performance Ad Cutdown",
    category: "Commercial",
    aspectRatio: "9:16",
    fps: 30,
    avgCutCadence: "1.1s cadence",
    summary: "Rapid hook-body-CTA sequence optimized for paid social placements.",
  },
];

export interface MediaAssetItem {
  id: string;
  name: string;
  type: "video" | "audio" | "reference";
  resolution: string;
  codec: string;
  duration: string;
  size: string;
  uploadedAt: string;
}

export const MEDIA_ASSETS: MediaAssetItem[] = [
  {
    id: "ast_01",
    name: "A_CAM_KEYNOTE_4K_LOG.mov",
    type: "video",
    resolution: "3840×2160 • 60fps",
    codec: "ProRes 422",
    duration: "12:40",
    size: "4.82 GB",
    uploadedAt: "Today, 10:14 AM",
  },
  {
    id: "ast_02",
    name: "STUDIO_BROLL_RIG_PAN.mp4",
    type: "video",
    resolution: "1920×1080 • 60fps",
    codec: "H.264",
    duration: "02:18",
    size: "412 MB",
    uploadedAt: "Today, 09:50 AM",
  },
  {
    id: "ast_03",
    name: "LAV_MIC_DIALOGUE_RAW.wav",
    type: "audio",
    resolution: "48kHz • 24-bit",
    codec: "PCM WAV",
    duration: "12:40",
    size: "218 MB",
    uploadedAt: "Yesterday",
  },
  {
    id: "ast_04",
    name: "REF_APPLE_KEYNOTE_STYLE.mp4",
    type: "reference",
    resolution: "1920×1080 • 30fps",
    codec: "Reference Blueprint",
    duration: "01:45",
    size: "84 MB",
    uploadedAt: "Nov 25, 2026",
  },
  {
    id: "ast_05",
    name: "AMBIENT_PULSE_BED_STEM.wav",
    type: "audio",
    resolution: "48kHz • 24-bit",
    codec: "Stereo WAV",
    duration: "03:30",
    size: "62 MB",
    uploadedAt: "Nov 24, 2026",
  },
  {
    id: "ast_06",
    name: "B_CAM_OVERHEAD_DESK.mp4",
    type: "video",
    resolution: "3840×2160 • 30fps",
    codec: "H.265",
    duration: "08:12",
    size: "1.94 GB",
    uploadedAt: "Nov 22, 2026",
  },
];

export interface ExportJobItem {
  id: string;
  projectTitle: string;
  preset: string;
  aspectRatio: string;
  status: "completed" | "rendering" | "failed";
  progress: number;
  fileSize: string;
  createdAt: string;
}

export const EXPORT_HISTORY: ExportJobItem[] = [
  {
    id: "job_9842",
    projectTitle: "Product Launch Reel — Q4",
    preset: "4K Master • H.265 60fps",
    aspectRatio: "16:9",
    status: "completed",
    progress: 100,
    fileSize: "648 MB",
    createdAt: "Today, 11:05 AM",
  },
  {
    id: "job_9841",
    projectTitle: "GEN Z Neural-X Keynote Cutdown",
    preset: "1080p Vertical • H.264 30fps",
    aspectRatio: "9:16",
    status: "rendering",
    progress: 64,
    fileSize: "—",
    createdAt: "Today, 11:18 AM",
  },
  {
    id: "job_9837",
    projectTitle: "Color Pipeline Walkthrough",
    preset: "1080p Web • H.264 60fps",
    aspectRatio: "16:9",
    status: "completed",
    progress: 100,
    fileSize: "214 MB",
    createdAt: "Yesterday",
  },
  {
    id: "job_9829",
    projectTitle: "Draft Interview Rough Cut",
    preset: "4K ProRes Proxy",
    aspectRatio: "16:9",
    status: "failed",
    progress: 38,
    fileSize: "—",
    createdAt: "Nov 24, 2026",
  },
  {
    id: "job_9821",
    projectTitle: "Agency Case Study — Berlin Studio",
    preset: "1080p Square • H.264 30fps",
    aspectRatio: "1:1",
    status: "completed",
    progress: 100,
    fileSize: "178 MB",
    createdAt: "Nov 22, 2026",
  },
  {
    id: "job_9814",
    projectTitle: "Weekly Tips Vertical Series #12",
    preset: "1080p Vertical • H.264 60fps",
    aspectRatio: "9:16",
    status: "completed",
    progress: 100,
    fileSize: "112 MB",
    createdAt: "Nov 20, 2026",
  },
];

export interface WorkspaceNotification {
  id: string;
  title: string;
  detail: string;
  time: string;
  category: "render" | "team" | "billing";
  unread: boolean;
}

export const INITIAL_NOTIFICATIONS: WorkspaceNotification[] = [
  {
    id: "notif_1",
    title: "4K Master Export Completed",
    detail: "Product Launch Reel — Q4 finished rendering via FFmpeg worker #03.",
    time: "12 mins ago",
    category: "render",
    unread: true,
  },
  {
    id: "notif_2",
    title: "Usage Threshold Notice",
    detail: "You have used 62% (186 / 300 mins) of your monthly Creator Pro ingest quota.",
    time: "2 hours ago",
    category: "billing",
    unread: true,
  },
  {
    id: "notif_3",
    title: "Reference Blueprint Ready",
    detail: "REF_APPLE_KEYNOTE_STYLE.mp4 pacing curve was indexed cleanly.",
    time: "Yesterday",
    category: "render",
    unread: false,
  },
  {
    id: "notif_4",
    title: "Team Member Joined",
    detail: "Maya Lin accepted your workspace invitation with Editor role.",
    time: "Nov 24, 2026",
    category: "team",
    unread: false,
  },
  {
    id: "notif_5",
    title: "Monthly Invoice Paid",
    detail: "Invoice INV-2026-11 ($79.00) was settled cleanly.",
    time: "Nov 01, 2026",
    category: "billing",
    unread: false,
  },
];
