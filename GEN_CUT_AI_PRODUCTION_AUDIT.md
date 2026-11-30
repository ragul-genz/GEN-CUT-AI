# GEN CUT AI — Live Vercel Production Audit

- **Company**: GEN Z NEURAL-X
- **Product**: GEN CUT AI
- **Audited Production URL**: `https://gen-cut-ai.vercel.app`
- **About URL**: `https://gen-cut-ai.vercel.app/about`
- **Audit Method**: Live HTTP/TLS header checks, inspection of deployed Next.js client bundles (`/_next/static/immutable/chunks/*.js`), and headless Chrome (`playwright-core`) audit against `https://gen-cut-ai.vercel.app` with all `localhost`/`127.0.0.1` calls aborted so local services never masquerade as production.
- **Safety Compliance**: No source code edited (outside creating this report), no deployments triggered, no Vercel settings modified, no secret values or API keys exposed, and no AI feature claimed without actual production execution.

---

## Executive Feature Status Matrix

Status Legend: `PASSED` | `FAILED` | `PARTIALLY WORKING` | `NOT DEPLOYED` | `NOT TESTED`

| Domain | Feature / Check | Status | Live Production Evidence |
|---|---|---|---|
| **1. Vercel Frontend** | Website accessibility (`/` & `/about`) | `PASSED` | `HTTP 200 OK` on `Server: Vercel` (`X-Nextjs-Prerender: 1`, `X-Vercel-Cache: HIT`). |
| **1. Vercel Frontend** | All 11 public marketing & legal routes | `PASSED` | `/`, `/about`, `/features`, `/how-it-works`, `/pricing`, `/faq`, `/contact`, `/brand`, `/privacy`, `/terms`, `/refund-policy` all returned `200 OK` with full rendered text (`1,065`–`5,743` chars). |
| **1. Vercel Frontend** | Login, Register & Auth pages | `PARTIALLY WORKING` | All 6 auth pages (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/two-factor`) load `200 OK`. However, submitting `/login` attempts `POST http://localhost:8000/api/v1/auth/login` (`ERR_CONNECTION_REFUSED`), then silently logs into a demo session (`Welcome back, Alex`) because `NEXT_PUBLIC_ENABLE_MOCK_AUTH` defaults to enabled (`!== "false"`). |
| **1. Vercel Frontend** | Dashboard, Workspace & Editor pages | `PARTIALLY WORKING` | Workspace/editor UI routes (`/app`, `/app/projects`, `/app/projects/new`, `/app/editor`, `/app/editor/demo`, `/app/assets`, `/app/templates`, `/app/notifications`, `/app/settings`, `/app/billing`, `/app/brand-kit`, `/app/team`, `/app/usage`, `/app/support`) render UI (`200 OK`; `/app/exports` timed out on initial batch wait but succeeded `200 OK` on targeted load), yet `/app/*` bypasses login via mock auth and shows `"API Standby"` while failing background calls to `http://localhost:8000`. `/admin/*` properly redirects to `/login?redirect=...`. |
| **1. Vercel Frontend** | Broken internal links & navigation | `PASSED` | `0` broken links found across all `21` unique internal `<a href>` paths discovered on public pages. |
| **1. Vercel Frontend** | Browser console & network errors | `FAILED` | Uncaught runtime JS errors (`pageErrors`) = `0`, **but** browser console logs `Failed to load resource: net::ERR_CONNECTION_REFUSED` on `/login`, `/app`, `/app/projects/new`, `/app/exports`, `/app/templates`, `/app/team`, and `/app/support` because production calls `http://localhost:8000`. |
| **1. Vercel Frontend** | Mobile responsiveness (`390x844`) | `PASSED` | Tested `/`, `/about`, `/features`, `/pricing`, `/contact`, `/login`, `/register`: all `7` routes fit `390px` viewport cleanly (`scrollWidth === 390`, `overflowX: false`). |
| **1. Vercel Frontend** | Production build status | `PASSED` | Live Vercel Next.js 16 production build is deployed and serving prerendered pages & immutable hashed assets cleanly. |
| **2. Production Backend** | Configured production API URL | `FAILED` | Live deployed chunk `06fp3_ffwtjb6.js` explicitly contains `http://localhost:3000`, `http://localhost:8000/api/v1`, and `ws://localhost:8000/ws`. No external production backend URL is configured. |
| **2. Production Backend** | API connectivity | `FAILED` | Live site attempts `GET http://localhost:8000/api/v1/health`, `GET http://localhost:8000/api/v1/uploads/storage-status`, and `POST http://localhost:8000/api/v1/auth/login` — unreachable from external browsers (`ERR_CONNECTION_REFUSED`). |
| **2. Production Backend** | CORS verification | `NOT TESTED` | Cannot test live CORS headers against a deployed production backend because no production backend exists. Moreover, codebase default `CORS_ORIGINS` (`backend/app/core/config.py`) currently only lists `localhost:3000`, `127.0.0.1:3000`, and `localhost:3100` (missing `https://gen-cut-ai.vercel.app`). |
| **2. Production Backend** | Auth, Projects, Uploads, Video Analysis, Transcription, AI Editing & Render APIs | `NOT DEPLOYED` | The FastAPI (`backend/`) application is not deployed to any reachable cloud host. |
| **3. AI Engine** | Production Ollama access | `NOT DEPLOYED` | No cloud Ollama service or backend connected; Vercel serverless frontend cannot reach a local developer machine's `localhost:11434`. |
| **3. AI Engine** | Production Qwen text inference (`qwen2.5:7b`) | `NOT DEPLOYED` | No production inference test possible without a deployed backend + Ollama host. |
| **3. AI Engine** | Production Qwen vision inference (`qwen3-vl:4b`) | `NOT DEPLOYED` | No production vision inference possible; backend not deployed. |
| **3. AI Engine** | Production Faster-Whisper availability | `NOT DEPLOYED` | Local CPU/GPU worker with `faster-whisper` & `onnxruntime` (Silero VAD) is not deployed to production. |
| **3. AI Engine** | Production Tamil & English transcription | `NOT DEPLOYED` | Not available on Vercel deployment (no backend/worker). |
| **4. Video Processing** | Production video upload & storage | `NOT DEPLOYED` | `/api/v1/uploads/storage-status` targets `http://localhost:8000`; cloud S3/R2 storage and upload backend are not deployed. |
| **4. Video Processing** | Production FFmpeg availability | `NOT DEPLOYED` | Vercel Next.js deployment does not deploy or invoke the Python/FFmpeg backend. |
| **4. Video Processing** | Production Celery worker & Redis queue | `NOT DEPLOYED` | No managed Redis or Celery worker deployed for production. |
| **4. Video Processing** | Production rendering & MP4 download | `NOT DEPLOYED` | End-to-end cloud render & MP4 download are unavailable in production. |

---

## 1. Detailed Vercel Frontend Findings

- **Live Deployed Bundle Evidence (`audit_prod_deep.mjs`)**:
  - Inspected `22` live JavaScript chunks loaded from `/`, `/login`, `/app`, and `/app/editor/demo`.
  - Chunk `06fp3_ffwtjb6.js` has compiled-in runtime fallbacks from `frontend/src/lib/env.ts`:
    - `appUrl`: `http://localhost:3000`
    - `apiUrl`: `http://localhost:8000/api/v1`
    - `wsUrl`: `ws://localhost:8000/ws`
- **Authentication Bypass Behavior in Production**:
  - Submitting valid-format credentials on `https://gen-cut-ai.vercel.app/login` triggered `POST http://localhost:8000/api/v1/auth/login`.
  - Because no production backend exists and `NEXT_PUBLIC_ENABLE_MOCK_AUTH` was not explicitly set to `"false"` on Vercel, `frontend/src/app/(auth)/login/page.tsx` caught the network error and routed directly into `https://gen-cut-ai.vercel.app/app` as a demo user (`Alex`, `STUDIO PLAN ACTIVE`).
  - Navigating directly to `/app` and `/app/editor/demo` without signing in also succeeded without redirect because `frontend/src/proxy.ts` skips cookie verification on `/app/:path*` whenever `NEXT_PUBLIC_ENABLE_MOCK_AUTH !== "false"`.
  - By contrast, `/admin`, `/admin/analytics`, `/admin/jobs`, and `/admin/users` redirected properly to `/login?redirect=%2Fadmin...`. *(Note: unless `JWT_SECRET_KEY`/`AUTH_SECRET` is overridden in Vercel env vars, `frontend/src/lib/auth/server-auth.ts` falls back to `"replace-with-32-byte-random-secret"`.)*

---

## 2. Environment Configuration Checklist (Variable Names Only)

### Required Vercel (Frontend) Environment Variable Names
1. `NEXT_PUBLIC_API_URL` — Public HTTPS base URL of deployed FastAPI backend ending in `/api/v1` (currently unset -> `http://localhost:8000/api/v1`).
2. `NEXT_PUBLIC_WS_URL` — Public WSS URL if/when WebSocket endpoint is added (currently unset -> `ws://localhost:8000/ws`).
3. `NEXT_PUBLIC_APP_URL` — `https://gen-cut-ai.vercel.app` (currently unset -> `http://localhost:3000`).
4. `NEXT_PUBLIC_ENABLE_MOCK_AUTH` — Must be set to `"false"` in Vercel Production (currently unset -> evaluates to `true`).
5. `JWT_SECRET_KEY` or `AUTH_SECRET` — Server-side signing secret matching FastAPI backend (currently falls back to placeholder string in `server-auth.ts`).
6. `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_COMPANY_NAME`, `NEXT_PUBLIC_APP_TAGLINE` — App branding constants.
7. `NEXT_PUBLIC_ENABLE_ADMIN_PANEL` — Toggle admin routes/links (`"true"` / `"false"`).
8. `NEXT_PUBLIC_GOOGLE_CLIENT_ID` — Required if Google OAuth is enabled.

### Required Cloud Backend (FastAPI + Celery Worker) Environment Variable Names
1. **Runtime & Security**: `ENVIRONMENT`, `DEBUG`, `CORS_ORIGINS` (must include `https://gen-cut-ai.vercel.app`), `JWT_SECRET_KEY`, `JWT_ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS`.
2. **Database & Queue**: `DATABASE_URL` (Managed PostgreSQL), `REDIS_URL`, `CELERY_BROKER_URL`, `CELERY_RESULT_BACKEND`.
3. **Persistent Media Storage**: `STORAGE_DRIVER` (switch from local `./media_tmp` to persistent shared volume or S3/R2), plus S3/R2 endpoint/bucket/key variable names when object storage driver is implemented.
4. **AI Services**: `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `OLLAMA_VISION_MODEL`, `OLLAMA_TIMEOUT_SECONDS`, `STT_PROVIDER`, `WHISPER_MODEL_SIZE`, `OPENAI_API_KEY` (optional fallback).
5. **OAuth / Email (if enabled)**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, plus SMTP settings (not yet wired).

---

## 3. Production vs Local Comparison

| Capability | Local Docker + Host Stack | Live Vercel Production (`gen-cut-ai.vercel.app`) | Root Cause of Gap |
|---|---|---|---|
| Marketing Pages & Brand UI | Working (`127.0.0.1:3000`) | `PASSED` (`200 OK`) | Next.js SSG/SSR hosted cleanly on Vercel. |
| Mobile Layout & Public Links | Working | `PASSED` | Tailwind responsive layout works in production. |
| User Registration / Login / TOTP 2FA | Working (Postgres + JWT + TOTP) | `PARTIALLY WORKING` (demo fallback only) | No backend deployed; `NEXT_PUBLIC_API_URL` points to `localhost:8000`; mock auth enabled. |
| Project Persistence & Real Uploads | Working (`POST /uploads/media`) | `FAILED` / `NOT DEPLOYED` | Backend missing; `storage-status` fails (`ERR_CONNECTION_REFUSED`). |
| Step 9B Video Analysis (PySceneDetect / OpenCV / FFprobe) | Working (Celery worker) | `NOT DEPLOYED` | Python/OpenCV/FFmpeg worker only exists locally. |
| Step 9C Speech Recognition (Faster-Whisper EN/TA + Silero VAD) | Working (local CPU) | `NOT DEPLOYED` | `faster-whisper` & `onnxruntime` not hosted on any cloud worker. |
| Step 9D AI Editing Brain (Ollama `qwen2.5:7b` + `qwen3-vl:4b`) | Working (host Ollama) | `NOT DEPLOYED` | Ollama models reside on local machine (`D:\OllamaModels`), inaccessible to Vercel. |
| Step 9E FFmpeg Multi-Track MP4 Export | Working (Celery + FFmpeg `7.1.5`) | `NOT DEPLOYED` | No cloud compute worker, Redis, or persistent export storage deployed. |
| Admin Server-Side Gate (`/admin/*`) | Working (JWT + RBAC) | `PARTIALLY WORKING` (redirects to `/login`) | Edge proxy blocks unauthenticated access, but no live backend `/api/v1/admin/*` verification. |

---

## 4. Prioritized List of Required Fixes

### P0 — Critical Architectural & Production Blockers
1. **Deploy the Python Backend Stack Outside Vercel**: Host `backend/` (FastAPI + Celery worker + FFmpeg + Faster-Whisper + Silero VAD) on a dedicated container/GPU infrastructure provider (e.g., Railway, Render, Fly.io, AWS ECS/EC2, or RunPod), connected to managed **PostgreSQL** and **Redis**, because Vercel only hosts the Next.js frontend and cannot run long-lived FFmpeg/Celery/Ollama workloads.
2. **Deploy Production AI Inference (Ollama / OpenAI-Compatible Endpoint)**: Host Ollama with `qwen2.5:7b` and `qwen3-vl:4b` on a GPU-backed server reachable by the deployed FastAPI/Celery worker via private network or authenticated HTTPS (`OLLAMA_BASE_URL`), or wire an explicit cloud LLM/vision fallback.
3. **Configure Production Vercel Environment Variables**: Set `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_WS_URL` (HTTPS/WSS), `JWT_SECRET_KEY`/`AUTH_SECRET`, and redeploy so the client bundle stops calling `http://localhost:8000` (which fails for external users and violates browser HTTPS Mixed Content rules).
4. **Disable Mock Auth Fallback in Production**: Explicitly set `NEXT_PUBLIC_ENABLE_MOCK_AUTH="false"` in Vercel environment variables so failed logins do not silently create fake `"Alex"` demo sessions and `/app/*` enforces valid JWT cookies.

### P1 — High-Priority Security, Storage & Networking Fixes
5. **Update Backend `CORS_ORIGINS` & Cookie Security**: Add `https://gen-cut-ai.vercel.app` (and any custom domain) to FastAPI `CORS_ORIGINS`. Verify cross-site cookie flags (`SameSite=None; Secure` if frontend and backend sit on different domains, or proxy `/api/*` through a shared domain/Next.js rewrites).
6. **Replace Ephemeral Local File Storage (`./media_tmp`)**: Implement true S3/Cloudflare R2 driver support in `backend/app/services/storage_service.py` so uploaded videos, thumbnails, extracted audio, and rendered MP4s survive container restarts and work across separate API & Celery containers.
7. **Create Alembic Database Migrations (`backend/alembic/`)**: Generate proper `alembic` `env.py` and initial migration scripts instead of relying on development-only `Base.metadata.create_all`, which does not run when `ENVIRONMENT=production`.
8. **Synchronize Production Secrets**: Generate strong 32+ byte random values for `JWT_SECRET_KEY` and `AUTH_SECRET` identically across FastAPI and Vercel (never use `"replace-with-32-byte-random-secret"`).

### P2 — Reliability & Feature Completion
9. **Wire Real SMTP Delivery & Google OAuth**: Configure SMTP for email verification/password reset tokens and Google OAuth credentials if social login is offered in production.
10. **Align Legacy / Scaffolded Frontend Contracts**: Either implement or remove stub/unbacked routes identified in `frontend/src/services/endpoints.ts` (`/billing/summary`, `/billing/checkout`, `/admin/metrics`), `ws-client.ts` (`/ws/jobs/{id}`), `POST /api/v1/jobs` (`501`), and legacy `POST /api/v1/projects/{id}/timeline/export`.
