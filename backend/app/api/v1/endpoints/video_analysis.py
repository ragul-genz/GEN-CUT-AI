import json
import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import AuthenticatedUser, get_current_user
from app.db.session import get_db
from app.models.ai_job import AiProcessingJob
from app.models.project import Project
from app.models.video_analysis import VideoAnalysis
from app.schemas.video_analysis import (
    VideoAnalysisQueuedResponse,
    VideoAnalysisRead,
    VideoAnalyzeJsonRequest,
    VideoMetadataResponse,
    VideoScenesResponse,
)
from app.services.storage_service import (
    ALLOWED_VIDEO_EXTENSIONS,
    MAX_UPLOAD_BYTES,
    FileValidationError,
    StorageNotConnectedError,
    StorageService,
)
from app.workers.tasks.video_tasks import step9b_analyze_video_task

router = APIRouter()


def _parse_uuid_or_404(value: str, label: str = "Video") -> None:
    try:
        uuid.UUID(value)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"{label} not found.",
        ) from exc


def _validate_owned_object_key(object_key: str, user_id: str) -> str:
    clean = object_key.strip()
    if (
        not clean
        or "\x00" in clean
        or "\\" in clean
        or ".." in clean.split("/")
        or not clean.startswith(f"uploads/{user_id}/")
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or unauthorized video object_key.",
        )
    ext = "." + clean.rsplit(".", 1)[-1].lower() if "." in clean else ""
    if ext not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file extension '{ext or 'none'}'.",
        )
    return clean


async def _verify_project_ownership(
    project_id: str | None,
    owner_id: str,
    db: AsyncSession,
) -> str | None:
    if not project_id:
        return None
    _parse_uuid_or_404(project_id, "Project")
    project = await db.scalar(
        select(Project).where(Project.id == project_id, Project.owner_id == owner_id)
    )
    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or access denied.",
        )
    return project.id


async def _get_owned_analysis(
    video_id: str,
    owner_id: str,
    db: AsyncSession,
) -> VideoAnalysis:
    _parse_uuid_or_404(video_id, "Video analysis")
    record = await db.scalar(
        select(VideoAnalysis).where(
            VideoAnalysis.id == video_id,
            VideoAnalysis.owner_id == owner_id,
        )
    )
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Video analysis not found.",
        )
    return record


@router.post(
    "/analyze",
    response_model=VideoAnalysisQueuedResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def analyze_video(
    request: Request,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VideoAnalysisQueuedResponse:
    """
    Step 9B entrypoint accepting either:
    - multipart/form-data (`file` upload + optional `project_id`, `thumbnail_timestamps`, `thumbnail_count`, `scene_threshold`)
    - application/json (`object_key` owned by caller + optional config)

    Enforces strict file type, file size, path traversal, and ownership validation,
    then dispatches PySceneDetect + OpenCV + FFmpeg analysis to Celery.
    """
    storage = StorageService()
    content_type = (request.headers.get("content-type") or "").lower()

    object_key: str
    filename: str
    file_size_bytes: int
    project_id: str | None = None
    thumbnail_timestamps: list[float] | None = None
    thumbnail_count = 6
    scene_threshold = 27.0

    if "multipart/form-data" in content_type:
        form = await request.form()
        uploaded_file = form.get("file")
        raw_object_key = form.get("object_key")
        raw_project_id = form.get("project_id")
        project_id = str(raw_project_id).strip() if raw_project_id else None

        if form.get("thumbnail_count"):
            try:
                thumbnail_count = max(1, min(24, int(str(form.get("thumbnail_count")))))
            except ValueError as exc:
                raise HTTPException(status_code=400, detail="Invalid thumbnail_count.") from exc

        if form.get("scene_threshold"):
            try:
                scene_threshold = max(5.0, min(80.0, float(str(form.get("scene_threshold")))))
            except ValueError as exc:
                raise HTTPException(status_code=400, detail="Invalid scene_threshold.") from exc

        if form.get("thumbnail_timestamps"):
            try:
                raw_ts = str(form.get("thumbnail_timestamps"))
                parsed_ts = json.loads(raw_ts) if raw_ts.strip().startswith("[") else [float(x) for x in raw_ts.split(",") if x.strip()]
                thumbnail_timestamps = [float(x) for x in parsed_ts[:24]]
            except (ValueError, json.JSONDecodeError) as exc:
                raise HTTPException(status_code=400, detail="Invalid thumbnail_timestamps.") from exc

        if uploaded_file is not None and hasattr(uploaded_file, "read"):
            try:
                stored = await storage.save_upload(current_user.user_id, "raw", uploaded_file)
            except StorageNotConnectedError as exc:
                raise HTTPException(status_code=503, detail=str(exc)) from exc
            except FileValidationError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            object_key = stored.object_key
            filename = stored.original_filename
            file_size_bytes = stored.bytes_written
        elif raw_object_key:
            object_key = _validate_owned_object_key(str(raw_object_key), current_user.user_id)
            try:
                local_path = storage.resolve_local_path(object_key)
            except (FileValidationError, FileNotFoundError) as exc:
                raise HTTPException(status_code=404, detail=str(exc)) from exc
            file_size_bytes = local_path.stat().st_size
            filename = local_path.name
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Provide a video `file` upload or a valid `object_key`.",
            )
    else:
        try:
            body_json = await request.json()
            parsed = VideoAnalyzeJsonRequest.model_validate(body_json)
        except Exception as exc:
            raise HTTPException(status_code=422, detail=f"Invalid request payload: {exc}") from exc

        object_key = _validate_owned_object_key(parsed.object_key, current_user.user_id)
        try:
            local_path = storage.resolve_local_path(object_key)
        except FileValidationError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

        file_size_bytes = local_path.stat().st_size
        if file_size_bytes == 0 or file_size_bytes > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=400, detail="Video file size is out of allowed limits.")
        filename = local_path.name
        project_id = parsed.project_id
        thumbnail_timestamps = parsed.thumbnail_timestamps
        thumbnail_count = parsed.thumbnail_count
        scene_threshold = parsed.scene_threshold

    verified_project_id = await _verify_project_ownership(project_id, current_user.user_id, db)

    analysis_config: dict[str, Any] = {
        "object_key": object_key,
        "thumbnail_timestamps": thumbnail_timestamps,
        "thumbnail_count": thumbnail_count,
        "scene_threshold": scene_threshold,
    }

    job = AiProcessingJob(
        project_id=verified_project_id,
        owner_id=current_user.user_id,
        job_type="video_analysis_step9b",
        status="queued",
        progress=0,
        stage_message="Queued for Step 9B FFmpeg + OpenCV + PySceneDetect analysis",
        input_payload=analysis_config,
    )
    db.add(job)
    await db.flush()

    record = VideoAnalysis(
        owner_id=current_user.user_id,
        project_id=verified_project_id,
        job_id=job.id,
        object_key=object_key,
        filename=filename,
        file_size_bytes=file_size_bytes,
        status="queued",
        progress=0,
        stage_message="Queued for analysis",
    )
    db.add(record)
    await db.flush()

    from app.services.credit_engine import (
        CreditEngine,
        InsufficientCreditsError,
        raise_insufficient_credits_http,
    )
    try:
        await CreditEngine.charge_ai_operation(
            db,
            user_id=current_user.user_id,
            project_id=verified_project_id,
            job_id=record.id,
            operation_type="ai_video_analysis",
            model_name="ffmpeg-opencv-scenedetect",
            duration_seconds=0.0,
            idempotency_key=f"video_analysis:{record.id}",
            details={"object_key": object_key},
        )
    except InsufficientCreditsError as exc:
        await db.rollback()
        raise_insufficient_credits_http(exc)

    await db.refresh(record)
    await db.refresh(job)

    celery_res = step9b_analyze_video_task.delay(
        record.id,
        job.id,
        thumbnail_timestamps,
        thumbnail_count,
        scene_threshold,
    )
    job.celery_task_id = celery_res.id
    await db.commit()

    return VideoAnalysisQueuedResponse(
        video_id=record.id,
        job_id=job.id,
        project_id=verified_project_id,
        status=record.status,
        progress=record.progress,
        stage_message=record.stage_message,
    )


@router.get("/{video_id}/analysis", response_model=VideoAnalysisRead)
async def get_video_analysis(
    video_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VideoAnalysisRead:
    """Return full Step 9B VideoAnalysis record including metadata, thumbnails, storyboard, scenes, and waveform."""
    record = await _get_owned_analysis(video_id, current_user.user_id, db)
    return VideoAnalysisRead.model_validate(record)


@router.get("/{video_id}/scenes", response_model=VideoScenesResponse)
async def get_video_scenes(
    video_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VideoScenesResponse:
    """Return PySceneDetect detected scene timestamps, thumbnails, and storyboard manifest."""
    record = await _get_owned_analysis(video_id, current_user.user_id, db)
    return VideoScenesResponse(
        video_id=record.id,
        filename=record.filename,
        status=record.status,
        scene_count=len(record.scenes or []),
        scenes=record.scenes or [],
        storyboard=record.storyboard or {},
    )


@router.get("/{video_id}/metadata", response_model=VideoMetadataResponse)
async def get_video_metadata(
    video_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VideoMetadataResponse:
    """Return extracted FFprobe + OpenCV video metadata."""
    record = await _get_owned_analysis(video_id, current_user.user_id, db)
    return VideoMetadataResponse(
        video_id=record.id,
        filename=record.filename,
        status=record.status,
        metadata=record.video_metadata or {},
    )


@router.post(
    "/{video_id}/retry",
    response_model=VideoAnalysisQueuedResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def retry_video_analysis(
    video_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VideoAnalysisQueuedResponse:
    """Re-enqueue a failed Step 9B video analysis task on Celery."""
    record = await _get_owned_analysis(video_id, current_user.user_id, db)
    job = (
        await db.scalar(
            select(AiProcessingJob).where(
                AiProcessingJob.id == record.job_id,
                AiProcessingJob.owner_id == current_user.user_id,
            )
        )
        if record.job_id
        else None
    )

    cfg = (job.input_payload if job else {}) or {}
    record.status = "queued"
    record.progress = 0
    record.stage_message = "Re-queued by user"
    record.error_message = None

    if job:
        job.status = "queued"
        job.progress = 0
        job.stage_message = "Re-queued by user"
        job.error_message = None

    await db.commit()
    celery_res = step9b_analyze_video_task.delay(
        record.id,
        job.id if job else None,
        cfg.get("thumbnail_timestamps"),
        int(cfg.get("thumbnail_count", 6)),
        float(cfg.get("scene_threshold", 27.0)),
    )
    if job:
        job.celery_task_id = celery_res.id
        await db.commit()

    return VideoAnalysisQueuedResponse(
        video_id=record.id,
        job_id=job.id if job else None,
        project_id=record.project_id,
        status=record.status,
        progress=record.progress,
        stage_message=record.stage_message,
    )
