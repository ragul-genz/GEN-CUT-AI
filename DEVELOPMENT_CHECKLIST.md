# GEN CUT AI — Development Checklist

**Parent Company:** GEN Z NEURAL-X  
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

## Phase 1: Authentication & Multi-Tenant Workspaces
- [ ] Connect real auth provider (Auth.js / Clerk / FastAPI JWT + Refresh Tokens)
- [ ] Enforce server-side session verification in Next.js middleware & FastAPI `get_current_user`
- [ ] Implement RBAC (`user`, `editor`, `admin`, `super_admin`) across `/app` and `/admin`
- [ ] Add organization/team workspace invites and role assignment
- [ ] Wire `/login`, `/register`, `/forgot-password`, and OAuth callbacks

## Phase 2: Database & Migrations
- [ ] Run initial Alembic migration for `users`, `workspaces`, `projects`, `assets`, and `render_jobs`
- [ ] Add soft-delete, audit logs, and usage ledger tables
- [ ] Set up database connection pooling and read-replica readiness

## Phase 3: Media Ingest & Storage Pipeline
- [ ] Implement presigned S3 / Cloudflare R2 multipart upload from `frontend/src/features/assets`
- [ ] Extract video metadata (codec, fps, resolution, duration, audio channels) via `ffprobe`
- [ ] Generate waveform peaks, filmstrip thumbnails, and low-res proxy streams via Celery + FFmpeg
- [ ] Implement asset quota validation per subscription tier

## Phase 4: Timeline Editor & Rendering Engine
- [ ] Connect `EditorShell` timeline state to persisted project timeline JSON schema
- [ ] Implement deterministic FFmpeg filter-graph builder for cuts, transitions, overlays, and audio tracks
- [ ] Stream real-time Celery render progress over WebSockets / SSE to the frontend
- [ ] Support 720p, 1080p, and 4K export presets

## Phase 5: AI Video Editing Capabilities (Deferred — Do Not Start Until Phase 1–4 Ready)
- [ ] Speech-to-text transcription & word-level timeline alignment
- [ ] Smart silence/filler-word removal & scene-cut detection
- [ ] AI auto-reframing (16:9 to 9:16), B-roll suggestions, and stylized captions
- [ ] Credit metering & GPU worker queue separation

## Phase 6: Billing, Admin Operations & Launch Readiness
- [ ] Integrate Stripe subscriptions, usage-based credit packs, and webhook verification
- [ ] Wire Admin metrics (MRR, active render queues, GPU/FFmpeg worker health, flagged accounts)
- [ ] Configure OpenTelemetry, Sentry error tracking, and structured log aggregation
- [ ] Run end-to-end Playwright smoke tests, load tests, and CI/CD pipelines
