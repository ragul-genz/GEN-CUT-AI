# GEN CUT AI — Step 15 Production Deployment Plan

- **Company**: GEN Z NEURAL-X
- **Product**: GEN CUT AI
- **Live Frontend**: `https://gen-cut-ai.vercel.app` (already deployed on Vercel Edge)
- **Plan Status**: Preparation Only — **no existing application files modified, no deployments triggered, no Vercel variables changed, and local Docker environment preserved untouched.**

---

## 1. Existing Infrastructure Audit Summary

Direct inspection of the codebase establishes these exact production constraints:

1. **Docker & Runtime (`docker-compose.yml`, `backend/Dockerfile`)**:
   - Base image `python:3.12-slim` installs `ffmpeg`, `curl`, `libglib2.0-0`, and 19 Python dependencies (`fastapi`, `uvicorn`, `sqlalchemy[asyncio]`, `asyncpg`, `alembic`, `redis`, `celery`, `opencv-python-headless`, `scenedetect`, `faster-whisper`, `onnxruntime`, `httpx`, `python-jose`, `passlib[bcrypt]`).
   - API runs via `uvicorn app.main:app --host 0.0.0.0 --port 8000`; Celery worker runs `celery -A app.workers.celery_app worker --loglevel=info --concurrency=2`.
   - **Local quirk**: `docker-compose.yml` passes `env_file: ./backend/.env.example` rather than `./backend/.env`.
2. **Database (`backend/app/main.py`, `backend/app/db/session.py`, `backend/alembic.ini`)**:
   - Uses SQLAlchemy Async (`asyncpg`) with `pool_pre_ping=True`.
   - `main.py` only executes `Base.metadata.create_all` when `ENVIRONMENT == "development"`. Because `backend/alembic/` (`env.py` & `versions/`) is not yet initialized, production startup will require Alembic migrations first.
3. **Storage (`backend/app/services/storage_service.py`)**:
   - Enforces a `2 GB` (`MAX_UPLOAD_BYTES`) per-file upload limit, extension allowlists, MIME check, and path-traversal guards.
   - **Critical architectural constraint**: Currently, **only `STORAGE_DRIVER=local` returns connected=True**. Both FastAPI (which saves/streams uploads) and Celery (which probes, extracts audio, samples frames, and writes exported MP4/SRT/VTT files) assume shared filesystem access to `STORAGE_LOCAL_DIR`!
4. **AI & Media Workloads (`config.py`, `ai_editing_brain_service.py`, `transcription_service.py`)**:
   - **Ollama**: Configured for `qwen2.5:7b` (`~4.7 GB`) + `qwen3-vl:4b` (`~3.3 GB`) via HTTP (`OLLAMA_TIMEOUT_SECONDS=120`). Running both comfortably without model thrashing requires **12–16 GB+ GPU VRAM** (e.g., `NVIDIA L4 24GB`, `RTX A4000 16GB`, or `RTX 3090/4090 24GB`).
   - **Faster-Whisper & Silero VAD**: Uses CPU `int8` (`base` currently; `small` recommended for better Tamil accuracy) + `onnxruntime`.
   - **FFmpeg Rendering**: CPU/IO-intensive (`libx264`, `aac`, `xfade`, ASS subtitle burn-in). Requires isolated temporary directories and fast NVMe scratch disk.
5. **CORS & Auth (`config.py`, `main.py`, `security.py`, `auth.py`)**:
   - `CORS_ORIGINS` currently permits only `localhost:3000`, `127.0.0.1:3000`, `localhost:3100` — **`https://gen-cut-ai.vercel.app` is missing**.
   - `_attach_session_cookies` uses `samesite="lax"` and `secure=(ENVIRONMENT == "production")`. Note that cross-domain cookies (`vercel.app` -> external API domain) require either a shared parent domain / Next.js proxy rewrite OR `SameSite=None; Secure` (plus existing `Authorization: Bearer` headers work cross-origin).

---

## 2. Recommended Hosting Architecture

Because Vercel serverless functions have strict execution timeouts, read-only/ephemeral disks, small bundle limits, and no GPU/FFmpeg/Celery worker runtime, **keep the frontend on Vercel** and deploy the backend/AI/media tier on dedicated infrastructure:

```text
[Browser User]
     │ HTTPS
     ▼
[Vercel Frontend: https://gen-cut-ai.vercel.app]
     │ HTTPS REST (api.gencut-domain.com/api/v1 & /api/*)
     ▼
[Reverse Proxy / Caddy or Nginx + TLS + Rate Limiting]
     │
     ├──► [App / Worker Host (or Private Network)]
     │       ├── FastAPI + Uvicorn (2-4 workers)
     │       ├── Celery Worker (FFmpeg 7.x, OpenCV, PySceneDetect, Faster-Whisper, Silero VAD)
     │       └── Shared NVMe Persistent Disk (/data/gencut_media -> Future S3/R2 migration)
     │
     ├──► [GPU Node (Private VPC / Internal HTTPS + Auth)]
     │       └── Ollama (qwen2.5:7b + qwen3-vl:4b, 16-24 GB VRAM)
     │
     ├──► [Managed PostgreSQL 16 (TLS, automated backups)]
     └──► [Managed Redis 7 (TLS, broker + Celery result backend)]
```

### Component-by-Component Hosting Selection

| Component | Recommended Option (Balanced Cost & Zero Code Rewrite) | Alternative for Scale |
|---|---|---|
| **A. FastAPI Backend + B. Celery Worker + F. FFmpeg + G. Faster-Whisper** | **Single Co-located High-CPU/NVMe Linux VPS** (e.g., Hetzner AX41/CCX33 or DigitalOcean/AWS EC2 `c6i.2xlarge`) running Docker Compose (`backend` + `celery-worker`) sharing `/data/gencut_media` NVMe volume. | Separate ECS/Kubernetes pods once `storage_service.py` is upgraded to S3/Cloudflare R2 + presigned uploads. |
| **E. Ollama (`qwen2.5:7b` + `qwen3-vl:4b`)** | **Dedicated GPU Cloud Instance** (RunPod Secure Cloud `RTX A4000 16GB` / `RTX 4000 Ada 20GB` / `L4 24GB`) OR an **All-in-One GPU VPS/Bare Metal** hosting API + Celery + Ollama together over localhost/private Docker network (lowest latency, zero inter-host frame transfer overhead!). | Modal / AWS `g5.xlarge` (`A10G 24GB`) or vLLM / OpenAI-compatible API endpoint. |
| **C. Redis** | Managed Redis (**Upstash**, **Railway Redis**, or **Render Key Value**) — or pinned on VPS with AOF persistence + localhost-only firewall. | AWS ElastiCache. |
| **D. PostgreSQL** | Managed PostgreSQL 16 (**Neon**, **Supabase**, **RDS**, or **Railway Postgres**) with daily automated snapshots. | Self-hosted Postgres with `pg_dump` backups to S3/R2. |
| **H. Persistent Video Storage** | **Short-Term (Matches Existing Code)**: 200–500 GB NVMe block volume mounted identically on API + Celery (`/data/gencut_media`). **Production Scale**: **Cloudflare R2** (zero egress fees!) after implementing S3/R2 in `storage_service.py`. | AWS S3 + CloudFront. |

### Hosting Provider Comparison & Estimated Monthly Costs

| Option | Stack Layout | GPU / CPU Spec | Est. Monthly Cost (USD) | Pros & Cons |
|---|---|---|---|---|
| **Option 1 — Hybrid Recommended (All-in-One GPU VM + Managed DB)** | Vercel (Frontend) + **RunPod / Vast / Cloud GPU VM** (`L4 24GB` or `A4000 16GB`: FastAPI + Celery + FFmpeg + Whisper + Ollama + `/data` NVMe) + **Neon/Supabase Postgres** + **Upstash Redis** | 8 vCPU, 32 GB RAM, `16–24 GB` VRAM, 200 GB NVMe | **$145 – $280 / mo** *(RunPod A4000 ~$125–$160 + Storage ~$20 + Managed PG/Redis ~$0–$35)* | Zero shared-storage refactor needed; sub-millisecond Ollama vision latency; supports 2 GB uploads smoothly. Requires VM ops/Caddy setup. |
| **Option 2 — Split CPU App VPS + Dedicated GPU Inference** | Vercel + **Hetzner Dedicated/Cloud (`8–16 vCPU NVMe`)** for FastAPI/Celery/FFmpeg/Whisper + **RunPod Serverless/Pod (`L4 24GB`)** for Ollama + Managed PG/Redis | CPU: 8 vCPU / 32 GB (`~$35`) + GPU Pod (`~$130–$180`) + DB/Redis (`~$25`) + R2 (`~$5`) | **$195 – $250 / mo** | Clean separation: FFmpeg CPU bursts never starve Ollama; easy to autoscale workers once R2 driver is added. |
| **Option 3 — PaaS Containers (Railway / Render) + External GPU** | Vercel + **Railway/Render** (FastAPI, Celery, Postgres, Redis, shared volume) + **RunPod GPU** (Ollama) | PaaS services (`$40–$80`) + External GPU (`$130`) | **$170 – $220 / mo** | Easiest CI/CD (`git push` deploy); watch PaaS request size limits (some PaaS proxies cap HTTP uploads below 100–500 MB — R2 presigned uploads needed for 2 GB). |
| **Option 4 — AWS Production (`ECS/EC2` + `g5.xlarge` + `RDS` + `ElastiCache` + `S3`)** | Full AWS VPC with ALB, `g5.xlarge` (`A10G 24GB`), RDS Postgres, ElastiCache Redis, S3 | `4 vCPU / 16 GB / 24 GB A10G` (`~$730` on-demand, `~$450` 1-yr RI) + RDS/Redis/S3 (`~$80`) | **$530 – $820 / mo** | Enterprise SLA, IAM, private VPC security; significantly higher baseline cost. |

> **Recommendation**: Start with **Option 1 or Option 2 (~$150–$250/mo)** behind **Cloudflare DNS + Caddy TLS**, with a `100–250 GB` persistent NVMe volume for `/data/gencut_media`, then migrate `storage_service.py` to **Cloudflare R2** (`$0.015/GB/mo`, zero egress) before horizontally scaling multiple Celery render nodes.

---

## 3. Production Configuration Preparation

A clean, zero-secret environment template has been saved at:
- **`.env.production.example`**

### Key Differences vs Development
- `ENVIRONMENT=production`, `DEBUG=false` (disables SQL echo & dev-only `create_all`).
- `CORS_ORIGINS=https://gen-cut-ai.vercel.app`
- `STORAGE_LOCAL_DIR=/data/gencut_media` (persistent NVMe volume) or `STORAGE_DRIVER=r2`/`s3` after S3 driver integration.
- `OLLAMA_BASE_URL` points to private/authenticated GPU endpoint (`OLLAMA_MODEL=qwen2.5:7b`, `OLLAMA_VISION_MODEL=qwen3-vl:4b`).
- `AI_ANALYSIS_ENABLED=true`, `AI_PROVIDER_NAME=Ollama (Qwen2.5 + Qwen3-VL)`.
- `WHISPER_MODEL_SIZE=small` (recommended upgrade from `base` for stronger Tamil & Tanglish accuracy once CPU/RAM allows).

---

## 4. Vercel Integration Plan *(Do Not Apply Yet)*

When the backend is live and verified healthy over HTTPS, set the following inside **Vercel Project Settings -> Environment Variables (Production scope)**:

| Variable Name | Planned Value Format | Notes |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `https://api.<your-domain>/api/v1` | Replaces `http://localhost:8000/api/v1` fallback in `env.ts`. |
| `NEXT_PUBLIC_APP_URL` | `https://gen-cut-ai.vercel.app` | Replaces `http://localhost:3000` fallback. |
| `NEXT_PUBLIC_WS_URL` | `wss://api.<your-domain>/ws` | Uses secure WSS once WebSocket endpoint is implemented; polling works without it. |
| `NEXT_PUBLIC_ENABLE_MOCK_AUTH` | `false` | Disables silent demo-user login fallback on backend failure. |
| `JWT_SECRET_KEY` / `AUTH_SECRET` | `<same 64-hex secret as FastAPI>` | Used by `frontend/src/lib/auth/server-auth.ts` for `/admin` & `/app` Edge proxy verification. |

### When Mock Authentication Can Safely Be Disabled
Set `NEXT_PUBLIC_ENABLE_MOCK_AUTH=false` **ONLY AFTER ALL 5 preconditions hold**:
1. Production FastAPI backend is reachable over HTTPS from `https://gen-cut-ai.vercel.app`.
2. FastAPI `CORS_ORIGINS` includes `https://gen-cut-ai.vercel.app` with `allow_credentials=true` passing live preflight (`OPTIONS`).
3. Managed PostgreSQL tables are migrated (users + projects tables live) and `POST /api/v1/auth/register` + `/login` return valid HS256 JWTs.
4. `JWT_SECRET_KEY` in Vercel matches `JWT_SECRET_KEY` in FastAPI identically (so `proxy.ts` accepts backend session cookies/tokens).
5. Admin user account(s) have been seeded in PostgreSQL if `/admin/*` access is needed.

---

## 5. Production Security Architecture

1. **HTTPS Everywhere**: Terminate TLS 1.3 via **Caddy** (automatic Let's Encrypt) or **Cloudflare Proxy + Origin Certificate** on `api.<your-domain>`; reject plain HTTP; keep `OLLAMA_BASE_URL` bound strictly to private VPC / Docker network (never expose port `11434` publicly without auth!).
2. **CORS Lockdown**: Set `CORS_ORIGINS=https://gen-cut-ai.vercel.app` (no wildcard `*` when `allow_credentials=true`).
3. **JWT Secrets & Token Hygiene**: Generate unique `32+` byte secret (`openssl rand -hex 32`), identical between Vercel Edge and FastAPI, never stored in git.
4. **Secure Cookies & Proxy Alignment**: With `ENVIRONMENT=production`, FastAPI automatically enables `Secure=True` cookies. If frontend (`vercel.app`) and API (`api.domain.com`) do not share a root domain, either proxy `/api/*` through a shared domain/Next.js rewrite or configure `SameSite=None; Secure`.
5. **Rate Limiting**: Add edge WAF/rate limiting (Cloudflare or Caddy/Nginx `limit_req`) plus FastAPI Redis rate limiter (`slowapi` / Redis counter) especially on `/api/v1/auth/*` (10 req/min/IP), `/api/v1/uploads/media`, `/api/ai/edit/*`, and `/api/render/start`.
6. **Upload & Size Validation**: Configure reverse proxy **`client_max_body_size 2048M`** (Nginx) / Caddy `request_body { max_size 2GB }` + proxy read/send timeouts (`300s+`) to match FastAPI's `2 GB` limit cleanly. Keep extension allowlists, MIME checks, FFprobe stream checks, and UUID object keys.
7. **Storage Permissions**: Mount `/data/gencut_media` with non-root UID/GID permissions (`chmod 750`), enforce per-user path prefix ownership (`uploads/{user_id}/...`, `exports/{user_id}/...`), and never serve raw paths directly outside FastAPI authenticated `FileResponse`/signed URLs.
8. **API Auth & Admin RBAC**: Enforce JWT verification on all `/api/*` user/media routes, `ADMIN_PORTAL_ROLES` on `/api/v1/admin/*`, and `SUPER_ADMIN` only on role mutation.
9. **Background Worker Security**: Protect Redis with strong ACL/password + TLS + private firewall (never expose port `6379` publicly); validate all AI outputs against strict Pydantic schemas & `UNSAFE_TEXT_RE` regex (`test_invalid_ai_output.py`); isolate FFmpeg render temp directories per job and always clean up on exit/failure.

---

## 6. Exact Deployment Sequence (11 Steps)

```text
1. Database Deployment (Managed PostgreSQL 16 + TLS + Alembic Migration)
       ▼
2. Redis Deployment (Managed Redis 7 + Auth + TLS + Private Network)
       ▼
3. Persistent Storage Volume Provisioning (/data/gencut_media NVMe mount)
       ▼
4. AI Inference Server (GPU Node: Ollama serve + pull qwen2.5:7b & qwen3-vl:4b)
       ▼
5. FastAPI Backend Deployment (Docker image, env vars, Caddy/Nginx HTTPS reverse proxy)
       ▼
6. Celery Worker Deployment (Same image + shared /data/gencut_media + concurrency tuned to CPU/RAM)
       ▼
7. FFmpeg, FFprobe & Faster-Whisper Verification inside live worker/backend
       ▼
8. Live Backend Health & CORS Preflight Testing (from https://gen-cut-ai.vercel.app origin)
       ▼
9. Vercel Environment Variables Configuration (NEXT_PUBLIC_API_URL, APP_URL, WS_URL, MOCK_AUTH=false, JWT_SECRET_KEY)
       ▼
10. Frontend Redeployment on Vercel (to bake new NEXT_PUBLIC_* client bundle constants)
       ▼
11. End-to-End Production Verification (Auth -> Upload -> 9B -> 9C -> 9D Qwen -> 9E MP4 Download)
```

---

## 7. Deployment Commands Reference *(Execute Only After Approval)*

### Step A — Provision GPU Ollama Host
```bash
# On GPU server (Linux, NVIDIA Container Toolkit or native systemd)
curl -fsSL https://ollama.com/install.sh | sh
# Bind only to private interface / WireGuard / Docker bridge (NOT 0.0.0.0 without firewall!)
OLLAMA_HOST=127.0.0.1:11434 ollama serve &
ollama pull qwen2.5:7b
ollama pull qwen3-vl:4b
curl -s http://127.0.0.1:11434/api/tags
```

### Step B — Build & Run Backend + Celery Worker (Production Host)
```bash
# On App/Media server with /data/gencut_media mounted:
cd /opt/gen-cut-ai/backend
docker build -t gencut-backend:prod .

# Run FastAPI API container (binds localhost 8000 behind Caddy/Nginx HTTPS)
docker run -d --name gencut-backend-prod --restart unless-stopped \
  --env-file /opt/gen-cut-ai/.env.production \
  -p 127.0.0.1:8000:8000 \
  -v /data/gencut_media:/data/gencut_media \
  -v gencut_whisper_cache:/root/.cache/huggingface \
  gencut-backend:prod \
  uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2

# Run Celery Worker container (shares /data/gencut_media)
docker run -d --name gencut-celery-prod --restart unless-stopped \
  --env-file /opt/gen-cut-ai/.env.production \
  -v /data/gencut_media:/data/gencut_media \
  -v gencut_whisper_cache:/root/.cache/huggingface \
  gencut-backend:prod \
  celery -A app.workers.celery_app worker --loglevel=info --concurrency=2
```

### Step C — Verify FFmpeg, Whisper & Live Health Before Vercel Switch
```bash
docker exec gencut-celery-prod ffmpeg -version
docker exec gencut-celery-prod python -c "import faster_whisper, onnxruntime, scenedetect, cv2; print('WORKER DEPS OK')"

curl -sS https://api.<your-domain>/api/v1/health
curl -sS https://api.<your-domain>/api/ai/system-status
# Verify CORS preflight for Vercel origin:
curl -i -X OPTIONS https://api.<your-domain>/api/v1/auth/login \
  -H "Origin: https://gen-cut-ai.vercel.app" \
  -H "Access-Control-Request-Method: POST"
```

---

## 8. Pre-Launch Security & Production Testing Checklists

### Security Checklist
- [ ] `ENVIRONMENT=production` and `DEBUG=false` verified on backend.
- [ ] New cryptographically random `JWT_SECRET_KEY` / `AUTH_SECRET` (`>= 32` bytes) set cleanly and identically on FastAPI & Vercel.
- [ ] Postgres (`5432`), Redis (`6379`), and Ollama (`11434`) ports closed to public Internet (VPC/firewall restricted).
- [ ] `CORS_ORIGINS` strictly contains `https://gen-cut-ai.vercel.app` (zero wildcards).
- [ ] Reverse proxy allows `2 GB` upload body size + `300s` timeouts + enforces TLS 1.2/1.3 & rate limits.
- [ ] `NEXT_PUBLIC_ENABLE_MOCK_AUTH=false` set in Vercel Production scope only after backend auth passes.
- [ ] `.env*` files verified absent from git commits and public artifacts.

### Production Testing Checklist (Post-Deploy Gate)
- [ ] `GET https://api.<your-domain>/api/v1/health` -> `200 OK`
- [ ] `GET https://api.<your-domain>/api/ai/system-status` -> Ollama (`qwen2.5:7b` + `qwen3-vl:4b`), FFmpeg, Redis, Celery, Postgres all healthy.
- [ ] `https://gen-cut-ai.vercel.app/register` & `/login` -> real `POST /api/v1/auth/login` (`200`), demo fallback disabled (`401` on bad credentials).
- [ ] Upload real MP4 on `/app/projects/new` -> FFprobe verification passes (`201`).
- [ ] Step 9B Video Analysis completes (metadata, PySceneDetect scenes, thumbnails, waveform).
- [ ] Step 9C English + Tamil transcription + Silero VAD + SRT/VTT export pass.
- [ ] Step 9D Qwen + Qwen3-VL suggestion, accept, undo & bounds checks pass.
- [ ] Step 9E 720p/1080p MP4 render + binary download + playback verification pass (`0` leftover `/tmp` dirs).
- [ ] Browser DevTools shows `0` `ERR_CONNECTION_REFUSED`, `0` CORS errors, and `0` Mixed Content warnings.

---

## 9. Rollback Plan

1. **Frontend Rollback (Immediate, < 30 seconds)**:
   - In **Vercel Dashboard -> Deployments**, click **Instant Rollback** on the previous stable deployment if UI/env var changes cause client issues.
   - Emergency fallback only: temporarily revert Vercel `NEXT_PUBLIC_ENABLE_MOCK_AUTH` only for internal demo showcase (never leave enabled once real user accounts exist).
2. **Backend / Worker Rollback (< 2 minutes)**:
   - Keep the previous tagged Docker image (`gencut-backend:prev`) on the host; re-point container tags back to `:prev` and restart `gencut-backend-prod` & `gencut-celery-prod`.
   - Run `alembic downgrade -1` **only** if a schema migration introduced regressions (never drop production volumes without taking a `pg_dump` snapshot first).
3. **Database & Media Protection**:
   - Take an automated `pg_dump` snapshot before every migration/deployment; `/data/gencut_media` raw source files are never overwritten by rendering jobs (`RenderEngineService` writes strictly to separate `exports/` keys).
