# GEN CUT AI — Development Checklist

**Parent Company:** GEN Z Neural-X  
**Product:** GEN CUT AI (*Every Frame. Perfectly Crafted.*)

---

## Phase 0: Project Architecture & Foundation (Completed)
- [x] Initialize Next.js (App Router) + TypeScript + Tailwind CSS frontend (`frontend/`)
- [x] Configure `shadcn/ui` tokens, Lucide icons, and shared design system (`frontend/src/styles/tokens.css`)
- [x] Separate route groups for Marketing (`(marketing)`), Auth (`(auth)`), User App (`app/`), and Admin (`admin/`)
- [x] Create reusable layout shells (`MarketingShell`, `AuthShell`, `DashboardShell`, `EditorShell`, `AdminShell`)
- [x] Scaffold domain feature modules (`projects`, `editing`, `assets`, `billing`, `analytics`)
- [x] Implement typed API client, endpoint registry, and error/retry normalization (`frontend/src/services/`)
- [x] Implement auth-ready state, role guards, and proxy routing (`frontend/src/lib/auth/`, `frontend/src/proxy.ts`)
- [x] Build global & route-level loading, error boundary, and empty-state components
- [x] Organize Python FastAPI + PostgreSQL + Redis/Celery + FFmpeg backend skeleton (`backend/`)
- [x] Add Docker Compose orchestration and environment variable templates

---

## Phase 1: Brand Identity, Public Site, Auth & User Dashboard (Completed & Verified)
- [x] Design complete GEN CUT AI brand identity (`BrandMark`, `BrandLogo`, `/brand`, SVG variants, favicon)
- [x] Build public marketing website (10 pages: `/`, `/features`, `/how-it-works`, `/pricing`, `/about`, `/contact`, `/faq`, `/privacy`, `/terms`, `/refund-policy`)
- [x] Build complete authentication UI (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/two-factor`, `/oauth/google/callback`)
- [x] Implement FastAPI JWT + Refresh Token + `HttpOnly` cookie sessions, password hashing (`bcrypt`), email verification, reset, and 2FA endpoints (`backend/app/api/v1/endpoints/auth.py`)
- [x] Implement 5-role RBAC (`user`, `super_admin`, `admin`, `support`, `finance_manager`) with server-side Next.js Proxy, Server Component gates, and FastAPI dependencies
- [x] Add Google OAuth integration-ready URL/state & callback exchange (requires `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` credentials in production)
- [x] Build complete `/app` User Dashboard with 14 sidebar destinations, 11 dashboard widgets, search, filters, pagination, loading skeletons, and empty states
- [x] Build 7-step New Project Creation Wizard (`/app/projects/new` + `/app/new` redirect) with client-side video validation, `<canvas>` thumbnail/duration/resolution extraction, real `XMLHttpRequest` multipart uploads (`POST /api/v1/uploads/media`), FFprobe reference analysis (`POST /api/v1/uploads/analyze-reference`), 503 storage-disconnected guard, PostgreSQL project persistence (`POST /api/v1/projects`), and integration into `/app/projects` & `/app/editor/[projectId]`
- [x] Build Reference Video Intelligence module (`/app/projects/[id]/analysis`) with 11-metric Reference Analysis, 7-metric RAW Footage Analysis (backed by real FFprobe stream inspection when locally uploaded), interactive 8-column AI Editing Plan review & approval (`GET/POST /api/v1/projects/{id}/analysis`, `POST /api/v1/projects/{id}/analysis/approve`), and explicit AI-backend-not-connected preview notice
- [x] Build browser-based NLE Video Editing Workstation (`/app/editor/[projectId]`) with Top Toolbar (`Undo`, `Redo`, `Save`, `Preview`, `Export`, `Settings`), 9-category Left Asset Sidebar (`Media`, `B-roll`, `Music`, `Sound Effects`, `Text`, `Captions`, `Transitions`, `Effects`, `AI Assets`), Center Program Monitor (`<video>` byte-range streaming via `GET /api/v1/uploads/media/file`, timecode, playback speed, resolution preview, fullscreen), interactive 8-track timeline (move, edge-trim, split, delete, lock, visibility, mute, zoom), Right Inspector (`Position`, `Scale`, `Rotation`, `Speed`, `Volume`, `Color settings`, `Effects`, `Transitions`), Natural Language AI Assistant with destructive-operation proposal previews, PostgreSQL auto-save & revision restore (`GET/PUT /api/v1/projects/{id}/timeline`), and export job queuing (`POST /api/v1/projects/{id}/timeline/export`)

---

## Phase 2: Database Migrations & Persistent Workspace CRUD (Next Phase)
- [ ] Configure & run Alembic migrations (`users`, `workspaces`, `projects`, `assets`, `render_jobs`, `team_invites`)
- [ ] Replace remaining frontend workspace mock datasets (`workspace-data.ts`: exports, assets, templates, brand kit, team, billing) with live PostgreSQL-backed FastAPI CRUD endpoints
- [ ] Add real SMTP / transactional email delivery for verification & password reset tokens
- [ ] Add TOTP verification library (`pyotp`) for live authenticator code checking and encrypted secret storage

## Phase 3: Media Ingest & Storage Pipeline
- [ ] Implement presigned S3 / Cloudflare R2 multipart upload from `frontend/src/features/assets`
- [x] Extract video metadata (codec, fps, resolution, duration, audio channels) via `ffprobe`
- [x] Generate real FFmpeg acoustic waveform peaks, extracted 16kHz WAV audio tracks, and scene JPG thumbnails via Celery + FFmpeg (`ai.process_video_analysis`)
- [ ] Implement asset quota validation per subscription tier

## Phase 4: Timeline Editor & Rendering Engine
- [x] Connect `EditorShell` / `TimelineWorkspace` state to persisted PostgreSQL timeline JSON & revision snapshots (`GET/PUT /api/v1/projects/{id}/timeline`)
- [x] Implement deterministic FFmpeg timeline render pipeline (trim, scale/crop/pad aspect ratios, fade transitions, audio mix/denoise, SRT subtitle burn-in) via Celery (`ai.render_mp4`)
- [x] Poll live Celery/FFmpeg render progress (`-progress pipe:1`) & serve downloadable/playable MP4 masters (`GET /api/v1/uploads/media/file`)
- [x] Support 720p, 1080p, and 4K export presets

## Phase 5: AI Video Editing Capabilities (Step 09 Implemented)
- [x] Real Whisper STT integration supporting English (`en`) & Tamil (`ta`) (`ai.transcribe_audio`, requires server-side `OPENAI_API_KEY` or `faster-whisper`) + editable transcript store
- [x] FFmpeg `silencedetect` silence detection & timeline removal + FFmpeg `select(gt(scene,...))` scene detection & JPG thumbnails
- [x] Word-by-word & sentence-based Auto Captions with font/size/color/position/animation controls, UTF-8 `.SRT` export, and Shorts Generator (`9:16`, `16:9`, `1:1`)
- [x] AI Processing & Export Queue Dashboard (`/app/exports` + Studio Queue tab) with live status, progress %, failure diagnostics, and retry
- [ ] Credit metering & GPU worker queue separation

## Phase 6: Billing, Admin Operations & Launch Readiness
- [ ] Integrate Stripe subscriptions, usage-based credit packs, and webhook verification
- [ ] Wire Admin metrics (MRR, active render queues, GPU/FFmpeg worker health, flagged accounts)
- [ ] Configure OpenTelemetry, Sentry error tracking, and structured log aggregation
- [x] Run end-to-end Playwright smoke tests, edge-case & security tests

---

## Step 9A–9G: Real AI Infrastructure, Video Pipeline, Editor Integration & Final QA (Verified)
- [x] **Step 9A**: Ollama (`qwen2.5:7b`, `qwen3-vl:4b`), FFmpeg/FFprobe, Redis, Celery worker & PostgreSQL health/status endpoints (`/api/ai/health`, `/api/ai/system-status`, `/api/ai/ffmpeg-check`)
- [x] **Step 9B**: PySceneDetect `ContentDetector`, OpenCV configurable thumbnails + storyboard, FFprobe stream metadata, FFmpeg 16kHz WAV extraction & NumPy-backed RMS waveform (`/api/video/analyze`, `/analysis`, `/scenes`, `/metadata`)
- [x] **Step 9C**: Faster-Whisper STT (`auto`/`en`/`ta`), word & sentence timestamps, Silero VAD ONNX pause/silence detection & preview, SRT/VTT import & export, 6 caption presets & 8 style controls
- [x] **Step 9D**: Local Ollama Qwen2.5 + Qwen3-VL AI Editing Brain (`/api/ai/edit/capabilities`, `/suggest`, `/highlights`, `/shorts`, `/apply`), strict allowlisted schema validation, Accept/Reject/Undo
- [x] **Step 9E**: Multi-track FFmpeg Render Engine (`/api/render/start`, `/status`, `/cancel`, `/retry`, `/download`, `/history`) with crop/aspect conversion (`9:16`, `16:9`, `1:1`), `xfade`, speed `atempo`, audio mix/fade, styled ASS burn-in, SRT/VTT export, 4K capability guard, temp dir cleanup
- [x] **Step 9F**: Full NLE Editor integration (`/app/editor/[projectId]`) connecting Left Sidebar hubs (`Media Library`, `AI Assistant`, `Captions`, `Scenes`, `Audio`, `Effects`, `Transitions`, `Export`), Monitor seek/aspect/resolution, Timeline scene markers & clip reordering, Inspector caption settings & transition durations, duplicate-job guards, destructive-action confirmations, keyboard shortcuts, desktop/tablet responsiveness
- [x] **Step 9G**: Comprehensive E2E Playwright & API QA across short/long (70s HD)/English/Tamil/Mixed/Silent/BGM-mixed videos, invalid/corrupt uploads, cancel/retry, auth (401), path traversal (400), cross-user isolation (403/404), memory/CPU/GPU telemetry
