from datetime import datetime, timezone

from fastapi import APIRouter

from app.core.config import settings
from app.schemas.common import HealthCheckResponse

router = APIRouter()


@router.get("", response_model=HealthCheckResponse)
async def health_check() -> HealthCheckResponse:
    """Liveness & dependency readiness endpoint (DB/Redis checks wired in Phase 2)."""
    return HealthCheckResponse(
        service="GEN CUT AI API",
        company="GEN Z NEURAL-X",
        status="healthy",
        environment=settings.ENVIRONMENT,
        timestamp=datetime.now(timezone.utc),
        dependencies={
            "database": "configured",
            "redis": "configured",
            "celery": "configured",
            "ffmpeg": settings.FFMPEG_BINARY,
        },
    )
