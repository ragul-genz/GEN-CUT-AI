# GEN CUT AI — PHASE 01: COMPLETE PROJECT & DESKTOP TRANSFORMATION AUDIT

**Company:** GEN Z Neural-X  
**Product:** GEN CUT AI  
**Audit Scope:** Full-stack Frontend, Backend, Video Editing Engine, AI Engine (with live inference tests), Performance & Crash Audit, and Tauri Desktop Transformation Strategy.  
**Rules Observed:** Zero code deleted, zero production data modified, zero breaking changes, zero implementation started.

---

## 1. Current Architecture

- **Frontend (`frontend/`)**: Next.js `16.4.6` (Turbopack, React `19.3.0`, TypeScript, Tailwind CSS v4, Radix UI). `frontend/next.config.ts` enables `cacheComponents: true` and `partialPrefetching: true` with dynamic App Router routes (`/app/editor/[projectId]`, `/app/projects/[id]/analysis`) and **no** `output: "export"`.
- **Backend (`backend/`)**: FastAPI + SQLAlchemy 2.0 (async `asyncpg`) + PostgreSQL 16 + Alembic (head `442868024b97`) + Redis 7 + Celery (`gencut_worker`).
- **Media & AI Engines**: FFmpeg/FFprobe subprocesses, OpenCV, PySceneDetect (`ContentDetector`), Faster-Whisper (`int8` CPU), Silero VAD ONNX, and local Ollama (`http://localhost:11434`, models `qwen2.5:7b` and `qwen3-vl:4b`).
- **Storage & Billing**: Local disk (`STORAGE_LOCAL_DIR`) + S3-compatible Cloudflare R2 (`boto3` 16 MB multipart presigned URLs), PostgreSQL atomic credit ledger (`FOR UPDATE`), and Razorpay Orders + HMAC webhooks.

### Live Health & AI Inference Verification (Executed 2026-11-30)
- `GET http://localhost:8000/api/v1/health`: `200 OK` in **101.8 ms** (`database: configured`, `redis: configured`, `celery: configured`, `ffmpeg: ffmpeg`).
- `qwen2.5:7b` live JSON chat inference: **32,089.8 ms** (cold load) -> `{"ok": true, "cut_sec": 2.5}`.
- `qwen3-vl:4b` live vision JSON inference: **27,388.9 ms** (cold load) -> `{"subject": "test"}`.

---

## 2. Existing Working Features (Verified)

| Feature | File Path | Function / Component | Evidence |
|---------|-----------|----------------------|----------|
| Dark NLE Studio & Responsive Layout | `frontend/src/features/editing/components/timeline-workspace.tsx` | `TimelineWorkspace` | `qa_step9f_editor_integration.mjs` passed (1440×900 & 820×1180, 0 console errors). |
| 2 GB Multipart Upload (16 MB chunks, 3–4 concurrent, pause/resume/retry/cancel) | `frontend/src/lib/media/multipart-uploader.ts`, `backend/app/api/v1/endpoints/uploads.py` | `MultipartUploadController`, `init_multipart_upload` | `qa_phase7_large_uploads.py` passed (100 MB, 500 MB, 1 GB, 2 GB, chunk retry, 3 concurrent). |
| FFmpeg Multi-Aspect Rendering (`16:9`, `9:16`, `1:1`, `4:5`) & Cancel/Retry | `backend/app/services/render_engine_service.py`, `backend/app/api/v1/endpoints/render_engine.py` | `RenderEngineService.render_timeline_sync` | `qa_step9e_render_engine.mjs` passed (720×1280, 720×720, ASS captions, BGM mix). |
| Curated B-Roll Catalog (20 clips, 10 categories), Favourites, & Qwen Recommender | `backend/app/services/broll_service.py`, `backend/app/api/v1/endpoints/broll.py` | `recommend_broll_for_context`, `set_broll_favourite` | `qa_broll_system.py` passed (all 10 categories, `qwen2.5:7b` match 0.92, FFmpeg render). |
| Credit Metering, Auto-Refunds & Admin RBAC | `backend/app/services/credit_engine.py`, `backend/app/api/v1/endpoints/admin.py` | `CreditEngine`, `require_permission` | `qa_task03_credit_metering.py` (9/9) & `verify_rbac.mjs` passed. |
| Faster-Whisper & Silero VAD Transcription/Silence | `backend/app/services/transcription_service.py`, `backend/app/services/silence_vad_service.py` | `TranscriptionService.transcribe_sync`, `detect_with_silero_vad_sync` | Verified in `qa_step9c_speech_captions.mjs` & `qa_step9f_editor_integration.mjs`. |

---

## 3. Broken Features

1. **AI-Planned B-Roll/Music/SFX Clips Skipped at Render**
   - **File path**: `backend/app/services/ai_editing_brain_service.py` (line 529) & `backend/app/workers/tasks/video_tasks.py` (lines 1258–1277)
   - **Function**: `compile_timeline_json`
   - **Current status**: Broken
   - **Evidence**: Line 529 sets `"objectKey": primary_object_key if c.kind in ("main", "voice") else None`, so AI-generated `broll`, `music`, and `sfx` clips are dropped by `step9e_render_video_task`.
   - **Recommended solution**: Resolve AI-planned `broll` items against `BrollAsset.object_key` via `broll_service.recommend_broll_for_context()`.

2. **`ShortsGeneratorService` Pre-Sort Slicing Bug**
   - **File path**: `backend/app/services/shorts_service.py` (lines 26, 44, 88)
   - **Function**: `ShortsGeneratorService.suggest_shorts`
   - **Current status**: Broken ranking logic
   - **Evidence**: Slices `transcript_segments[:max_clips]` before sorting by `energy_score`.
   - **Recommended solution**: Score and sort all segments before slicing `[:max_clips]`.

3. **Export Modal Missing `4:5` Aspect Ratio**
   - **File path**: `frontend/src/features/editing/components/timeline-workspace.tsx` (lines 1643–1656)
   - **Component**: `TimelineWorkspace` Export Modal
   - **Current status**: Broken UI parity
   - **Evidence**: `<select aria-label="Export aspect ratio">` lists only `16:9`, `9:16`, `1:1` despite `RenderEngineService.resolve_dimensions` supporting `4:5`.
   - **Recommended solution**: Add `<option value="4:5">` to Export Modal and `ShortsGeneratorService`.

4. **`V2 B-Roll` Preview vs. Export Mismatch**
   - **File path**: `frontend/src/features/editing/components/program-monitor.tsx` (line 93) vs `backend/app/services/render_engine_service.py` (line 209)
   - **Function/Component**: `ProgramMonitor` vs `RenderEngineService.render_timeline_sync`
   - **Current status**: Broken WYSIWYG parity
   - **Evidence**: Preview overlays `brollClip ?? mainClip` at playhead; FFmpeg sorts and concatenates `main` + `broll` sequentially.
   - **Recommended solution**: Composite `V2 B-Roll` over `V1` in FFmpeg during overlapping intervals while retaining `V1` audio.

5. **Public `/pricing` vs. Backend Billing Plans Mismatch**
   - **File path**: `frontend/src/lib/data/marketing-data.ts` vs `backend/app/services/credit_engine.py` (lines 82–138)
   - **Current status**: Broken consistency
   - **Evidence**: Live `/pricing` shows *Starter ($0)*, *Creator Pro ($24/mo)*, *Studio Team ($79/mo)*; backend bills *Free*, *Pro ($29/mo)*, *Business ($79/mo)*.
   - **Recommended solution**: Drive `/pricing` directly from `GET /api/v1/billing/plans`.

---

## 4. Incomplete Features

1. **Preview-Only Inspector Controls & Non-Rendered Tracks**: `clip.effects`, `rotation`, `color.warmth`, `color.lutPreset`, `voiceClarity`, `previewQuality`, `captionStyle.animation`, `exportQualityPreset`, `T1 Text`, and `V3 Overlay` (`right-inspector-panel.tsx`, `program-monitor.tsx`, `timeline-workspace.tsx:832-839`) are not wired to FFmpeg. Also `captionStyle` is outside `TimelineDocument` (not persisted or undoable).
2. **Cloud R2 Multi-Worker Support**: `uploads.py` (`list_uploaded_media`, `stream_uploaded_media`, `analyze_reference_video`) and `video_tasks.py` (`lines 126, 252, 353, 529, 746`) still call `storage.resolve_local_path()` instead of R2 presigned URLs or `storage.ensure_local_copy()`.
3. **Reference Video Intelligence**: `analysis_service.py` probes FPS/duration/audio, but falls back to hardcoded template cadence (`32` cuts/min, `118` BPM) when `AI_ANALYSIS_ENABLED=False`.
4. **AI Brain Beat Sync & Vision Mood**: `ai_edit_brain.py:380-386` omits `beat_timestamps` on `/ai/edit/apply`; `analyze_frames_with_vision_sync()` asks for `"scene mood"` without a `mood` key in its JSON schema (`ai_editing_brain_service.py:275-282`).
5. **Razorpay Subscription Lifecycle**: `billing.py:216-281` lacks paid-amount verification, client payment-signature verify endpoint, and user cancellation/renewal webhook handling.
6. **Upload Integrity & Cross-Reload Resume**: `sha256_expected` is never verified (`uploads.py:392`), and `MultipartUploadController` pause/resume is in-memory only.
7. **Media Stream Auth Check**: `stream_uploaded_media` (`uploads.py:508-547`) decodes JWTs manually without validating `type == "access"` or `User.is_active`.

---

## 5. Missing Features

- **Ripple Delete** (`timeline-workspace.tsx:365-381` only filters out the clip, leaving timeline gaps).
- **Per-Plan Storage Quotas** (`credit_engine.py`, `uploads.py` have no byte-quota check).
- **Best Take Selection** (requires multi-take sharpness + audio SNR + Whisper speech completeness).
- **Transcript-Based Editing** (cut/delete `main` video ranges directly from Whisper transcript).
- **Per-Scene Smart Auto Reframing** (currently applies a single global `pos_x`/`pos_y` across all clips).
- **Local Crash-Recovery Drafts** (no `localStorage`/`IndexedDB` or `beforeunload` flush in `timeline-workspace.tsx`).
- **Desktop Native Capabilities**: Native file picker, drag-and-drop OS file paths (zero HTTP chunking for local editing!), local project folder storage, and auto-updater.

---

## 6. Crash and Performance Issues

| Issue | File Path & Symbol | Evidence | Recommended Solution |
|-------|--------------------|----------|----------------------|
| **FFmpeg `stderr` 64KB Pipe Deadlock & Hang** | `backend/app/services/render_engine_service.py:585-611` (`render_timeline_sync`) | Reads `proc.stdout` before `proc.communicate(timeout=240)` without `-v error`; if `stderr` fills 64KB, FFmpeg deadlocks forever. | Add `-v error` (or log `stderr` to file) and enforce wall-clock deadline inside the `stdout` loop. |
| **FFmpeg `xfade` OOM on Large Timelines** | `render_engine_service.py:391-444` | Passes all `N` clips as simultaneous `-i` inputs into one `filter_complex`. | Tree-merge `xfade` in batches of 4–6 clips or xfade only boundary overlaps + `concat` `-c copy`. |
| **Celery Missing `acks_late` & Timeouts** | `backend/app/workers/celery_app.py:12-19`, `video_tasks.py` | No `task_acks_late`, `task_reject_on_worker_lost`, or `soft_time_limit`/`time_limit`; `_with_session` (`35-42`) creates a new `AsyncEngine` per progress tick. | Enable `acks_late=True`, `worker_prefetch_multiplier=1`, `soft_time_limit`/`time_limit`, and reuse sync SQLAlchemy `Session` or pooled loop. |
| **Orphaned Temp Files** | `video_tasks.py:253-254`, `render_engine_service.py:212-228` | `stt_{job_id}.wav` is never deleted; `.srt`/`.vtt` written before FFmpeg runs; `TemporaryDirectory` leaks on `SIGKILL`. | Clean up `stt_*.wav` in `finally`, write sidecars after FFmpeg succeeds, and sweep stale `gencut_*` dirs on startup. |
| **Timeline Drag Re-attaches Listeners Every Pixel** | `frontend/src/features/editing/components/multi-track-timeline.tsx:109-178` | `clips` is in drag `useEffect` deps; `handleMove` mutates `clips` on every `pointermove`. | Store `clips` in a `useRef` during drag; add `pointercancel` and `window.blur` cleanup. |
| **50ms Full-Timeline & Video Seek Thrash** | `program-monitor.tsx:103-123`, `multi-track-timeline.tsx:51-70` | 20Hz `playheadSec` re-renders all tracks, 40-div waveforms, and calls `vid.play()` + `currentTime` checks on every tick. | Isolate `PlayheadOverlay` with `React.memo`; virtualize horizontal clips/ticks; render waveforms via `<canvas>`; guard `vid.currentTime` with `readyState >= 2 && !vid.seeking`. |
| **StrictMode Undo Duplication & Lost In-Flight Edits** | `timeline-workspace.tsx:287-333`, `675-697` | `setUndoStack` called inside `setDoc` updater; `dirtyRef.current = false` clears edits made mid-save; `handleRestoreRevision` lacks `catch`. | Use `useReducer` for atomic `{doc, undo, redo}`, track monotonic `editSeqRef`, add `localStorage`/IndexedDB draft recovery, and add `catch` block. |

---

## 7. Reusable Code and Components

- **Frontend NLE Core**: `TimelineWorkspace`, `MultiTrackTimeline`, `ProgramMonitor`, `RightInspectorPanel`, `LeftAssetBin`, `BrollLibraryPanel`, `timeline-utils.ts`, and `MultipartUploadController` (`multipart-uploader.ts`) are modular React/TS components with clean service interfaces (`src/services/*.ts`).
- **Backend Services & Models**: `RenderEngineService`, `VideoAnalysisEngine`, `TranscriptionService`, `SileroVADSilenceService`, `AiEditingBrainService`, `BrollService`, `CreditEngine`, `StorageService`, and all 23 SQLAlchemy models + 4 Alembic migrations are cleanly decoupled behind FastAPI v1 endpoints.

---

## 8. Desktop Transformation Strategy (Tauri v2 Technical Recommendation)

### Why Tauri v2 (Recommended over Electron)
- **Lightweight Footprint**: Uses Windows WebView2 (~15–20 MB installer vs ~150+ MB Electron) and Rust backend for safe OS/filesystem IPC without shipping a second Chromium instance.
- **Handling Next.js Dynamic Routes**: Because `frontend/next.config.ts` uses App Router dynamic routes (`/app/editor/[projectId]`) and `cacheComponents: true` (no `output: "export"`):
  - **Recommended Path**: Convert `/app/editor/[projectId]` -> `/app/editor?projectId=...` (static SPA shell with `output: "export"`) so Tauri bundles `out/` directly with zero Node.js runtime required on user machines.
- **Hybrid Local + Cloud Processing**:
  - **Local Desktop Mode (Fast, Zero-Upload Latency)**: Bundle `ffmpeg.exe` & `ffprobe.exe` as Tauri external binaries (`sidecar`), and run a local FastAPI/Python worker (or Rust-spawned FFmpeg + local Ollama `http://127.0.0.1:11434`) reading user files directly from disk via Tauri `dialog::open` — **eliminating 2 GB uploads for local edits**.
  - **Cloud Sync Mode**: Keep FastAPI + PostgreSQL + Cloudflare R2 + Razorpay for authentication, credit/subscription sync, cross-device project metadata backup, and optional cloud GPU rendering when local hardware lacks GPU/Ollama.
- **Local Project Storage & Crash Recovery**: Store `.gencut` / SQLite + JSON timeline autosaves under `%APPDATA%\GEN Z Neural-X\GEN CUT AI\projects\{id}\` every 1–2s for instant recovery.
- **Auto-Updates & Cross-Platform**: Use `tauri-plugin-updater` with signed JSON manifest on GitHub Releases / R2; Rust + WebView (WKWebView on macOS, WebKitGTK on Linux) keeps the codebase cross-platform while prioritizing Windows NSIS/MSI first.

---

## 9. Proposed Professional UI/UX Architecture

- **Beginner-Friendly AI-First Flow**:
  1. **Welcome / Home Hub**: Recent local & cloud projects, `"New AI Edit"` (7-step wizard), `"Quick Timeline"` (blank NLE), and hardware/Ollama status badge.
  2. **AI Autopilot Panel**: One-click presets (*Clean Silence*, *Auto-Captions*, *Smart Reframe 9:16*, *Insert AI B-Roll*) with before/after preview before applying to timeline.
  3. **3-Pane Pro NLE Workspace**: Left Media/B-Roll/Effects bin (with real thumbnail/proxy scrubbing), Center Program Monitor (dual-video preloaded cutaways, safe-zone guides for `9:16` / `4:5`), Bottom Multi-Track Virtualized Timeline (`V1`, `V2 B-Roll`, `T1 Text`, `C1 Captions`, `A1`, `A2 Music`), Right Context Inspector + AI Copilot.
  4. **Dedicated Render Queue Drawer/View**: Real-time FFmpeg progress, ETA, hardware/preset selector, and instant `"Open in Explorer"` button on desktop.

---

## 10. Prioritized Development Roadmap

1. **Phase 02 — Stability, Crash & Security Hardening (P0)**
   - Fix FFmpeg `stderr` pipe deadlock & add wall-clock timeout (`render_engine_service.py`).
   - Add Celery `acks_late`, `soft_time_limit`/`time_limit`, and temp-file cleanup (`celery_app.py`, `video_tasks.py`).
   - Fix `stream_uploaded_media` JWT `type`/`is_active` validation (`uploads.py`), enforce non-default `JWT_SECRET_KEY` (`config.py`), and unify `/pricing` with `/app/billing`.
   - Fix `MultiTrackTimeline` drag listener thrash, `TimelineWorkspace` `useReducer` undo + `localStorage` crash recovery, and `handleRestoreRevision` error handling.
2. **Phase 03 — AI & Render WYSIWYG Fidelity (P1)**
   - Wire AI-planned B-Roll `objectKey`, fix `ShortsGeneratorService` sorting, pass `beat_timestamps` on `/ai/edit/apply`, add `4:5` to Export Modal, composite `V2 B-Roll` overlay in FFmpeg, and wire or remove stubbed Inspector controls (`effects`, `warmth`, `rotation`, `T1 Text`).
   - Implement Razorpay cancel/renewal/amount checks + R2-compatible Celery/stream paths.
3. **Phase 04 — Pro Editing Features (P2)**
   - Ripple delete, `<canvas>` proportional waveforms, horizontal timeline virtualization, Transcript-Based Editing, Best Take Selection, and per-scene Smart Auto Reframing.
4. **Phase 05 — Tauri Desktop Packaging (P1/P2)**
   - Convert dynamic editor route to query-param SPA (`output: "export"`), initialize `src-tauri/` (Tauri v2), bundle FFmpeg/FFprobe sidecars, add native file open/save & local autosave, and configure `tauri-plugin-updater`.
