# GEN CUT AI — PHASE 1 COMPLETE CODEBASE AUDIT

**Product:** GEN CUT AI (GEN Z NEURAL-X)  
**Production Frontend URL:** `https://gen-cut-ai.vercel.app/`  
**Scope:** Full-stack codebase inspection (Next.js 16 frontend, FastAPI backend, PostgreSQL + Alembic, Redis + Celery, FFmpeg/FFprobe, Ollama Qwen2.5 + Qwen3-VL, Faster-Whisper, Auth/RBAC, Storage, Credit Metering).  
**Rule:** Audit-only deliverable; no redesign or feature code changes were performed.

---

## 1. Working Features (Verified End-to-End)

### Backend & Infrastructure
- **FastAPI Core & Health (`backend/app/main.py`, `health.py`, `ai_infra.py`)**: Live `GET /api/v1/health` and `GET /api/ai/system-status` reporting real PostgreSQL, Redis, Celery worker, FFmpeg/FFprobe, and Ollama (`qwen2.5:7b` + `qwen3-vl:4b`) status.
- **PostgreSQL + Alembic (`backend/alembic/versions/`)**: 19 ORM tables across 2 clean migrations (`714f5713b7b7_initial_schema.py` and `7a9a8748944f_add_credit_metering_and_billing.py`), verified with `alembic check` (zero drift).
- **Authentication & 5-Role RBAC (`auth.py`, `security.py`, `roles.py`)**: Bcrypt password hashing, HS256 JWT access/refresh tokens + `HttpOnly` cookies, email verification OTP, TOTP 2FA setup/verify/disable, and server-side RBAC (`user`, `support`, `finance_manager`, `admin`, `super_admin`).
- **Media Upload, Listing, Streaming & Deletion (`uploads.py`, `storage_service.py`)**: Multipart upload up to 2 GB (`POST /api/v1/uploads/media`), FFprobe validation & metadata extraction, `GET /api/v1/uploads/media` with project association, `DELETE /api/v1/uploads/media`, and byte-range media streaming (`GET /api/v1/uploads/media/file`).
- **Step 9B Video Analysis (`video_analysis.py`, `video_analysis_service.py`)**: Celery-backed FFprobe telemetry, PySceneDetect scene boundaries, OpenCV frame/storyboard extraction, motion scoring, WAV extraction, and 120-point waveform generation.
- **Step 9C Speech & Captions (`speech_captions.py`, `transcription_service.py`)**: Faster-Whisper + Silero VAD English/Tamil transcription, editable transcript segments, caption styling presets, and SRT/VTT export.
- **Step 9D AI Editing Brain (`ai_edit_brain.py`, `ai_editing_brain_service.py`)**: Ollama `qwen2.5:7b` text planning + `qwen3-vl:4b` keyframe vision understanding with strict Pydantic schema/bounds validation and non-destructive timeline compilation.
- **Step 9E FFmpeg Render Engine (`render_engine.py`, `render_engine_service.py`)**: Multi-clip trim/crop/aspect (`16:9`, `9:16`, `1:1`, `4:5` across `720p`, `1080p`, `4K` with source-resolution 4K guard), `xfade` transitions, audio mixing/denoise/fades, ASS subtitle burn-in, cancel/retry, and FFprobe output verification.
- **Credit Metering & Billing (`credit_engine.py`, `billing.py`, `admin.py`)**: Atomic `SELECT ... FOR UPDATE` balance deductions, unique `idempotency_key` ledger entries, retry idempotency, automatic failed/cancelled job refunds, Free/Pro/Business plans, Razorpay order/HMAC-SHA256 webhook handler, and RBAC-protected Admin credit/subscription controls.

### Frontend (`frontend/src/`)
- **7-Step AI New Project Wizard (`/app/projects/new`)**: Multi-clip raw upload, reference video FFprobe style analysis, AI prompt/instructions, 10 editing styles, aspect ratio/resolution/FPS selection, and one-click auto-edit launch.
- **9-Stage Auto-Edit Workspace (`/app/projects/[id]/analysis`)**: Real-time pipeline orchestration (Analysis -> Whisper -> Qwen Brain -> Timeline -> FFmpeg Render) with live MP4 preview, download, and manual editor handoff.
- **Multi-Track NLE Timeline Editor (`/app/editor/[projectId]`)**: V1/V2/V3/T1/C1/A1/A2/A3 tracks, Program Monitor (`16:9`, `9:16`, `1:1`, `4:5`), color/transform/audio/caption inspectors, undo/redo + DB revisions, and Export modal.
- **Workspace Pages**: `/app` Dashboard, `/app/projects`, `/app/assets` (with upload & delete), `/app/exports`, `/app/billing`, `/app/ai-tools`, `/app/settings`, `/app/usage`, `/admin`.

---

## 2. Broken / Incomplete Features

1. **Legacy Export & Jobs Endpoints Not Wired to Celery**:
   - `backend/app/api/v1/endpoints/jobs.py:14-17` (`POST /api/v1/jobs`) returns `501` (`"scheduled for Phase 4"`).
   - `backend/app/api/v1/endpoints/projects.py:525` (`POST /api/v1/projects/{id}/timeline/export`) creates a `RenderJob` row without dispatching Celery (`"Celery FFmpeg worker execution runs in Phase 4"`). The real FFmpeg pipeline runs via `POST /api/render/start` (`render_engine.py`), creating two diverging export paths.
2. **Client-Orchestrated 9-Stage Auto-Edit Pipeline (`auto-edit-pipeline-panel.tsx`)**:
   - The 9-stage Auto-Edit flow is chained from the browser via sequential API calls + polling. Closing or refreshing the tab mid-run halts subsequent stages instead of executing as a resumable server-side Celery workflow/DAG.
3. **Production Backend Connectivity on Vercel (`https://gen-cut-ai.vercel.app/`)**:
   - Vercel serves only the Next.js frontend; FastAPI, PostgreSQL, Redis, Celery, FFmpeg, Faster-Whisper, and Ollama are not deployed to cloud infrastructure yet.

---

## 3. Mock Implementations & Static Data

1. **Workspace Sub-Pages Using Local React State Only (No Backend Persistence)**:
   - `frontend/src/app/app/(workspace)/team/page.tsx` — uses static `INITIAL_MEMBERS` + local `useState` (invites/role changes are not persisted to PostgreSQL).
   - `frontend/src/app/app/(workspace)/support/page.tsx` — local `submitted` state only (no ticket API or email/database persistence).
   - `frontend/src/app/app/(workspace)/brand-kit/page.tsx` — local `useState` for hex colors/fonts/LUT/watermark (not persisted or applied to FFmpeg renders).
   - `frontend/src/app/app/(workspace)/templates/page.tsx` — static catalog filter with no backend template seeding/cloning API.
2. **Legacy Auth & Demo-Project Fallbacks**:
   - `frontend/src/app/(auth)/forgot-password/page.tsx:38` and `reset-password/page.tsx:17,45` retain `"demo-reset-token"` mock fallback branches.
   - `frontend/src/app/(auth)/login/page.tsx`, `register/page.tsx`, `two-factor/page.tsx` retain `signInDemo` / `requireTwoFactorDemo` fallback paths when `enableMockAuth` is enabled.
   - `frontend/src/app/(marketing)/how-it-works/page.tsx:48` and `frontend/src/app/app/(workspace)/editor/page.tsx:101` link to `/app/editor/demo-project` (`dev-mock-token` / `workspace-data.ts` demo fallback).

---

## 4. Missing Integrations

1. **Cloud Object Storage (`S3` / `Cloudflare R2`)**: `StorageService` (`storage_service.py`) only implements `STORAGE_DRIVER="local"` (`./media_tmp`). Presigned multipart uploads, cloud artifact URLs, and shared worker storage are missing for multi-node/cloud deployment.
2. **Transactional Email Delivery**: Email verification OTPs and password-reset tokens are generated in `auth.py` (returned in `DEBUG` mode), but no SMTP / Resend / SES provider is integrated to send real emails in production.
3. **Google OAuth Production Flow**: Config placeholders exist (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), requiring live OAuth credentials in production.
4. **Live Payment Gateway Credentials**: Razorpay checkout and HMAC-SHA256 webhook verification are implemented in `billing.py`, awaiting live `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in production.
5. **Server-Side Auto-Edit Orchestrator**: No single backend endpoint/Celery chain runs the full Auto-Edit pipeline end-to-end autonomously on the server.
6. **AI Editing Quality Enhancements (Next Roadmap Target)**: No AI-driven B-roll insertion, beat-synced music cutting, smart reframe subject-tracking (face/object centering for `9:16` / `4:5`), or automated audio ducking on FFmpeg renders yet.

---

## 5. Security Issues

1. **Default Fallback JWT Secret (`backend/app/core/config.py:25`)**: `JWT_SECRET_KEY` defaults to `"replace-with-32-byte-random-secret"`. Startup must fail fast in `ENVIRONMENT=production` if a weak/default secret is present.
2. **JWT Token in Query String (`backend/app/api/v1/endpoints/uploads.py:108`)**: `GET /api/v1/uploads/media/file?token=...` accepts bearer JWTs in the URL query string, which can leak into proxy/access logs. Should use `HttpOnly` cookies or short-lived single-file signed URLs.
3. **CORS & Production Origins**: `CORS_ORIGINS` defaults to `localhost` origins; production must strictly allowlist `https://gen-cut-ai.vercel.app` and custom domains.
4. **Mock Auth Flags in Frontend**: `signInDemo` / `dev-mock-token` paths should be strictly disabled in production builds (`NEXT_PUBLIC_ENABLE_MOCK_AUTH=false`).

---

## 6. Performance Issues

1. **Single Unpartitioned Celery Queue (`celery_app.py`)**: Heavy FFmpeg 1080p/4K renders and Qwen/Whisper AI jobs share one queue (`concurrency=2`) with no dedicated `ai` vs `render` queues, no `task_time_limit` / `task_soft_time_limit`, and no worker autoscaling.
2. **Synchronous `subprocess.run` & `httpx.Client` Blocking**: Long-running FFmpeg encodes and Ollama calls run synchronously inside Celery workers (acceptable per worker process, but `concurrency=2` limits parallel throughput; FastAPI `/api/v1/projects/{id}/analysis` also calls `ffprobe` / Ollama during HTTP request handling).
3. **Full-File Local Disk Reads**: `upload_media_file` streams into local disk and runs `ffprobe` synchronously during the HTTP upload request; large multi-GB files in production will benefit from direct-to-S3/R2 presigned uploads.
4. **Frontend Editor Initial Load**: Mounting `/app/editor/[projectId]` fires 5+ parallel fetches (`project`, `analysis`, `timeline`, `ai/jobs`, `transcript`, `render/history`), which can be consolidated or server-prefetched.

---

## 7. Required Changes (Prioritized Roadmap)

1. **AI Editing Quality (Next Priority)**:
   - Upgrade Qwen + Vision + Whisper prompt & timeline compiler for beat/pause-aware cuts, smart subject-centered `9:16` / `4:5` reframing (`positionX`/`positionY`), automatic music ducking, and multi-clip pacing consistency.
2. **Server-Side Auto-Edit Pipeline & Legacy Route Cleanup**:
   - Move the 9-stage Auto-Edit orchestration into a single resumable Celery chain/task on the backend; deprecate or wire `POST /api/v1/jobs` and `POST /api/v1/projects/{id}/timeline/export` to `render_engine`.
3. **Replace Remaining Static Workspace Sub-Pages**:
   - Back `/app/brand-kit` (and apply brand LUT/watermark/font to FFmpeg renders), `/app/templates`, `/app/team`, and `/app/support` with real PostgreSQL models/APIs, and remove `demo-reset-token` / `demo-project` mock fallbacks in production.
4. **Security & Production Hardening**:
   - Enforce strong `JWT_SECRET_KEY` at startup when `ENVIRONMENT=production`, replace `?token=` media streaming with cookie/short-lived signed URLs, and split Celery into `ai` and `render` queues with timeouts.
5. **Cloud Infrastructure Deployment**:
   - Deploy FastAPI + Celery + PostgreSQL + Redis + FFmpeg/Faster-Whisper + GPU Ollama + S3/R2 storage and connect `https://gen-cut-ai.vercel.app/`.
