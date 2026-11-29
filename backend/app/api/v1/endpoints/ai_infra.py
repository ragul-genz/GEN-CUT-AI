from fastapi import APIRouter

from app.services.ai_infra_service import AIInfrastructureService

router = APIRouter()


@router.get("/health")
async def ai_health_check():
    """
    Step 9A AI Infrastructure health check:
    Reports real Ollama, Qwen model, FFmpeg, Redis, and Celery worker connectivity.
    """
    service = AIInfrastructureService()
    report = await service.get_system_status()
    return {
        "status": report["status"],
        "timestamp": report["timestamp"],
        "ollama": report["summary"]["ollama_status"],
        "configured_model": report["summary"]["model_name"],
        "model_available": report["summary"]["model_available"],
        "ffmpeg": report["summary"]["ffmpeg_status"],
        "redis": report["summary"]["redis_status"],
        "celery_worker": report["summary"]["celery_worker_status"],
    }


@router.get("/system-status")
async def ai_system_status():
    """
    Comprehensive diagnostic report for Ollama, Qwen model availability,
    FFmpeg version, Redis connection, Celery active workers, and PostgreSQL.
    """
    service = AIInfrastructureService()
    return await service.get_system_status()


@router.get("/ffmpeg-check")
async def ffmpeg_version_check():
    """Dedicated FFmpeg & FFprobe binary availability and version check endpoint."""
    service = AIInfrastructureService()
    return await service.check_ffmpeg()
