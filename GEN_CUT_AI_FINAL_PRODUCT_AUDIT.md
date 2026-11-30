# GEN CUT AI — Master Product Audit & Improvement Plan

**Company:** GEN Z Neural-X  
**Product:** GEN CUT AI  
**Live Website Audited:** https://gen-cut-ai.vercel.app/  
**Audit Date:** 2026-11-30  
**Scope:** Read-only architectural, live-site, AI quality, NLE editor, 2 GB R2 upload, billing, and security audit. Zero code changes or deployments were performed during this audit.

---

## 1. Executive Summary

GEN CUT AI has a substantial, genuinely working foundation across FastAPI, PostgreSQL + Alembic (`442868024b97`), Celery + Redis, local Ollama (`qwen2.5:7b` + `qwen3-vl:4b`), Faster-Whisper, Silero VAD, PySceneDetect, OpenCV, FFmpeg/FFprobe, and a Next.js 16 dark NLE workspace. Core infrastructure — including 2 GB chunked uploads, atomic credit metering (`FOR UPDATE` + idempotency), Admin RBAC, B-Roll catalog + Qwen recommendations, and multi-track FFmpeg rendering — has been implemented and verified locally.

However, this audit identified **critical (`P0`) and high-priority (`P1`) gaps** between the marketing/UI surface and actual backend execution that must be resolved before public production launch:

1. **Public Pricing vs. Billing Source-of-Truth Mismatch (`P0`)**: Live `/pricing` advertises *Starter ($0)*, *Creator Pro ($24/mo, 300 mins)*, and *Studio Team ($79/mo)* from static `marketing-data.ts`, whereas backend `credit_engine.py` bills *Free (100 credits)*, *Pro ($29/mo, 1200 credits)*, and *Business ($79/mo, 4000 credits)*.
2. **Demo Fallbacks Still Present in Frontend Code (`P1`)**: `use-auth.tsx` retains `signInDemo()` (`Alex Rivera`, `creator@genzneuralx.ai`, `studio`) and `workspace-data.ts` retains hardcoded sample projects (`186 / 300 mins` / `$79.00`). Live unauthenticated `/app*` routes on Vercel currently block access (`Sign in required`), confirming the previously observed Alex/114-of-300-credits view came from an enabled demo session or pre-Phase-6 build.
3. **Cloud R2 Multi-Worker Gap (`P0`)**: Multipart upload and `process_uploaded_asset_task` support Cloudflare R2, but `stream_uploaded_media`, `list_uploaded_media`, `analyze_reference_video`, and 5 Celery AI/render tasks still call `storage.resolve_local_path()`, which fails when files live only in R2.
4. **AI Pipeline Disconnects (`P1`)**: AI-planned `broll`, `music`, and `sfx` clips get `objectKey: None` in `compile_timeline_json()` and are skipped at render; `reference_analysis` uses static heuristic templates when `AI_ANALYSIS_ENABLED=False`; `ShortsGeneratorService` slices before sorting by energy; and `ai_edit_brain.py` omits `beat_timestamps` when applying plans.
5. **Editor Preview vs. FFmpeg Render Mismatches (`P1`)**: Export Modal omits `4:5`; `ProgramMonitor` overlays `V2 B-Roll` over `V1` while FFmpeg concatenates them sequentially; `Effects`, `warmth`, `rotation`, `voiceClarity`, `T1 Text`, `V3 Overlay`, and `exportQualityPreset` are UI/preview-only; ripple delete is missing.
6. **Subscription Lifecycle & Media Stream Auth Gaps (`P0`/`P1`)**: `/refund-policy` promises self-serve subscription cancellation, but no cancel/renewal endpoint or Razorpay subscription webhook handler exists; `stream_uploaded_media` decodes JWT manually without checking `type == "access"` or `User.is_active`.

---

## 2. Existing Completed Features & Module Classification

Legend: **A** = Implemented & verified | **B** = Implemented, not verified in cloud/full depth | **C** = Partially implemented | **D** = Broken | **E** = Missing

| # | Module | Class | Evidence & Verification Status |
|---|--------|-------|-------------------------------|
| 1 | Professional Dark NLE UI | **A** | Verified locally in `qa_step9f_editor_integration.mjs` (Desktop 1440×900 & Tablet 820×1180, 0 console errors). |
| 2 | GEN Z Neural-X branding | **A** | Verified on live Vercel (`/`, `/features`, `/pricing`, `/faq`, `/privacy`, `/terms`, `/refund-policy`) and workspace shell. |
| 3 | AI-first 7-step Project Wizard | **A** | Verified locally (`project-wizard.tsx`); creates project, uploads footage, triggers AI pipeline. |
| 4 | 2GB multipart video upload | **A** | Verified locally up to 2 GB (`qa_phase7_large_uploads.py`: 100 MB, 500 MB, 1 GB, 2 GB, retry, 3 concurrent). |
| 5 | Cloudflare R2 integration | **B** | `boto3` S3-compatible presigned `upload_part` + `complete_multipart` implemented in `storage_service.py`; not yet live-tested against production R2 bucket/CORS. |
| 6 | Local development storage | **A** | Verified locally across uploads, streaming, thumbnails, proxies, and renders. |
| 7 | Qwen2.5:7b | **A** | Verified live via local Ollama (`qa_broll_system.py`, `ai_editing_brain_service.py`). |
| 8 | Qwen3-VL:4b | **A** | Integrated and verified in `analyze_frames_with_vision_sync()` (4-frame limit, missing `mood` key in JSON schema). |
| 9 | Faster-Whisper | **A** | Verified in `transcription_service.py` (`word_timestamps=True`, CPU `int8`); diarization is pause-based heuristic. |
| 10 | PySceneDetect | **A** | Verified in `video_analysis_service.py` (`ContentDetector(threshold=27.0)`). |
| 11 | OpenCV | **A** | Verified for Laplacian sharpness, exposure, and 8×8 `ahash` duplicate scoring. |
| 12 | FFmpeg | **A** | Verified for 16:9, 9:16, 1:1, 4:5 renders, `xfade`, audio mix, ASS burn-in, and FFprobe checks (`qa_step9e_render_engine.mjs`, `qa_broll_system.py`). |
| 13 | Reference Video Intelligence | **C** | Probes real FPS/duration/audio, but cut cadence/tempo/transitions fall back to static heuristic template (`analysis_service.py`). |
| 14 | AI B-roll recommendation | **A** | Verified (`POST /api/v1/broll/recommend` using `qwen2.5:7b` + deterministic fallback). |
| 15 | 20 curated B-roll assets | **A** | Verified (`CURATED_BROLL_CATALOG` generates 20 valid H.264/AAC MP4s with `CC0-1.0` metadata; synthesized studio motion clips, not live stock). |
| 16 | 10 B-roll categories | **A** | Verified (`Nature`, `Business`, `Technology`, `Lifestyle`, `Food`, `Travel`, `Education`, `Cinematic`, `Urban`, `Sports`). |
| 17 | Timeline generation | **C** | Works for `main` + `captions`, but `compile_timeline_json` sets `objectKey: None` for AI `broll`/`music`/`sfx`. |
| 18 | Caption generation | **A** | Verified SRT/VTT/ASS burn-in; `mode="sentence"` hardcoded on export SRT/VTT and animations not emitted to ASS. |
| 19 | Audio beat detection | **C** | Coarse 120-bucket RMS local maxima (`video_analysis_service.py`); `ai_edit_brain.py` omits `beat_timestamps` on apply. |
| 20 | Scene quality scoring | **C** | Single-frame Laplacian sharpness + exposure only; no shake, face focus, or audio SNR. |
| 21 | Duplicate-shot detection | **C** | Single-frame 8×8 `ahash` (`<= 6` Hamming distance); no transcript or multi-frame temporal check. |
| 22 | Credit metering | **A** | Verified (`qa_task03_credit_metering.py` 9/9: atomic `FOR UPDATE`, idempotency, auto-refunds, 402 guard). |
| 23 | Razorpay billing | **C** | Order creation + HMAC webhook verified in tests; missing client-side signature verify, amount check, and subscription cancel/renewal. |
| 24 | Admin RBAC | **A** | Verified (`verify_rbac.mjs`, `admin.py`, `roles.py` permission guards). |
| 25 | PostgreSQL and Alembic | **A** | Verified (`alembic check` clean at head `442868024b97`). |
| 26 | Redis and Celery | **A** | Verified asynchronously in upload proxy/thumbnail generation and Step 9E MP4 renders. |

---

## 3. Live Website Audit (`https://gen-cut-ai.vercel.app/`)

Executed via headless Chromium (`1440×900` desktop and `390×844` mobile) across all 10 routes:

| Route | HTTP | Final URL | Mobile Overflow | Console/Net Errors | Key Observations |
|-------|------|-----------|-----------------|--------------------|------------------|
| `/` | 200 | `/` | No (`false`) | 0 / 0 | Clean GEN Z NEURAL-X / GEN CUT AI hero, interactive preview card (`product_launch_cut_v2.proj`). |
| `/features` | 200 | `/features` | No | 0 / 0 | Reference Engine, B-Roll Intelligence, Interactive Product Preview render cleanly. |
| `/pricing` | 200 | `/pricing` | No | 0 / 0 | Shows **Starter ($0)**, **Creator Pro ($24/mo annual, 300 mins/mo)**, **Studio Team ($79/mo)** — **mismatches backend Free/Pro/Business**. |
| `/faq` | 200 | `/faq` | No | 0 / 0 | Clear Q&A covering Reference Editing, formats, and storage. |
| `/app` | 200 | `/app` | No | 0 / 0 | Protected: renders `"Sign in required — Continue to Sign In"`. |
| `/app/projects/new` | 200 | `/app/projects/new` | No | 0 / 0 | Protected: renders `"Sign in required"`. |
| `/app/editor` | 200 | `/app/editor` | No | 0 / 0 | Protected: renders `"Sign in required"`. |
| `/privacy` | 200 | `/privacy` | No | 0 / 0 | Consistent GEN Z Neural-X legal copy (effective Nov 28, 2026). |
| `/terms` | 200 | `/terms` | No | 0 / 0 | IP ownership clearly stated. |
| `/refund-policy` | 200 | `/refund-policy` | No | 0 / 0 | Claims users *"can cancel future renewals at any time from your workspace"* (backend endpoint missing) and references *Creator Pro / Studio Team*. |

### Investigation: "Welcome back, Alex / creator@genzneuralx.ai / 114 / 300 credits / $79 Studio plan"
- **Current live behavior**: Unauthenticated `/app`, `/app/projects/new`, and `/app/editor` on Vercel no longer display Alex or demo data; they enforce `"Sign in required"`.
- **Root cause of previously observed demo values**:
  - `frontend/src/hooks/use-auth.tsx:85-106` still defines `signInDemo()` which populates `fullName: "Alex Rivera"`, `email: "creator@genzneuralx.ai"`, `planTier: "studio"`, `accessToken: "dev-mock-token"`.
  - `frontend/src/lib/data/workspace-data.ts` still contains hardcoded sample projects (`Product Launch Reel — Q4`, etc.), `186 / 300 mins` (114 remaining of 300), and `$79.00` invoice text.
  - Whenever `NEXT_PUBLIC_ENABLE_MOCK_AUTH=true` was active (prior to Phase 6 hardening), the app hydrated these static values instead of PostgreSQL records.

---

## 4. Detailed Findings by Domain

### 4.1 Website & Dashboard Problems
- **[P0] Pricing & Plan Name Mismatch**
  - *Current behavior*: `/pricing` (`frontend/src/lib/data/marketing-data.ts`) lists *Starter ($0)*, *Creator Pro ($24/mo annual, 300 mins/mo)*, *Studio Team ($79/mo)*. Authenticated `/app/billing` (`backend/app/services/credit_engine.py:82-138`) uses *Free (100 credits)*, *Pro ($29/mo, 1200 credits)*, *Business ($79/mo, 4000 credits)*.
  - *Expected behavior*: Public `/pricing`, `/refund-policy`, and authenticated `/app/billing` share one canonical plan catalog from `GET /api/v1/billing/plans` (with static fallback matching exact backend specs).
  - *Required change*: Align `marketing-data.ts` and `refund-policy/page.tsx` with `Free / Pro / Business` or update `credit_engine.py` plan names/prices and fetch live plans on `/pricing`.
  - *Affected files*: `frontend/src/lib/data/marketing-data.ts`, `frontend/src/components/marketing/pricing-grid.tsx`, `frontend/src/app/(marketing)/refund-policy/page.tsx`, `backend/app/services/credit_engine.py`.
  - *Testing method*: Compare rendered JSON/UI text on `/pricing` and `/app/billing` against `subscription_plans` table.

- **[P1] Residual Demo Auth & Static Sample Data in Frontend**
  - *Current behavior*: `signInDemo()` (`use-auth.tsx:85-106`) and `WORKSPACE_PROJECTS` (`workspace-data.ts`) remain in the codebase and can surface fake `"Alex Rivera"` / `"186 / 300 mins"` data if mock mode is enabled.
  - *Expected behavior*: Production builds completely disable demo credentials and remove static sample project/invoice mocks.
  - *Affected files*: `frontend/src/hooks/use-auth.tsx`, `frontend/src/lib/data/workspace-data.ts`, `frontend/src/lib/env.ts`.
  - *Testing method*: Verify `NEXT_PUBLIC_ENABLE_MOCK_AUTH` cannot bypass auth in `NODE_ENV=production` and search bundle for `creator@genzneuralx.ai`.

### 4.2 AI Editing Quality Problems
- **[P1] AI-Planned B-Roll, Music, and SFX Clips Have `objectKey: None`**
  - *Current behavior*: `compile_timeline_json()` (`backend/app/services/ai_editing_brain_service.py:529`) assigns `"objectKey": primary_object_key if c.kind in ("main", "voice") else None`. Step 9E renderer skips clips without `objectKey` (`video_tasks.py:1258-1277`).
  - *Expected behavior*: AI planner maps `broll` suggestions to real `BrollAsset.object_key` values via `broll_service.recommend_broll_for_context()`.
  - *Affected files*: `backend/app/services/ai_editing_brain_service.py`, `backend/app/services/broll_service.py`.
  - *Testing method*: Run AI Brain `suggest` + `apply` and verify generated `broll` clips carry valid `broll/*.mp4` keys and render in FFmpeg.

- **[P1] `ShortsGeneratorService` Slices Before Sorting by Energy**
  - *Current behavior*: `backend/app/services/shorts_service.py:26, 44, 88` slices `transcript_segments[:max_clips]` and `speech_segments[:max_clips]` before sorting by `energy_score`.
  - *Expected behavior*: Score and sort all candidate segments first, then slice top `max_clips`.
  - *Affected files*: `backend/app/services/shorts_service.py`.
  - *Testing method*: Unit test with a high-energy segment at index `> max_clips` and assert it ranks first.

- **[P1] Reference Video Intelligence Uses Static Heuristic Template**
  - *Current behavior*: `ReferenceIntelligenceService.build_analysis()` (`backend/app/services/analysis_service.py`) probes FPS/duration/audio, then injects hardcoded `cuts_per_minute: 32`, `estimated_tempo_bpm: 118`, and `68% Hard Cut` when `AI_ANALYSIS_ENABLED=False`.
  - *Expected behavior*: Run real PySceneDetect cut-cadence + OpenCV color/luma histogram + librosa/onset tempo analysis on the uploaded reference video.
  - *Affected files*: `backend/app/services/analysis_service.py`, `backend/app/api/v1/endpoints/uploads.py`.
  - *Testing method*: Analyze two distinct reference videos (fast-cut vs slow-cut) and verify distinct measured `cuts_per_minute` and shot durations.

- **[P1] Vision Prompt/Schema Mismatch & Coarse Context Truncation**
  - *Current behavior*: `analyze_frames_with_vision_sync()` (`ai_editing_brain_service.py:275-282`) asks for `"scene mood"` in prose but omits `mood` in the JSON schema; `run_qwen_planner_sync()` (`357-369, 434`) uses `num_ctx: 4096` and truncates `scenes[:20]`, `transcript_segments[:35]`, `silence_intervals[:20]`, `beat_timestamps[:30]`; `ai_edit_brain.py:380-386` does not pass `beat_timestamps` on plan apply.
  - *Expected behavior*: Include `mood` in vision schema, pass `beat_timestamps` on `/ai/edit/apply`, deterministically subtract Silero `silence_intervals` rather than trusting LLM cut math alone, and chunk long timelines.
  - *Affected files*: `backend/app/services/ai_editing_brain_service.py`, `backend/app/api/v1/endpoints/ai_edit_brain.py`.
  - *Testing method*: Integration test comparing Silero silence intervals vs compiled `main` clip gaps and verifying beat alignment on `/ai/edit/apply`.

- **[P2] Single-Frame Shot Scoring, Coarse Beat Grid, & Static Reframing**
  - *Current behavior*: Quality & `ahash` duplicate detection inspect only 1 frame (`start_s + 0.2s`); beat detection uses 120 RMS buckets (`0.5s`/bucket on 60s video); diarization alternates speakers after `1.25s` pauses; `suggested_crop` applies one global `pos_x`/`pos_y` across all clips.
  - *Expected behavior*: Multi-frame motion/blur/face check, onset-based beat detection, and per-scene `focus_x/y` keyframes.
  - *Affected files*: `backend/app/services/video_analysis_service.py`, `backend/app/services/transcription_service.py`, `backend/app/services/ai_editing_brain_service.py`.

### 4.3 NLE Editor Problems
- **[P1] Preview vs. FFmpeg Render Mismatch on `V2 B-Roll` & Missing `4:5` in Export Modal**
  - *Current behavior*: `ProgramMonitor` (`program-monitor.tsx:93`) overlays `brollClip` on top of `mainClip` at the playhead, while `RenderEngineService` (`render_engine_service.py:209`) sorts `main` + `broll` by `startSec` and concatenates them sequentially. Export Modal (`timeline-workspace.tsx:1643-1656`) omits `4:5` (even though `resolve_dimensions` supports `4:5`).
  - *Expected behavior*: Add `4:5` to Export Modal `<select>`; align `RenderEngineService` so `V2 B-Roll` overlays `V1` during overlapping timestamps while preserving `V1` audio continuity.
  - *Affected files*: `frontend/src/features/editing/components/timeline-workspace.tsx`, `backend/app/services/render_engine_service.py`, `backend/app/services/shorts_service.py`.

- **[P1] Stubbed / Preview-Only Inspector Controls & Non-Rendered Tracks**
  - *Current behavior*: `clip.effects`, `rotation`, `color.warmth`, `color.lutPreset`, `voiceClarity`, `previewQuality`, `captionStyle.animation`, `exportQualityPreset`, `T1 Text`, and `V3 Overlay` are editable/previewable in React (`right-inspector-panel.tsx`, `program-monitor.tsx`) but ignored or filtered out before FFmpeg render (`timeline-workspace.tsx:832-839`, `video_tasks.py:1256-1287`, `render_engine_service.py`). `captionStyle` is also outside `TimelineDocument` (not persisted or undoable).
  - *Expected behavior*: Either wire these controls to real FFmpeg filtergraph operations (`eq`/`colorbalance` for warmth, `rotate`, `drawtext` for `T1 Text`, `overlay` for `V3`, bitrate presets for `exportQualityPreset`, ASS `\fad`/`\t` for caption animations) or remove/badge unimplemented controls so users are never misled. Persist `captionStyle` inside `TimelineDocument`.
  - *Affected files*: `frontend/src/features/editing/components/timeline-workspace.tsx`, `frontend/src/features/editing/components/right-inspector-panel.tsx`, `backend/app/services/render_engine_service.py`.

- **[P2] Missing Ripple Delete, Unclamped Trim-End, & Static Clip Waveforms**
  - *Current behavior*: `executeDeleteClip` (`timeline-workspace.tsx:365-381`) leaves gaps; `trim-end` drag (`multi-track-timeline.tsx:142`) doesn't clamp `durationSec` to `sourceDurationSec - trimInSec`; all audio/video clips render the same `waveformPeaks.slice(0, 40)` slice.
  - *Expected behavior*: Add Ripple Delete toggle/action, clamp `trim-end` to source bounds, and slice `waveformPeaks` proportionally to `[trimInSec, trimInSec + durationSec]`.
  - *Affected files*: `frontend/src/features/editing/components/timeline-workspace.tsx`, `frontend/src/features/editing/components/multi-track-timeline.tsx`.

### 4.4 Upload & Storage Problems
- **[P0] Cloud R2 Incompatible with Local-Only Endpoints & Celery Tasks**
  - *Current behavior*: `uploads.py` (`list_uploaded_media`, `stream_uploaded_media`, `analyze_reference_video`) and `video_tasks.py` lines `126, 252, 353, 529, 746` call `storage.resolve_local_path()`, which throws `FileNotFoundError` / `StorageNotConnectedError` when objects reside only in Cloudflare R2.
  - *Expected behavior*: Use `storage.ensure_local_copy()` in Celery tasks, R2 `list_objects_v2` in `list_uploaded_media`, and R2 presigned `get_object` redirects/streams in `stream_uploaded_media` when `is_r2_active()` is true.
  - *Affected files*: `backend/app/api/v1/endpoints/uploads.py`, `backend/app/services/storage_service.py`, `backend/app/workers/tasks/video_tasks.py`.

- **[P1] Missing Storage Quotas, SHA-256 Verification, & Cross-Reload Resume**
  - *Current behavior*: No per-user/per-plan storage quota enforcement exists; `sha256_expected` is stored but never verified on completion; `MultipartUploadController` pause/resume is in-memory only (does not persist `session_id` to resume via `GET /multipart/{session_id}` after refresh); `ETag` fallback (`part_${partNumber}`) fails R2 completion if CORS `ExposeHeaders: ["ETag"]` is missing.
  - *Expected behavior*: Enforce plan storage quotas at `init_multipart_upload`, verify `sha256` or fail loudly on missing `ETag` in R2 mode, and persist active upload `session_id` in `localStorage` for cross-reload resume.
  - *Affected files*: `backend/app/api/v1/endpoints/uploads.py`, `backend/app/services/storage_service.py`, `frontend/src/lib/media/multipart-uploader.ts`.

### 4.5 Billing & Security Risks
- **[P0] `stream_uploaded_media` Bypasses Active-User & Token-Type Checks**
  - *Current behavior*: `backend/app/api/v1/endpoints/uploads.py:508-547` decodes JWT manually without checking `payload.get("type") == "access"` or querying `User.is_active` in PostgreSQL.
  - *Expected behavior*: Validate `payload.get("type") == "access"` and verify `User.is_active` via DB lookup (matching `get_current_user`).
  - *Affected files*: `backend/app/api/v1/endpoints/uploads.py`, `backend/app/core/security.py`.

- **[P0] Missing Subscription Cancellation, Renewal Webhook, & Paid Amount Verification**
  - *Current behavior*: `/refund-policy` promises workspace self-serve cancellation, but `billing.py` has no cancel endpoint, no `subscription.charged` / `subscription.cancelled` webhook handling, and `handle_razorpay_webhook` (`billing.py:216-281`) does not verify `payment.amount == plan_price_cents` or provide a client payment-signature verify endpoint.
  - *Expected behavior*: Implement `POST /api/v1/billing/cancel`, verify `amount` + `currency` in Razorpay webhook, add `POST /api/v1/billing/razorpay/verify`, and handle renewal/expiration tasks.
  - *Affected files*: `backend/app/api/v1/endpoints/billing.py`, `backend/app/services/credit_engine.py`, `frontend/src/app/app/(workspace)/billing/page.tsx`.

- **[P1] Default `JWT_SECRET_KEY` Fallback in `config.py`**
  - *Current behavior*: `backend/app/core/config.py:25` defaults `JWT_SECRET_KEY` to `"replace-with-32-byte-random-secret"`.
  - *Expected behavior*: Fail startup in `ENVIRONMENT=production` if `JWT_SECRET_KEY` is still the default placeholder.
  - *Affected files*: `backend/app/core/config.py`.

---

## 5. Missing Features Evaluation

| Feature | Priority | Editing Quality Impact | Feasibility | Assessment |
|---------|----------|------------------------|-------------|------------|
| **Best Take Selection** | **P1** | **High** | High | Compare repeated takes by sharpness, audio SNR, and speech completeness (Silero + Whisper). |
| **Transcript-based Editing** | **P1** | **High** | High | Delete/reorder Whisper transcript words/sentences to cut `main` timeline clips directly. |
| **Smart Auto Reframing** | **P1** | **High** | Medium | Per-scene OpenCV face/subject tracking -> `9:16` / `4:5` / `1:1` FFmpeg crop keyframes. |
| **Professional Render Queue** | **P1** | **Medium-High** | High | Dedicated `/app/renders` live queue view with Celery progress, ETA, and retry/cancel. |
| **Advanced Caption Designer** | **P2** | **Medium** | High | Persist `captionStyle` in `TimelineDocument` and emit real ASS `\fad`/`\k`/pop animations. |
| **Reusable Editing Templates** | **P2** | **Medium** | High | Save/apply timeline presets (aspect ratio, caption style, pacing, LUT) per user. |
| **Advanced Audio Enhancement** | **P2** | **Medium** | High | Wire `voiceClarity` + `-14 LUFS` `loudnorm` + `acompressor` in FFmpeg. |
| **Professional Color Correction** | **P2** | **Medium** | High | Wire `warmth` (`colorbalance`) and `.cube` `lut3d` in FFmpeg. |
| **AI Storyboard** | **P3** | **Low-Medium** | Medium | Useful for pre-edit planning; secondary to cut/transcript/reframe accuracy. |
| **Background Removal** | **P3** | **Low-Medium** | Low (CPU cost) | Heavy GPU segmentation (`rembg`/MODNet); defer until GPU workers scale. |
| **Team Collaboration** | **P3** | **Low** (editing quality) | Medium | Multi-seat workspaces & shared projects; defer until core SaaS billing & R2 stabilize. |

---

## 6. Website & Studio Redesign Proposal (GEN Z Neural-X)

- **Public Website** (`Home`, `Features`, `How It Works`, `AI Demo`, `Pricing`, `FAQ`, `About`, `Contact`): Keep Neural Obsidian (`#090A0F`) + Electric Indigo (`#4B4DFF`) visual language; replace static pricing with live `Free / Pro / Business` plans; add real rendered sample MP4s on `/features` & `/how-it-works` ("AI Demo") instead of simulated previews.
- **Studio** (`Dashboard`, `AI Create`, `Projects`, `AI Editor`, `Media Library`, `B-roll`, `Templates`, `Brand Kit`, `Render Queue`, `Export History`, `Billing`, `Settings`):
  - Dedicated `Render Queue` page (`/app/renders`) and `B-roll` nav item (`/app/assets?tab=broll`).
  - Surface plan credits, storage quota usage bar, and subscription cancellation controls directly in `/app/billing`.
- **Admin** (`User Management`, `Billing Management`, `Credit Management`, `AI Monitoring`, `Storage Monitoring`, `Render Monitoring`, `Audit Logs`):
  - Extend `/admin` with Storage Monitoring (R2/local bucket usage per user), AI Queue latency/failure metrics, and immutable Audit Logs for RBAC/credit adjustments.

---

## 7. Performance, Database/API & Deployment Requirements

- **Performance**: Cache FFprobe metadata in `MediaAsset.metadata_json` so `render_engine.py` avoids re-probing; stream `720p` proxies in `ProgramMonitor` during editing and swap to original raw footage on final FFmpeg export; index `render_jobs(owner_id, created_at)` and `credit_transactions(user_id, created_at)`.
- **Database/API**: Add `storage_quota_bytes` to `subscription_plans`, `sha256` verification on `multipart_upload_sessions`, and `caption_style` inside `project_timelines.timeline_state`.
- **Cloud Deployment Requirements**:
  - **Vercel**: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_ENABLE_MOCK_AUTH=false`.
  - **Backend + Celery (Docker/VPS/ECS with GPU or CPU)**: `ENVIRONMENT=production`, non-default `JWT_SECRET_KEY`, `DATABASE_URL` (PostgreSQL), `REDIS_URL`, `STORAGE_DRIVER=r2`, `R2_*` credentials, `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET`, `OLLAMA_BASE_URL` (`qwen2.5:7b` + `qwen3-vl:4b`, >= 12 GB VRAM recommended for concurrent vision+text).
  - **Cloudflare R2 CORS**: Must allow `PUT`, `GET`, `HEAD` from Vercel origin and expose `ETag` in `ExposeHeaders`.

---

## 8. Prioritized Development Roadmap & File-by-File Proposed Changes

1. **Phase A — `P0` Security, Billing & Cloud R2 Readiness**
   - Fix `stream_uploaded_media` token-type & `is_active` check (`backend/app/api/v1/endpoints/uploads.py`).
   - Enforce non-placeholder `JWT_SECRET_KEY` in production (`backend/app/core/config.py`).
   - Unify `/pricing` and `/app/billing` plan catalog (`frontend/src/lib/data/marketing-data.ts`, `frontend/src/components/marketing/pricing-grid.tsx`, `frontend/src/app/(marketing)/refund-policy/page.tsx`).
   - Implement Razorpay payment verification, webhook amount check, and subscription cancellation (`backend/app/api/v1/endpoints/billing.py`, `backend/app/services/credit_engine.py`, `frontend/src/app/app/(workspace)/billing/page.tsx`).
   - Replace remaining `resolve_local_path` calls with R2-aware `ensure_local_copy` / presigned URLs (`backend/app/api/v1/endpoints/uploads.py`, `backend/app/services/storage_service.py`, `backend/app/workers/tasks/video_tasks.py`).
2. **Phase B — `P1` AI Pipeline & Editor Render Fidelity**
   - Wire AI-planned `broll` clips to real `BrollAsset` keys (`ai_editing_brain_service.py`), fix `ShortsGeneratorService` pre-sort slicing (`shorts_service.py`), pass `beat_timestamps` on `/ai/edit/apply` (`ai_edit_brain.py`), and implement real PySceneDetect/OpenCV reference analysis (`analysis_service.py`).
   - Add `4:5` to Export Modal (`timeline-workspace.tsx`), align `V2 B-Roll` overlay compositing (`render_engine_service.py`), persist `captionStyle` in `TimelineDocument`, and wire or remove stubbed Inspector controls (`effects`, `warmth`, `rotation`, `voiceClarity`, `T1 Text`).
   - Enforce per-plan storage quotas & SHA-256 / cross-reload upload resume (`uploads.py`, `multipart-uploader.ts`).
3. **Phase C — `P2` High-Value Editing Improvements**
   - Ripple delete, source-bounded trim-end, proportional per-clip waveforms (`multi-track-timeline.tsx`, `timeline-workspace.tsx`), Transcript-based Editing, Best Take Selection, Smart Auto Reframing, and `-14 LUFS` audio mastering.

---

## 9. Test Cases & Definition of Done

- **Test Cases**:
  1. Unauthenticated `/app*` routes redirect/block with zero demo data; `signInDemo` disabled in production.
  2. `/pricing` tiers & prices match `GET /api/v1/billing/plans` 100%.
  3. Razorpay webhook rejects mismatched `amount` or invalid HMAC; user cancellation sets `cancel_at_period_end=true`.
  4. `stream_uploaded_media` rejects refresh tokens (`401`) and deactivated users (`401`/`403`).
  5. R2 end-to-end test: 100 MB multipart upload -> R2 CORS `ETag` completion -> Celery thumbnail/proxy -> R2 presigned stream -> FFmpeg render -> download.
  6. AI Brain generates `broll` clips with valid `objectKey`, `ShortsGeneratorService` picks highest-energy clip anywhere in video, and `4:5` / `16:9` / `9:16` / `1:1` export ratios match FFprobe output dimensions.
- **Definition of Done**:
  - Zero `P0` or `P1` discrepancies between UI controls, public marketing claims, and backend execution.
  - All existing + new QA suites (`qa_broll_system.py`, `qa_step9e_render_engine.mjs`, `qa_step9f_editor_integration.mjs`, `qa_task03_credit_metering.py`, `qa_phase7_large_uploads.py`), `alembic check`, `eslint`, `tsc --noEmit`, and `next build` pass with exit code `0`.
