# GEN CUT AI — Local AI Infrastructure Setup (Step 9A)

Complete installation and startup guide for the GEN CUT AI local AI & media processing infrastructure.

---

## 1. Prerequisites
- **Docker & Docker Compose** (runs PostgreSQL 16, Redis 7, FastAPI backend, and Celery FFmpeg worker)
- **Node.js 20+** (`frontend/`)
- **Ollama** (for local Qwen LLM execution)
- **FFmpeg / FFprobe** (included inside Docker images; install locally if running Python outside Docker)

---

## 2. Ollama & Qwen Model Installation

### Windows / macOS / Linux
1. Install Ollama from [https://ollama.com/download](https://ollama.com/download) (or on Linux: `curl -fsSL https://ollama.com/install.sh | sh`).
2. Start the Ollama server (listens on port `11434` by default):
   ```bash
   ollama serve
   ```
3. Pull the configured Qwen model (default configured via `OLLAMA_MODEL`):
   ```bash
   ollama pull qwen2.5:7b
   ```
   *(Lightweight alternative: `ollama pull qwen2.5:3b` and set `OLLAMA_MODEL=qwen2.5:3b` in `backend/.env`.)*
4. Verify Ollama & Qwen locally:
   ```bash
   curl http://localhost:11434/api/tags
   ```

> **Docker Networking Note:** Inside `docker-compose.yml`, the FastAPI `backend` and `celery-worker` containers connect to your host Ollama server via `OLLAMA_BASE_URL=http://host.docker.internal:11434`.

---

## 3. Environment Variables (`backend/.env` / `backend/.env.example`)

Never expose backend environment keys in `NEXT_PUBLIC_*` variables.

```env
ENVIRONMENT=development
DATABASE_URL=postgresql+asyncpg://gencut:gencut_dev_password@localhost:5432/gencut_ai
REDIS_URL=redis://localhost:6379/0
CELERY_BROKER_URL=redis://localhost:6379/1
CELERY_RESULT_BACKEND=redis://localhost:6379/2

# Local AI (Ollama + Qwen)
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=qwen2.5:7b
OLLAMA_TIMEOUT_SECONDS=120

# Media Binaries
FFMPEG_BINARY=ffmpeg
FFPROBE_BINARY=ffprobe
```

---

## 4. Startup Commands

### Option A — Full Docker Stack (Recommended)
```bash
docker compose up -d --build postgres redis backend celery-worker
```

### Option B — Local Python Process Startup (Direct Host)
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
In a second terminal:
```bash
cd backend
celery -A app.workers.celery_app worker --loglevel=info
```

### Start Frontend
```bash
cd frontend
npm install
npm run dev
```

---

## 5. Verification Endpoints

- **AI Health Check:**
  ```bash
  curl http://localhost:8000/api/ai/health
  ```
- **Detailed System Status (Ollama, Qwen Model, FFmpeg Version, Redis, Celery Worker, PostgreSQL):**
  ```bash
  curl http://localhost:8000/api/ai/system-status
  ```
- **FFmpeg & FFprobe Version Check:**
  ```bash
  curl http://localhost:8000/api/ai/ffmpeg-check
  ```
