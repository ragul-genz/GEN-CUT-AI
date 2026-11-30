import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import AuthenticatedUser, get_current_user
from app.db.session import get_db
from app.models.ai_job import AiProcessingJob, ProjectTranscript
from app.models.project import Project
from app.models.transcription import SilenceAnalysis, SpeechTranscriptionJob
from app.schemas.speech_captions import (
    CaptionCustomizationSchema,
    SilenceDetectStep9cRequest,
    SilencePreviewRequest,
    SpeechTranscriptionRead,
    SubtitleExportRequest,
    TranscriptImportRequest,
    TranscriptSegmentsResponse,
    TranscriptSegmentsUpdateRequest,
    TranscriptionQueuedResponse,
    TranscriptionStartRequest,
)
from app.services.ffmpeg_service import FFmpegService
from app.services.silence_vad_service import SileroVADSilenceService
from app.services.storage_service import ALLOWED_VIDEO_EXTENSIONS, FileValidationError, StorageService
from app.services.transcription_service import (
    TAMIL_AND_MIXED_LIMITATION_NOTE,
    generate_srt_content,
    generate_vtt_content,
    parse_subtitle_import,
)
from app.workers.tasks.video_tasks import step9c_transcribe_video_task

router = APIRouter()


def _parse_uuid_or_404(value: str, label: str = "Job") -> None:
    try:
        uuid.UUID(value)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=f"{label} not found.") from exc


def _validate_owned_media(object_key: str, user_id: str) -> str:
    clean = object_key.strip()
    if (
        not clean
        or "\x00" in clean
        or "\\" in clean
        or ".." in clean.split("/")
        or not clean.startswith(f"uploads/{user_id}/")
    ):
        raise HTTPException(status_code=403, detail="Unauthorized media object key.")
    ext = "." + clean.rsplit(".", 1)[-1].lower() if "." in clean else ""
    if ext not in ALLOWED_VIDEO_EXTENSIONS and ext != ".wav":
        raise HTTPException(status_code=400, detail=f"Unsupported file type '{ext}'.")
    return clean


async def _ensure_project(project_id: str | None, owner_id: str, db: AsyncSession) -> str | None:
    if not project_id:
        return None
    _parse_uuid_or_404(project_id, "Project")
    proj = await db.scalar(
        select(Project).where(Project.id == project_id, Project.owner_id == owner_id)
    )
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found or access denied.")
    return proj.id


async def _get_owned_transcription(
    job_id: str,
    owner_id: str,
    db: AsyncSession,
) -> SpeechTranscriptionJob:
    _parse_uuid_or_404(job_id, "Transcription job")
    row = await db.scalar(
        select(SpeechTranscriptionJob).where(
            SpeechTranscriptionJob.id == job_id,
            SpeechTranscriptionJob.owner_id == owner_id,
        )
    )
    if not row:
        raise HTTPException(status_code=404, detail="Transcription job not found.")
    return row


@router.post(
    "/transcription/start",
    response_model=TranscriptionQueuedResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def start_transcription(
    payload: TranscriptionStartRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TranscriptionQueuedResponse:
    """Queue a real Faster-Whisper transcription job (auto / en / ta) on Celery."""
    obj_key = _validate_owned_media(payload.object_key, current_user.user_id)
    storage = StorageService()
    try:
        storage.resolve_local_path(obj_key)
    except (FileValidationError, FileNotFoundError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    verified_project = await _ensure_project(payload.project_id, current_user.user_id, db)

    ai_job = AiProcessingJob(
        project_id=verified_project,
        owner_id=current_user.user_id,
        job_type="transcription_step9c",
        status="queued",
        progress=0,
        stage_message=f"Queued Faster-Whisper ({payload.language})",
        input_payload=payload.model_dump(),
    )
    db.add(ai_job)
    await db.flush()

    tr_job = SpeechTranscriptionJob(
        owner_id=current_user.user_id,
        project_id=verified_project,
        ai_job_id=ai_job.id,
        object_key=obj_key,
        requested_language=payload.language,
        model_name=f"faster-whisper:{settings.WHISPER_MODEL_SIZE}",
        model_limitations=TAMIL_AND_MIXED_LIMITATION_NOTE,
        status="queued",
        progress=0,
        stage_message="Queued for Faster-Whisper + Silero VAD",
        caption_style=CaptionCustomizationSchema().model_dump(),
    )
    db.add(tr_job)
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
            project_id=verified_project,
            job_id=tr_job.id,
            operation_type="ai_captions",
            model_name=tr_job.model_name,
            duration_seconds=0.0,
            idempotency_key=f"transcription:{tr_job.id}",
            details={"object_key": obj_key, "language": payload.language},
        )
    except InsufficientCreditsError as exc:
        await db.rollback()
        raise_insufficient_credits_http(exc)

    await db.refresh(tr_job)
    await db.refresh(ai_job)

    celery_res = step9c_transcribe_video_task.delay(tr_job.id, ai_job.id)
    ai_job.celery_task_id = celery_res.id
    await db.commit()

    return TranscriptionQueuedResponse(
        job_id=tr_job.id,
        ai_job_id=ai_job.id,
        project_id=verified_project,
        status=tr_job.status,
        progress=tr_job.progress,
        stage_message=tr_job.stage_message,
    )


@router.get("/transcription/{job_id}", response_model=SpeechTranscriptionRead)
async def get_transcription_status(
    job_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> SpeechTranscriptionRead:
    """Return full status, progress %, detected language, and editable transcript segments."""
    row = await _get_owned_transcription(job_id, current_user.user_id, db)
    return SpeechTranscriptionRead.model_validate(row)


@router.get("/transcription/{job_id}/segments", response_model=TranscriptSegmentsResponse)
async def get_transcription_segments(
    job_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TranscriptSegmentsResponse:
    """Return synchronized sentence/word timestamps and caption styling."""
    row = await _get_owned_transcription(job_id, current_user.user_id, db)
    return TranscriptSegmentsResponse(
        job_id=row.id,
        status=row.status,
        detected_language=row.detected_language,
        language_probability=row.language_probability,
        model_limitations=row.model_limitations,
        segments=row.segments or [],
        caption_style=row.caption_style or CaptionCustomizationSchema().model_dump(),
    )


@router.put("/transcription/{job_id}/segments", response_model=TranscriptSegmentsResponse)
async def update_transcription_segments(
    job_id: str,
    payload: TranscriptSegmentsUpdateRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TranscriptSegmentsResponse:
    """Persist user edits to transcript lines & caption styling in PostgreSQL."""
    row = await _get_owned_transcription(job_id, current_user.user_id, db)
    row.segments = payload.segments
    row.caption_style = payload.caption_style.model_dump()

    if row.project_id:
        pt = await db.scalar(
            select(ProjectTranscript).where(
                ProjectTranscript.project_id == row.project_id,
                ProjectTranscript.owner_id == current_user.user_id,
            )
        )
        if pt:
            pt.segments = payload.segments
            pt.caption_style = row.caption_style
    await db.commit()
    await db.refresh(row)

    return TranscriptSegmentsResponse(
        job_id=row.id,
        status=row.status,
        detected_language=row.detected_language,
        language_probability=row.language_probability,
        model_limitations=row.model_limitations,
        segments=row.segments,
        caption_style=row.caption_style,
    )


@router.post("/transcription/{job_id}/import", response_model=TranscriptSegmentsResponse)
async def import_subtitles_into_job(
    job_id: str,
    payload: TranscriptImportRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TranscriptSegmentsResponse:
    """Import SRT or VTT subtitle text directly into a transcription job."""
    row = await _get_owned_transcription(job_id, current_user.user_id, db)
    parsed = parse_subtitle_import(payload.content)
    if not parsed:
        raise HTTPException(status_code=400, detail="No valid SRT or VTT subtitle cues found.")

    row.segments = parsed
    row.status = "completed"
    row.progress = 100
    row.stage_message = f"Imported {len(parsed)} subtitle cue(s)"
    await db.commit()
    await db.refresh(row)
    return TranscriptSegmentsResponse(
        job_id=row.id,
        status=row.status,
        detected_language=row.detected_language,
        language_probability=row.language_probability,
        model_limitations=row.model_limitations,
        segments=row.segments,
        caption_style=row.caption_style,
    )


@router.post("/transcription/{job_id}/export")
async def export_transcription_subtitles(
    job_id: str,
    payload: SubtitleExportRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Generate and download valid UTF-8 .SRT or .VTT subtitles."""
    row = await _get_owned_transcription(job_id, current_user.user_id, db)
    if not row.segments:
        raise HTTPException(status_code=400, detail="Transcript has no segments to export.")

    mode = payload.mode or str((row.caption_style or {}).get("mode") or "sentence")
    if payload.format == "vtt":
        out_text = generate_vtt_content(row.segments, mode=mode)
        media_type = "text/vtt; charset=utf-8"
        ext = "vtt"
    else:
        out_text = generate_srt_content(row.segments, mode=mode)
        media_type = "application/x-subrip; charset=utf-8"
        ext = "srt"

    return Response(
        content=out_text.encode("utf-8"),
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="gencut_{job_id[:8]}.{ext}"'},
    )


@router.post("/silence/detect")
async def detect_silence_vad(
    payload: SilenceDetectStep9cRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
):
    """Run Silero VAD ONNX neural speech/pause/silence detection and persist results."""
    obj_key = _validate_owned_media(payload.object_key, current_user.user_id)
    verified_project = await _ensure_project(payload.project_id, current_user.user_id, db)

    storage = StorageService()
    ffmpeg = FFmpegService()
    vad = SileroVADSilenceService()
    try:
        local_path = storage.resolve_local_path(obj_key)
    except (FileValidationError, FileNotFoundError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    meta = await ffmpeg.probe_media(str(local_path))
    if meta is None:
        raise HTTPException(status_code=422, detail="Unable to probe video file.")

    wav_path = storage.local_root / f"uploads/{current_user.user_id}/audio/vad_{uuid.uuid4().hex[:8]}.wav"
    try:
        result = vad.detect_with_silero_vad_sync(
            local_video_path=local_path,
            wav_path=wav_path,
            duration_seconds=meta.duration_seconds,
            vad_threshold=payload.vad_threshold,
            min_silence_ms=payload.min_silence_ms,
        )
    finally:
        wav_path.unlink(missing_ok=True)

    record = SilenceAnalysis(
        owner_id=current_user.user_id,
        project_id=verified_project,
        object_key=obj_key,
        detector=str(result["detector"]),
        threshold=payload.vad_threshold,
        min_silence_ms=payload.min_silence_ms,
        duration_seconds=float(result["duration_seconds"]),
        speech_intervals=result["speech_intervals"],
        pause_intervals=result["pause_intervals"],
        silence_intervals=result["silence_intervals"],
        status="completed",
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    return {
        "analysis_id": record.id,
        **result,
    }


@router.post("/silence/preview")
async def preview_silence_removal(
    payload: SilencePreviewRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
):
    """
    Render a real FFmpeg concatenated MP4 preview keeping only the user-reviewed
    speech segments before permanently modifying the timeline.
    """
    obj_key = _validate_owned_media(payload.object_key, current_user.user_id)
    await _ensure_project(payload.project_id, current_user.user_id, db)

    storage = StorageService()
    ffmpeg = FFmpegService()
    try:
        local_path = storage.resolve_local_path(obj_key)
    except (FileValidationError, FileNotFoundError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    meta = await ffmpeg.probe_media(str(local_path))
    if meta is None:
        raise HTTPException(status_code=422, detail="Unable to probe source media.")

    preview_key = f"exports/{current_user.user_id}/silence_preview_{uuid.uuid4().hex[:8]}.mp4"
    preview_path = storage.local_root / preview_key

    segs = [
        {
            "local_path": str(local_path),
            "trim_in_sec": seg.start,
            "duration_sec": max(0.25, seg.end - seg.start),
            "volume": 100.0,
            "transition_in": "None",
            "noise_reduction": False,
            "has_audio": meta.has_audio,
        }
        for seg in payload.keep_segments
        if seg.end > seg.start + 0.1
    ]
    if not segs:
        raise HTTPException(status_code=400, detail="No valid kept speech segments selected.")

    info = ffmpeg.render_mp4_sync(
        segments=segs,
        output_path=preview_path,
        aspect_ratio="16:9" if meta.width >= meta.height else "9:16",
        resolution="720p",
        fps=int(round(meta.fps or 30)),
    )
    kept_duration = round(sum(float(s["duration_sec"]) for s in segs), 2)
    return {
        "preview_object_key": preview_key,
        "original_duration_seconds": meta.duration_seconds,
        "trimmed_duration_seconds": kept_duration,
        "saved_seconds": round(max(0.0, meta.duration_seconds - kept_duration), 2),
        **info,
    }
