import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import AuthenticatedUser, get_current_user
from app.db.session import get_db
from app.models.ai_job import AiProcessingJob, ProjectTranscript
from app.models.project import Project
from app.models.render_engine import ProfessionalRenderJob
from app.schemas.render_engine import (
    RenderActionResponse,
    RenderJobStatusRead,
    RenderStartRequest,
    RenderStartResponse,
)
from app.services.ffmpeg_service import FFmpegService
from app.services.render_engine_service import check_4k_support
from app.services.storage_service import ALLOWED_VIDEO_EXTENSIONS, FileValidationError, StorageService
from app.workers.celery_app import celery_app
from app.workers.tasks.video_tasks import step9e_render_video_task

router = APIRouter()

ALLOWED_AUDIO_EXTENSIONS = {".mp3", ".wav", ".aac", ".m4a", ".ogg", ".flac"}


def _parse_uuid_or_404(value: str, label: str = "Resource") -> None:
    try:
        uuid.UUID(value)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=f"{label} not found.") from exc


def _validate_owned_media_path(
    object_key: str,
    user_id: str,
    allow_audio: bool = False,
    allow_broll: bool = False,
) -> str:
    clean = object_key.strip()
    is_owned_upload = clean.startswith(f"uploads/{user_id}/")
    is_curated_broll = allow_broll and clean.startswith("broll/")
    if (
        not clean
        or "\x00" in clean
        or "\\" in clean
        or ".." in clean.split("/")
        or not (is_owned_upload or is_curated_broll)
    ):
        raise HTTPException(status_code=403, detail=f"Unauthorized media path: {object_key}")
    ext = "." + clean.rsplit(".", 1)[-1].lower() if "." in clean else ""
    allowed = ALLOWED_VIDEO_EXTENSIONS | (ALLOWED_AUDIO_EXTENSIONS if allow_audio else set())
    if ext not in allowed:
        raise HTTPException(status_code=400, detail=f"Unsupported media file type '{ext}'.")
    return clean


async def _get_owned_render_job(
    job_id: str,
    owner_id: str,
    db: AsyncSession,
) -> ProfessionalRenderJob:
    _parse_uuid_or_404(job_id, "Render job")
    row = await db.scalar(
        select(ProfessionalRenderJob).where(
            ProfessionalRenderJob.id == job_id,
            ProfessionalRenderJob.owner_id == owner_id,
        )
    )
    if not row:
        raise HTTPException(status_code=404, detail="Render job not found.")
    return row


@router.get("/history", response_model=list[RenderJobStatusRead])
async def list_render_history(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    project_id: str | None = Query(default=None),
) -> list[RenderJobStatusRead]:
    """List persistent Step 9E MP4/subtitle export history for the authenticated user."""
    stmt = select(ProfessionalRenderJob).where(
        ProfessionalRenderJob.owner_id == current_user.user_id
    )
    if project_id:
        _parse_uuid_or_404(project_id, "Project")
        stmt = stmt.where(ProfessionalRenderJob.project_id == project_id)
    stmt = stmt.order_by(ProfessionalRenderJob.created_at.desc()).limit(50)
    rows = (await db.scalars(stmt)).all()
    return [RenderJobStatusRead.model_validate(r) for r in rows]


@router.post("/start", response_model=RenderStartResponse, status_code=status.HTTP_202_ACCEPTED)
async def start_professional_render(
    payload: RenderStartRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RenderStartResponse:
    """
    Validate timeline JSON, enforce ownership/4K capability, persist Step 9E job,
    and enqueue asynchronous FFmpeg rendering on Celery.
    """
    _parse_uuid_or_404(payload.project_id, "Project")
    proj = await db.scalar(
        select(Project).where(
            Project.id == payload.project_id,
            Project.owner_id == current_user.user_id,
        )
    )
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found or access denied.")

    storage = StorageService()
    ffmpeg = FFmpegService()
    max_src_w, max_src_h = 0, 0
    probed_sources: dict[str, dict[str, Any]] = {}

    has_visual_clip = False
    for clip in payload.clips:
        # Pre-render validation: timestamps and duration bounds
        if clip.startSec < 0 or clip.trimInSec < 0 or clip.durationSec < 0.1:
            raise HTTPException(
                status_code=422,
                detail=f"Pre-render check failed: invalid timestamps on clip '{clip.title}' (startSec={clip.startSec}, trimInSec={clip.trimInSec}, durationSec={clip.durationSec}).",
            )
        if not clip.objectKey:
            if clip.kind in ("main", "broll"):
                raise HTTPException(
                    status_code=422,
                    detail=f"Pre-render check failed: visual clip '{clip.title}' is missing a media source reference.",
                )
            continue
        if clip.kind in ("main", "broll"):
            has_visual_clip = True
        is_audio_track = clip.kind in ("music", "voice", "sfx")
        clean_key = _validate_owned_media_path(
            clip.objectKey,
            current_user.user_id,
            allow_audio=is_audio_track,
            allow_broll=clip.kind in ("main", "broll"),
        )
        try:
            local_path = storage.resolve_local_path(clean_key)
        except (FileValidationError, FileNotFoundError) as exc:
            raise HTTPException(status_code=404, detail=f"Pre-render check failed: media not found: {clean_key}") from exc

        if clean_key not in probed_sources:
            if clip.kind in ("main", "broll"):
                meta = await ffmpeg.probe_media(str(local_path))
                if meta is None or meta.width <= 0 or meta.height <= 0:
                    raise HTTPException(status_code=422, detail=f"Pre-render check failed: invalid video stream in '{clean_key}'.")
                max_src_w = max(max_src_w, meta.width)
                max_src_h = max(max_src_h, meta.height)
                probed_sources[clean_key] = {
                    "has_audio": meta.has_audio,
                    "width": meta.width,
                    "height": meta.height,
                    "duration": meta.duration_seconds,
                }
            else:
                probed_sources[clean_key] = {"has_audio": True}

        if clip.kind in ("main", "broll"):
            src_dur = float(probed_sources[clean_key].get("duration") or 0)
            if src_dur > 0 and clip.trimInSec >= src_dur:
                raise HTTPException(
                    status_code=422,
                    detail=f"Pre-render check failed: trimInSec ({clip.trimInSec}s) exceeds source duration ({src_dur:.2f}s) for '{clip.title}'.",
                )

    if not has_visual_clip:
        raise HTTPException(
            status_code=422,
            detail="Pre-render check failed: timeline has no valid video clip to render.",
        )

    if payload.resolution == "4K":
        supported_4k, reason_4k = check_4k_support(
            max_source_width=max_src_w,
            max_source_height=max_src_h,
        )
        if not supported_4k:
            raise HTTPException(status_code=400, detail=reason_4k)

    # Also include saved ProjectTranscript subtitles if timeline has no caption clips yet
    clips_dump = [c.model_dump() for c in payload.clips]
    has_timeline_captions = any(c["kind"] == "captions" and (c.get("subtitleText") or "").strip() for c in clips_dump)
    fallback_cues: list[dict[str, Any]] = []
    if not has_timeline_captions and payload.burn_subtitles:
        tr = await db.scalar(
            select(ProjectTranscript).where(
                ProjectTranscript.project_id == proj.id,
                ProjectTranscript.owner_id == current_user.user_id,
            )
        )
        if tr and tr.segments:
            fallback_cues = list(tr.segments)

    timeline_snapshot = {
        "clips": clips_dump,
        "subtitle_style": payload.subtitle_style.model_dump(),
        "fallback_caption_cues": fallback_cues,
        "probed_sources": probed_sources,
        "burn_subtitles": payload.burn_subtitles,
        "denoise": payload.denoise,
    }

    ai_job = AiProcessingJob(
        project_id=proj.id,
        owner_id=current_user.user_id,
        job_type="render_step9e",
        status="queued",
        progress=0,
        stage_message=f"Queued FFmpeg {payload.aspect_ratio} {payload.resolution} @ {payload.fps} FPS",
        input_payload={
            "aspect_ratio": payload.aspect_ratio,
            "resolution": payload.resolution,
            "fps": payload.fps,
            "clip_count": len(clips_dump),
        },
    )
    db.add(ai_job)
    await db.flush()

    task_id = str(uuid.uuid4())
    ai_job.celery_task_id = task_id

    rjob = ProfessionalRenderJob(
        owner_id=current_user.user_id,
        project_id=proj.id,
        ai_job_id=ai_job.id,
        celery_task_id=task_id,
        status="queued",
        progress=0,
        stage_message=f"Queued ({payload.aspect_ratio}, {payload.resolution}, {payload.fps} FPS)",
        aspect_ratio=payload.aspect_ratio,
        resolution=payload.resolution,
        fps=payload.fps,
        export_format=payload.export_format,
        subtitle_format=payload.subtitle_format,
        timeline_payload=timeline_snapshot,
    )
    db.add(rjob)
    await db.flush()

    from app.services.credit_engine import (
        CreditEngine,
        InsufficientCreditsError,
        raise_insufficient_credits_http,
    )
    est_dur = sum(float(c.durationSec) for c in payload.clips if c.kind in ("main", "broll"))
    try:
        await CreditEngine.charge_render_operation(
            db,
            user_id=current_user.user_id,
            project_id=proj.id,
            render_job_id=rjob.id,
            resolution=payload.resolution,
            aspect_ratio=payload.aspect_ratio,
            fps=payload.fps,
            duration_seconds=est_dur,
            idempotency_key=f"render_deduct:{rjob.id}:attempt_1",
        )
    except InsufficientCreditsError as exc:
        await db.rollback()
        raise_insufficient_credits_http(exc)

    await db.refresh(rjob)
    step9e_render_video_task.apply_async(args=[rjob.id, ai_job.id], task_id=task_id)

    return RenderStartResponse(
        job_id=rjob.id,
        ai_job_id=ai_job.id,
        project_id=proj.id,
        status=rjob.status,
        progress=rjob.progress,
        stage_message=rjob.stage_message,
        aspect_ratio=rjob.aspect_ratio,
        resolution=rjob.resolution,
        fps=rjob.fps,
    )


@router.get("/{job_id}/status", response_model=RenderJobStatusRead)
async def get_render_status(
    job_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RenderJobStatusRead:
    """Poll live FFmpeg render progress %, status, codecs, and output export keys."""
    row = await _get_owned_render_job(job_id, current_user.user_id, db)
    return RenderJobStatusRead.model_validate(row)


@router.post("/{job_id}/cancel", response_model=RenderActionResponse)
async def cancel_render_job(
    job_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RenderActionResponse:
    """Safely cancel a queued or active FFmpeg render job without corrupting source files."""
    row = await _get_owned_render_job(job_id, current_user.user_id, db)
    if row.status in ("completed", "failed", "cancelled"):
        return RenderActionResponse(
            job_id=row.id,
            status=row.status,
            message=f"Render job is already in terminal state '{row.status}'.",
        )

    row.cancel_requested = True
    if row.status == "queued":
        row.status = "cancelled"
        row.stage_message = "Cancelled before encoding started"
        if row.celery_task_id:
            celery_app.control.revoke(row.celery_task_id, terminate=False)
    else:
        row.stage_message = "Cancellation requested — stopping FFmpeg safely..."

    if row.ai_job_id:
        aj = await db.scalar(select(AiProcessingJob).where(AiProcessingJob.id == row.ai_job_id))
        if aj and row.status == "cancelled":
            aj.status = "failed"
            aj.stage_message = "Cancelled by user"
    await db.commit()

    if row.status == "cancelled":
        from app.services.credit_engine import CreditEngine
        await CreditEngine.settle_render_usage(
            db,
            render_job_id=row.id,
            success=False,
            reason="Cancelled before encoding started",
        )

    return RenderActionResponse(
        job_id=row.id,
        status=row.status,
        message="Cancellation signaled cleanly.",
    )


@router.post("/{job_id}/retry", response_model=RenderStartResponse, status_code=status.HTTP_202_ACCEPTED)
async def retry_render_job(
    job_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RenderStartResponse:
    """Re-queue a failed or cancelled Step 9E render job using its validated timeline snapshot."""
    row = await _get_owned_render_job(job_id, current_user.user_id, db)
    if row.status in ("queued", "processing"):
        raise HTTPException(status_code=400, detail="Render job is currently active.")

    new_task_id = str(uuid.uuid4())
    row.celery_task_id = new_task_id
    row.status = "queued"
    row.cancel_requested = False
    row.progress = 0
    row.error_message = None
    row.stage_message = "Retrying render job on Celery worker..."
    if row.ai_job_id:
        aj = await db.scalar(select(AiProcessingJob).where(AiProcessingJob.id == row.ai_job_id))
        if aj:
            aj.status = "queued"
            aj.progress = 0
            aj.error_message = None
            aj.stage_message = "Retrying render job..."
            aj.celery_task_id = new_task_id
    from app.services.credit_engine import (
        CreditEngine,
        InsufficientCreditsError,
        raise_insufficient_credits_http,
    )
    try:
        await CreditEngine.ensure_render_retry_credits(
            db,
            user_id=current_user.user_id,
            project_id=row.project_id,
            render_job_id=row.id,
            resolution=row.resolution,
            aspect_ratio=row.aspect_ratio,
            fps=row.fps,
            duration_seconds=row.rendered_duration_seconds or 0.0,
        )
    except InsufficientCreditsError as exc:
        await db.rollback()
        raise_insufficient_credits_http(exc)

    await db.commit()
    step9e_render_video_task.apply_async(args=[row.id, row.ai_job_id], task_id=new_task_id)

    return RenderStartResponse(
        job_id=row.id,
        ai_job_id=row.ai_job_id,
        project_id=row.project_id,
        status=row.status,
        progress=row.progress,
        stage_message=row.stage_message,
        aspect_ratio=row.aspect_ratio,
        resolution=row.resolution,
        fps=row.fps,
    )


@router.get("/{job_id}/download")
async def download_render_artifact(
    job_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    format: str = Query(default="mp4", pattern="^(mp4|srt|vtt)$"),
) -> FileResponse:
    """Download the rendered master MP4 or synchronized SRT/VTT subtitle artifact."""
    row = await _get_owned_render_job(job_id, current_user.user_id, db)
    if row.status != "completed":
        raise HTTPException(status_code=400, detail=f"Render job is '{row.status}', not ready for download.")

    key_map = {
        "mp4": (row.output_key, "video/mp4", f"gencut_render_{row.id[:8]}.mp4"),
        "srt": (row.srt_output_key, "application/x-subrip; charset=utf-8", f"gencut_render_{row.id[:8]}.srt"),
        "vtt": (row.vtt_output_key, "text/vtt; charset=utf-8", f"gencut_render_{row.id[:8]}.vtt"),
    }
    obj_key, media_type, dl_name = key_map[format]
    if not obj_key:
        raise HTTPException(status_code=404, detail=f"No {format.upper()} artifact was produced for this job.")

    storage = StorageService()
    try:
        local_path = storage.resolve_local_path(obj_key)
    except (FileValidationError, FileNotFoundError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return FileResponse(
        path=local_path,
        media_type=media_type,
        filename=dl_name,
    )


@router.delete("/{job_id}", response_model=RenderActionResponse)
async def delete_render_export(
    job_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RenderActionResponse:
    """Delete exported artifacts for a completed/failed render job while preserving raw uploads."""
    row = await _get_owned_render_job(job_id, current_user.user_id, db)
    if row.status in ("queued", "processing"):
        raise HTTPException(status_code=400, detail="Cancel active render before deleting.")

    storage = StorageService()
    for key in (row.output_key, row.srt_output_key, row.vtt_output_key):
        if key and key.startswith(f"exports/{current_user.user_id}/"):
            try:
                p = storage.resolve_local_path(key)
                p.unlink(missing_ok=True)
            except Exception:
                pass

    await db.delete(row)
    await db.commit()
    return RenderActionResponse(
        job_id=job_id,
        status="deleted",
        message="Export artifacts deleted cleanly (original source files preserved).",
    )
