import asyncio
import logging
import shutil
from datetime import datetime, timezone
from typing import Any

import httpx
import redis.asyncio as aioredis
from sqlalchemy import text

from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.workers.celery_app import celery_app

logger = logging.getLogger("gencut.ai_infra")


class AIInfrastructureService:
    """
    Checks live availability and versions of local AI and media infrastructure:
    - Ollama server & configured Qwen model
    - FFmpeg & FFprobe binaries
    - Redis broker/cache
    - Celery distributed worker processes
    - PostgreSQL database
    """

    async def check_ollama(self) -> dict[str, Any]:
        base_url = settings.OLLAMA_BASE_URL.rstrip("/")
        configured_model = settings.OLLAMA_MODEL.strip()
        try:
            async with httpx.AsyncClient(timeout=2.5) as client:
                tags_resp = await client.get(f"{base_url}/api/tags")
                version_resp = await client.get(f"{base_url}/api/version")
            if tags_resp.status_code != 200:
                return {
                    "status": "disconnected",
                    "connected": False,
                    "base_url": base_url,
                    "version": None,
                    "configured_model": configured_model,
                    "model_available": False,
                    "installed_models": [],
                    "detail": f"Ollama responded with HTTP {tags_resp.status_code}.",
                }

            tags_data = tags_resp.json()
            models = [str(m.get("name", "")) for m in (tags_data.get("models") or []) if m.get("name")]
            version = (
                version_resp.json().get("version")
                if version_resp.status_code == 200
                else None
            )

            target_base = configured_model.split(":")[0]
            model_available = any(
                m == configured_model or m.startswith(f"{configured_model}:") or m.split(":")[0] == target_base
                for m in models
            )
            detail = (
                f"Model '{configured_model}' is pulled and ready."
                if model_available
                else f"Ollama connected, but '{configured_model}' is missing. Run: ollama pull {configured_model}"
            )
            return {
                "status": "connected",
                "connected": True,
                "base_url": base_url,
                "version": version,
                "configured_model": configured_model,
                "model_available": model_available,
                "installed_models": models,
                "detail": detail,
            }
        except Exception as exc:
            logger.warning("Ollama connectivity check failed (%s): %s", base_url, exc)
            return {
                "status": "disconnected",
                "connected": False,
                "base_url": base_url,
                "version": None,
                "configured_model": configured_model,
                "model_available": False,
                "installed_models": [],
                "detail": f"Unable to reach Ollama at {base_url}. Install & start Ollama, then run: ollama pull {configured_model}",
            }

    async def check_ffmpeg(self) -> dict[str, Any]:
        ffmpeg_bin = shutil.which(settings.FFMPEG_BINARY) or settings.FFMPEG_BINARY
        ffprobe_bin = shutil.which(settings.FFPROBE_BINARY) or settings.FFPROBE_BINARY

        async def _read_ver(binary: str) -> str | None:
            try:
                proc = await asyncio.create_subprocess_exec(
                    binary,
                    "-version",
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                )
                stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=5.0)
                if proc.returncode != 0 or not stdout:
                    return None
                return stdout.decode("utf-8", errors="ignore").splitlines()[0].strip()
            except Exception as exc:
                logger.warning("Binary version check failed for %s: %s", binary, exc)
                return None

        ffmpeg_ver, ffprobe_ver = await asyncio.gather(
            _read_ver(ffmpeg_bin),
            _read_ver(ffprobe_bin),
        )
        installed = ffmpeg_ver is not None
        return {
            "status": "installed" if installed else "missing",
            "installed": installed,
            "binary": ffmpeg_bin,
            "version": ffmpeg_ver,
            "ffprobe_installed": ffprobe_ver is not None,
            "ffprobe_version": ffprobe_ver,
        }

    async def check_redis(self) -> dict[str, Any]:
        client = aioredis.from_url(settings.REDIS_URL, socket_connect_timeout=2.0, socket_timeout=2.0)
        try:
            pong = await client.ping()
            info = await client.info("server")
            return {
                "status": "connected" if pong else "disconnected",
                "connected": bool(pong),
                "version": info.get("redis_version"),
                "detail": "Redis broker & cache reachable.",
            }
        except Exception as exc:
            logger.warning("Redis check failed: %s", exc)
            return {
                "status": "disconnected",
                "connected": False,
                "version": None,
                "detail": str(exc),
            }
        finally:
            await client.aclose()

    async def check_celery_worker(self) -> dict[str, Any]:
        def _ping_workers() -> list[dict[str, Any]]:
            return celery_app.control.ping(timeout=1.5) or []

        try:
            responses = await asyncio.to_thread(_ping_workers)
            workers = [name for item in responses for name in item.keys()]
            active = len(workers) > 0
            return {
                "status": "active" if active else "inactive",
                "active": active,
                "worker_count": len(workers),
                "workers": workers,
                "detail": (
                    f"{len(workers)} Celery worker(s) responding."
                    if active
                    else "No active Celery workers found. Run: celery -A app.workers.celery_app worker --loglevel=info"
                ),
            }
        except Exception as exc:
            logger.warning("Celery worker inspect ping failed: %s", exc)
            return {
                "status": "inactive",
                "active": False,
                "worker_count": 0,
                "workers": [],
                "detail": str(exc),
            }

    async def check_database(self) -> dict[str, Any]:
        try:
            async with AsyncSessionLocal() as session:
                await session.execute(text("SELECT 1"))
            return {"status": "connected", "connected": True}
        except Exception as exc:
            logger.warning("PostgreSQL check failed: %s", exc)
            return {"status": "disconnected", "connected": False, "detail": str(exc)}

    async def get_system_status(self) -> dict[str, Any]:
        ollama, ffmpeg, redis_info, celery_info, db_info = await asyncio.gather(
            self.check_ollama(),
            self.check_ffmpeg(),
            self.check_redis(),
            self.check_celery_worker(),
            self.check_database(),
        )

        core_ready = (
            ffmpeg["installed"]
            and redis_info["connected"]
            and celery_info["active"]
            and db_info["connected"]
        )
        ai_ready = ollama["connected"] and ollama["model_available"]

        return {
            "service": "GEN CUT AI Infrastructure",
            "status": "healthy" if (core_ready and ai_ready) else "degraded",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "ollama": ollama,
            "ffmpeg": ffmpeg,
            "redis": redis_info,
            "celery_worker": celery_info,
            "database": db_info,
            "summary": {
                "ollama_status": ollama["status"],
                "model_name": ollama["configured_model"],
                "model_available": "available" if ollama["model_available"] else "unavailable",
                "ffmpeg_status": ffmpeg["status"],
                "redis_status": redis_info["status"],
                "celery_worker_status": celery_info["status"],
            },
        }
