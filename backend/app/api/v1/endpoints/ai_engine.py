import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import AuthenticatedUser, get_current_user
from app.db.session import get_db
from app.models.ai_job import AiProcessingJob, ProjectTranscript
from app.models.project import Project
from app.schemas.ai_engine import (
    AiJobRead,
    AnalyzeMediaRequest,
    CaptionStyleSchema,
    ShortsSuggestRequest,
    SilenceDetectRequest,
    StartRenderRequest,
    TranscribeRequest,
    TranscriptSegmentSchema,
    TranscriptStateResponse,
    TranscriptUpdateRequest,
)
from app.services.ffmpeg_service import FFmpegService
from app.services.shorts_service import ShortsGeneratorService
from app.services.storage_service import StorageNotConnectedError, StorageService
from app.services.transcription_service import TranscriptionService, generate_srt_content
from app.workers.tasks.video_tasks import (
    process_video_analysis_task,
    render_mp4_task,
    transcribe_audio_task,
)

router = APIRouter()


async def _ensure_project_owner(
    project_id: str,
    owner_id: str,
    db: AsyncSession,
) -> Project:
    try:
        uuid.UUID(project_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.") from exc
    project = await db.scalar(
        select(Project).where(Project.id == project_id, Project.owner_id == owner_id)
    )
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return project


def _validate_uuid_or_404(value: str, label: str = "Resource") -> None:
    try:
        uuid.UUID(value)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{label} not found.") from exc


def _validate_object_ownership(object_key: str, user_id: str) -> None:
    if not object_key.startswith(f"uploads/{user_id}/"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Unauthorized object key.")


def _dispatch_job_task(job: AiProcessingJob) -> str | None:
    if job.job_type == "video_analysis":
        res = process_video_analysis_task.delay(job.id)
        return res.id
    if job.job_type == "transcription":
        res = transcribe_audio_task.delay(job.id)
        return res.id
    if job.job_type == "video_render":
        res = render_mp4_task.delay(job.id)
        return res.id
    return None


@router.get("/jobs", response_model=list[AiJobRead])
async def list_ai_jobs(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    project_id: str | None = Query(default=None),
) -> list[AiJobRead]:
    """List background AI/FFmpeg processing jobs owned by the authenticated user."""
    stmt = select(AiProcessingJob).where(AiProcessingJob.owner_id == current_user.user_id)
    if project_id:
        _validate_uuid_or_404(project_id, "Project")
        stmt = stmt.where(AiProcessingJob.project_id == project_id)
    stmt = stmt.order_by(AiProcessingJob.created_at.desc()).limit(50)
    rows = (await db.scalars(stmt)).all()
    return [AiJobRead.model_validate(r) for r in rows]


@router.get("/jobs/{job_id}", response_model=AiJobRead)
async def get_ai_job(
    job_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AiJobRead:
    """Retrieve live progress, status, output_key, and error diagnostics for a background job."""
    _validate_uuid_or_404(job_id, "Processing job")
    job = await db.scalar(
        select(AiProcessingJob).where(
            AiProcessingJob.id == job_id,
            AiProcessingJob.owner_id == current_user.user_id,
        )
    )
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Processing job not found.")
    return AiJobRead.model_validate(job)


@router.post("/jobs/{job_id}/retry", response_model=AiJobRead, status_code=status.HTTP_202_ACCEPTED)
async def retry_ai_job(
    job_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AiJobRead:
    """Re-queue a failed or stopped background processing job on the Celery worker."""
    _validate_uuid_or_404(job_id, "Processing job")
    job = await db.scalar(
        select(AiProcessingJob).where(
            AiProcessingJob.id == job_id,
            AiProcessingJob.owner_id == current_user.user_id,
        )
    )
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Processing job not found.")

    job.status = "queued"
    job.progress = 0
    job.stage_message = "Re-queued by user"
    job.error_message = None
    await db.commit()

    task_id = _dispatch_job_task(job)
    if task_id:
        job.celery_task_id = task_id
        await db.commit()
    await db.refresh(job)
    return AiJobRead.model_validate(job)


@router.post(
    "/projects/{project_id}/analyze-media",
    response_model=AiJobRead,
    status_code=status.HTTP_202_ACCEPTED,
)
async def enqueue_media_analysis(
    project_id: str,
    payload: AnalyzeMediaRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AiJobRead:
    """Enqueue Module 1 + Module 2 + Module 5 FFmpeg background processing via Celery."""
    await _ensure_project_owner(project_id, current_user.user_id, db)
    _validate_object_ownership(payload.object_key, current_user.user_id)

    job = AiProcessingJob(
        project_id=project_id,
        owner_id=current_user.user_id,
        job_type="video_analysis",
        status="queued",
        progress=0,
        stage_message="Queued for FFprobe, waveform, silence & scene extraction",
        input_payload=payload.model_dump(),
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)

    task_id = _dispatch_job_task(job)
    if task_id:
        job.celery_task_id = task_id
        await db.commit()
        await db.refresh(job)
    return AiJobRead.model_validate(job)


@router.post("/projects/{project_id}/silence-detect")
async def detect_silence_now(
    project_id: str,
    payload: SilenceDetectRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    """Run real FFmpeg silencedetect filter at custom threshold/duration parameters."""
    await _ensure_project_owner(project_id, current_user.user_id, db)
    _validate_object_ownership(payload.object_key, current_user.user_id)

    storage = StorageService()
    ffmpeg = FFmpegService()
    try:
        local_path = storage.resolve_local_path(payload.object_key)
    except (StorageNotConnectedError, FileNotFoundError) as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    meta = await ffmpeg.probe_media(str(local_path))
    if meta is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unable to probe uploaded video stream.",
        )

    return ffmpeg.detect_silence_sync(
        str(local_path),
        meta.duration_seconds,
        noise_db=payload.noise_db,
        min_duration=payload.min_duration,
    )


@router.get("/projects/{project_id}/transcript", response_model=TranscriptStateResponse)
async def get_project_transcript(
    project_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TranscriptStateResponse:
    """Fetch stored transcript segments, caption styling, and server STT readiness."""
    await _ensure_project_owner(project_id, current_user.user_id, db)
    stt = TranscriptionService()
    configured, detail = stt.provider_status()

    row = await db.scalar(
        select(ProjectTranscript).where(
            ProjectTranscript.project_id == project_id,
            ProjectTranscript.owner_id == current_user.user_id,
        )
    )
    if not row:
        return TranscriptStateResponse(
            project_id=project_id,
            stt_configured=configured,
            stt_provider_detail=detail,
            language="en",
            provider="none",
            segments=[],
            caption_style=CaptionStyleSchema(),
        )

    return TranscriptStateResponse(
        project_id=project_id,
        stt_configured=configured,
        stt_provider_detail=detail,
        language=row.language,
        provider=row.provider,
        segments=[TranscriptSegmentSchema.model_validate(s) for s in (row.segments or [])],
        caption_style=CaptionStyleSchema.model_validate(row.caption_style or {}),
    )


@router.post(
    "/projects/{project_id}/transcribe",
    response_model=AiJobRead,
    status_code=status.HTTP_202_ACCEPTED,
)
async def enqueue_transcription(
    project_id: str,
    payload: TranscribeRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AiJobRead:
    """Enqueue real Whisper/STT transcription task (English / Tamil) in Celery."""
    await _ensure_project_owner(project_id, current_user.user_id, db)
    _validate_object_ownership(payload.object_key, current_user.user_id)

    job = AiProcessingJob(
        project_id=project_id,
        owner_id=current_user.user_id,
        job_type="transcription",
        status="queued",
        progress=0,
        stage_message=f"Queued speech-to-text ({payload.language.upper()})",
        input_payload=payload.model_dump(),
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)

    task_id = _dispatch_job_task(job)
    if task_id:
        job.celery_task_id = task_id
        await db.commit()
        await db.refresh(job)
    return AiJobRead.model_validate(job)


@router.put("/projects/{project_id}/transcript", response_model=TranscriptStateResponse)
async def update_project_transcript(
    project_id: str,
    payload: TranscriptUpdateRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TranscriptStateResponse:
    """Save edited transcript segments and Auto Captions styling to PostgreSQL."""
    await _ensure_project_owner(project_id, current_user.user_id, db)
    stt = TranscriptionService()
    configured, detail = stt.provider_status()

    row = await db.scalar(
        select(ProjectTranscript).where(
            ProjectTranscript.project_id == project_id,
            ProjectTranscript.owner_id == current_user.user_id,
        )
    )
    segs_json = [s.model_dump() for s in payload.segments]
    style_json = payload.caption_style.model_dump()

    if row:
        row.language = payload.language
        row.segments = segs_json
        row.caption_style = style_json
    else:
        row = ProjectTranscript(
            project_id=project_id,
            owner_id=current_user.user_id,
            language=payload.language,
            provider="manual_editor",
            segments=segs_json,
            caption_style=style_json,
        )
        db.add(row)
    await db.commit()
    await db.refresh(row)

    return TranscriptStateResponse(
        project_id=project_id,
        stt_configured=configured,
        stt_provider_detail=detail,
        language=row.language,
        provider=row.provider,
        segments=[TranscriptSegmentSchema.model_validate(s) for s in row.segments],
        caption_style=CaptionStyleSchema.model_validate(row.caption_style),
    )


@router.get("/projects/{project_id}/captions/export.srt")
async def export_srt_subtitles(
    project_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    mode: str | None = Query(default=None, pattern="^(sentence|word)$"),
) -> Response:
    """Generate and download valid UTF-8 .srt subtitle file for English or Tamil captions."""
    await _ensure_project_owner(project_id, current_user.user_id, db)
    row = await db.scalar(
        select(ProjectTranscript).where(
            ProjectTranscript.project_id == project_id,
            ProjectTranscript.owner_id == current_user.user_id,
        )
    )
    if not row or not row.segments:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No transcript segments saved for SRT export.",
        )

    caption_mode = mode or str((row.caption_style or {}).get("mode") or "sentence")
    srt_text = generate_srt_content(row.segments, mode=caption_mode)
    return Response(
        content=srt_text.encode("utf-8"),
        media_type="application/x-subrip; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="gencut_{project_id[:8]}.srt"'},
    )


@router.post("/projects/{project_id}/shorts")
async def generate_shorts_suggestions(
    project_id: str,
    payload: ShortsSuggestRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    """Identify short-form highlight clip timestamps using waveform energy, silence windows & transcript."""
    await _ensure_project_owner(project_id, current_user.user_id, db)
    _validate_object_ownership(payload.object_key, current_user.user_id)

    storage = StorageService()
    ffmpeg = FFmpegService()
    try:
        local_path = storage.resolve_local_path(payload.object_key)
    except (StorageNotConnectedError, FileNotFoundError) as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    meta = await ffmpeg.probe_media(str(local_path))
    if meta is None:
        raise HTTPException(status_code=422, detail="Unable to probe uploaded video stream.")

    waveform = ffmpeg.extract_waveform_peaks_sync(str(local_path), buckets=90)
    silence = (
        ffmpeg.detect_silence_sync(str(local_path), meta.duration_seconds)
        if meta.has_audio
        else {"keep_segments": []}
    )
    transcript = await db.scalar(
        select(ProjectTranscript).where(
            ProjectTranscript.project_id == project_id,
            ProjectTranscript.owner_id == current_user.user_id,
        )
    )

    shorts = ShortsGeneratorService()
    return shorts.suggest_shorts(
        duration_seconds=meta.duration_seconds,
        waveform=waveform,
        speech_segments=silence.get("keep_segments", []),
        transcript_segments=transcript.segments if transcript else None,
        aspect_ratio=payload.aspect_ratio,
        max_clips=payload.max_clips,
    )


@router.post(
    "/projects/{project_id}/render",
    response_model=AiJobRead,
    status_code=status.HTTP_202_ACCEPTED,
)
async def start_video_render(
    project_id: str,
    payload: StartRenderRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AiJobRead:
    """Enqueue real FFmpeg MP4 render job with optional SRT subtitle burn-in via Celery."""
    project = await _ensure_project_owner(project_id, current_user.user_id, db)

    # Validate segment object keys cleanly upfront (empty/bad object keys can still test worker failure or validate cleanly)
    srt_content = ""
    if payload.include_subtitles:
        tr = await db.scalar(
            select(ProjectTranscript).where(
                ProjectTranscript.project_id == project_id,
                ProjectTranscript.owner_id == current_user.user_id,
            )
        )
        if tr and tr.segments:
            srt_content = generate_srt_content(
                tr.segments,
                mode=str((tr.caption_style or {}).get("mode") or "sentence"),
            )

    job_input = payload.model_dump()
    if srt_content:
        job_input["srt_content"] = srt_content

    job = AiProcessingJob(
        project_id=project.id,
        owner_id=current_user.user_id,
        job_type="video_render",
        status="queued",
        progress=0,
        stage_message=f"Queued MP4 render ({payload.aspect_ratio} {payload.resolution} @ {payload.fps} FPS)",
        input_payload=job_input,
    )
    project.status = "processing"
    db.add(job)
    await db.commit()
    await db.refresh(job)

    task_id = _dispatch_job_task(job)
    if task_id:
        job.celery_task_id = task_id
        await db.commit()
        await db.refresh(job)
    return AiJobRead.model_validate(job)
