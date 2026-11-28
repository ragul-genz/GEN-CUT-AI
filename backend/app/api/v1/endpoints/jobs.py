from fastapi import APIRouter, Depends, HTTPException, status

from app.core.security import AuthenticatedUser, get_current_user
from app.schemas.job import RenderJobCreate, RenderJobRead

router = APIRouter()


@router.post("", response_model=RenderJobRead, status_code=status.HTTP_202_ACCEPTED)
async def enqueue_render_job(
    payload: RenderJobCreate,
    _user: AuthenticatedUser = Depends(get_current_user),
) -> RenderJobRead:
    """Enqueue an FFmpeg/Celery job (dispatch wired in Phase 4)."""
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail=f"Job queue dispatch for project '{payload.project_id}' is scheduled for Phase 4.",
    )
