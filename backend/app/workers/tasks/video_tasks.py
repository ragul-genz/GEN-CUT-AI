import asyncio
import logging
import os
from pathlib import Path
from typing import Any

from celery.exceptions import SoftTimeLimitExceeded
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.models.ai_edit_brain import AiEditBrainJob
from app.models.ai_job import AiProcessingJob, ProjectTranscript
from app.models.project import Project
from app.models.project_timeline import ProjectTimeline
from app.models.render_engine import ProfessionalRenderJob
from app.models.transcription import SilenceAnalysis, SpeechTranscriptionJob
from app.models.video_analysis import VideoAnalysis
from app.services.ai_editing_brain_service import (
    AiEditingBrainService,
    InvalidAIOutputError,
    LocalModelUnavailableError,
    inspect_capabilities_sync,
)
from app.services.ffmpeg_service import FFmpegService
from app.services.render_engine_service import RenderEngineService
from app.services.storage_service import StorageService
from app.services.transcription_service import (
    STTNotConfiguredError,
    TAMIL_AND_MIXED_LIMITATION_NOTE,
    TranscriptionService,
)
from app.services.video_analysis_service import VideoAnalysisEngine
from app.workers.celery_app import celery_app


logger = logging.getLogger(__name__)

_WORKER_PID: int | None = None
_WORKER_LOOP: asyncio.AbstractEventLoop | None = None
_WORKER_ENGINE: AsyncEngine | None = None
_WORKER_SESSION_FACTORY: async_sessionmaker[AsyncSession] | None = None


def _get_worker_loop() -> asyncio.AbstractEventLoop:
    """Return a per-PID persistent event loop so asyncpg pools stay valid across ticks."""
    global _WORKER_PID, _WORKER_LOOP, _WORKER_ENGINE, _WORKER_SESSION_FACTORY
    pid = os.getpid()
    if _WORKER_PID != pid or _WORKER_LOOP is None or _WORKER_LOOP.is_closed():
        _WORKER_PID = pid
        _WORKER_LOOP = asyncio.new_event_loop()
        _WORKER_ENGINE = None
        _WORKER_SESSION_FACTORY = None
    return _WORKER_LOOP


def _run_worker_coro(coro):
    return _get_worker_loop().run_until_complete(coro)


async def _with_session(fn):
    global _WORKER_PID, _WORKER_ENGINE, _WORKER_SESSION_FACTORY
    pid = os.getpid()
    running_loop = asyncio.get_running_loop()

    # Reuse pooled engine when running on the worker's persistent event loop;
    # otherwise fall back to NullPool so external callers (e.g. asyncio.run/pytest) never hit loop-mismatch.
    if _WORKER_LOOP is running_loop and _WORKER_PID == pid:
        if _WORKER_ENGINE is None or _WORKER_SESSION_FACTORY is None:
            _WORKER_ENGINE = create_async_engine(
                settings.DATABASE_URL,
                pool_pre_ping=True,
                pool_size=4,
                max_overflow=4,
            )
            _WORKER_SESSION_FACTORY = async_sessionmaker(
                _WORKER_ENGINE,
                expire_on_commit=False,
                class_=AsyncSession,
            )
        async with _WORKER_SESSION_FACTORY() as db:
            return await fn(db)

    engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    try:
        async with session_factory() as db:
            return await fn(db)
    finally:
        await engine.dispose()


async def _set_job_state(
    job_id: str,
    *,
    status: str | None = None,
    progress: int | None = None,
    stage_message: str | None = None,
    result_payload: dict[str, Any] | None = None,
    output_key: str | None = None,
    error_message: str | None = None,
) -> None:
    async def op(db: AsyncSession):
        job = await db.scalar(select(AiProcessingJob).where(AiProcessingJob.id == job_id))
        if not job:
            return
        if status is not None:
            job.status = status
        if progress is not None:
            job.progress = max(0, min(100, progress))
        if stage_message is not None:
            job.stage_message = stage_message
        if result_payload is not None:
            job.result_payload = result_payload
        if output_key is not None:
            job.output_key = output_key
        if error_message is not None:
            job.error_message = error_message
        await db.commit()

    await _with_session(op)


async def _get_job(job_id: str) -> dict[str, Any] | None:
    async def op(db: AsyncSession):
        job = await db.scalar(select(AiProcessingJob).where(AiProcessingJob.id == job_id))
        if not job:
            return None
        return {
            "id": job.id,
            "project_id": job.project_id,
            "owner_id": job.owner_id,
            "job_type": job.job_type,
            "input_payload": job.input_payload,
        }

    return await _with_session(op)


@celery_app.task(name="ai.process_video_analysis")
def process_video_analysis_task(job_id: str) -> dict[str, Any]:
    """
    Background pipeline executing Module 1 + Module 2 + Module 5 via FFmpeg:
    1. FFprobe metadata extraction
    2. Audio WAV extraction
    3. RMS waveform computation
    4. FFmpeg silencedetect intervals
    5. FFmpeg scene cuts + JPG thumbnail rendering
    """
    job = asyncio.run(_get_job(job_id))
    if not job:
        return {"error": "Job not found"}

    owner_id = job["owner_id"]
    payload = job["input_payload"]
    object_key = str(payload.get("object_key") or "")
    noise_db = float(payload.get("noise_db", -35.0))
    min_silence = float(payload.get("min_silence", 0.4))
    scene_threshold = float(payload.get("scene_threshold", 0.28))

    storage = StorageService()
    ffmpeg = FFmpegService()

    try:
        asyncio.run(
            _set_job_state(
                job_id,
                status="processing",
                progress=10,
                stage_message="Inspecting stream metadata with FFprobe...",
                error_message="",
            )
        )
        local_path = storage.resolve_local_path(object_key)
        meta = asyncio.run(ffmpeg.probe_media(str(local_path)))
        if meta is None:
            raise RuntimeError("Uploaded source file could not be probed by FFprobe.")

        # Extract WAV audio track
        asyncio.run(
            _set_job_state(job_id, progress=30, stage_message="Extracting 16kHz WAV audio track...")
        )
        audio_key = f"uploads/{owner_id}/audio/{job_id}.wav"
        audio_path = storage.local_root / audio_key
        has_extracted_audio = ffmpeg.extract_audio_track_sync(str(local_path), audio_path)

        # Compute real waveform envelope
        asyncio.run(
            _set_job_state(job_id, progress=50, stage_message="Computing acoustic waveform peaks...")
        )
        waveform = ffmpeg.extract_waveform_peaks_sync(str(local_path), buckets=120)

        # FFmpeg silence detection
        asyncio.run(
            _set_job_state(job_id, progress=70, stage_message="Detecting silent intervals...")
        )
        silence = (
            ffmpeg.detect_silence_sync(
                str(local_path),
                meta.duration_seconds,
                noise_db=noise_db,
                min_duration=min_silence,
            )
            if meta.has_audio
            else {
                "noise_db": noise_db,
                "min_duration": min_silence,
                "silent_intervals": [],
                "keep_segments": [
                    {"start": 0.0, "end": meta.duration_seconds, "duration": meta.duration_seconds}
                ],
                "total_silence_seconds": 0.0,
            }
        )

        # Scene transitions & JPG thumbnails
        asyncio.run(
            _set_job_state(
                job_id, progress=85, stage_message="Detecting scenes & rendering thumbnails..."
            )
        )
        thumb_prefix = f"uploads/{owner_id}/thumbs/{job_id}"
        thumbs_dir = storage.local_root / thumb_prefix
        scenes = ffmpeg.detect_scenes_sync(
            str(local_path),
            meta.duration_seconds,
            thumbs_dir,
            thumb_prefix,
            threshold=scene_threshold,
        )

        result = {
            "object_key": object_key,
            "metadata": {
                "duration_seconds": meta.duration_seconds,
                "width": meta.width,
                "height": meta.height,
                "fps": meta.fps,
                "codec": meta.codec,
                "has_audio": meta.has_audio,
                "audio_channels": meta.audio_channels,
                "bitrate_kbps": meta.bitrate_kbps,
            },
            "audio_object_key": audio_key if has_extracted_audio else None,
            "waveform": waveform,
            "silence": silence,
            "scenes": scenes,
        }
        asyncio.run(
            _set_job_state(
                job_id,
                status="completed",
                progress=100,
                stage_message="Media analysis, waveform, silence & scenes ready",
                result_payload=result,
                output_key=audio_key if has_extracted_audio else None,
            )
        )
        return result
    except Exception as exc:
        asyncio.run(
            _set_job_state(
                job_id,
                status="failed",
                progress=0,
                stage_message="Media analysis failed",
                error_message=str(exc),
            )
        )
        return {"error": str(exc)}


@celery_app.task(name="ai.transcribe_audio")
def transcribe_audio_task(job_id: str) -> dict[str, Any]:
    """Background Celery task executing real speech-to-text (English / Tamil)."""
    job = asyncio.run(_get_job(job_id))
    if not job:
        return {"error": "Job not found"}

    owner_id = job["owner_id"]
    project_id = job["project_id"]
    payload = job["input_payload"]
    object_key = str(payload.get("object_key") or "")
    language = str(payload.get("language") or "en")

    storage = StorageService()
    ffmpeg = FFmpegService()
    stt = TranscriptionService()
    wav_path: Path | None = None

    try:
        _run_worker_coro(
            _set_job_state(
                job_id,
                status="processing",
                progress=20,
                stage_message="Extracting audio track for transcription...",
                error_message="",
            )
        )
        source_path = storage.resolve_local_path(object_key)
        wav_path = storage.local_root / f"uploads/{owner_id}/audio/stt_{job_id}.wav"
        ok_wav = ffmpeg.extract_audio_track_sync(str(source_path), wav_path)
        if not ok_wav:
            raise RuntimeError("No audio stream found in the uploaded video to transcribe.")

        _run_worker_coro(
            _set_job_state(
                job_id,
                progress=55,
                stage_message=f"Transcribing audio ({language.upper()})...",
            )
        )
        stt_result = stt.transcribe_sync(wav_path, language=language)

        if project_id:
            async def save_transcript(db: AsyncSession):
                existing = await db.scalar(
                    select(ProjectTranscript).where(
                        ProjectTranscript.project_id == project_id,
                        ProjectTranscript.owner_id == owner_id,
                    )
                )
                if existing:
                    existing.language = stt_result["language"]
                    existing.provider = stt_result["provider"]
                    existing.segments = stt_result["segments"]
                else:
                    db.add(
                        ProjectTranscript(
                            project_id=project_id,
                            owner_id=owner_id,
                            language=stt_result["language"],
                            provider=stt_result["provider"],
                            segments=stt_result["segments"],
                            caption_style={
                                "mode": "sentence",
                                "font": "Inter",
                                "size": 24,
                                "color": "#FFFFFF",
                                "position": "bottom",
                                "animation": "fade",
                            },
                        )
                    )
                await db.commit()

            _run_worker_coro(_with_session(save_transcript))

        _run_worker_coro(
            _set_job_state(
                job_id,
                status="completed",
                progress=100,
                stage_message=f"Transcription complete ({len(stt_result['segments'])} segments)",
                result_payload=stt_result,
            )
        )
        return stt_result
    except SoftTimeLimitExceeded:
        logger.error("transcribe_audio_task hit soft time limit for job %s", job_id)
        _run_worker_coro(
            _set_job_state(
                job_id,
                status="failed",
                progress=0,
                stage_message="Transcription timed out",
                error_message="Task exceeded soft time limit.",
            )
        )
        return {"error": "Task exceeded soft time limit."}
    except (STTNotConfiguredError, Exception) as exc:
        _run_worker_coro(
            _set_job_state(
                job_id,
                status="failed",
                progress=0,
                stage_message="Transcription stopped",
                error_message=str(exc),
            )
        )
        return {"error": str(exc)}
    finally:
        if wav_path is not None:
            wav_path.unlink(missing_ok=True)


@celery_app.task(name="ai.render_mp4")
def render_mp4_task(job_id: str) -> dict[str, Any]:
    """Background Celery task running real FFmpeg timeline render with live progress tracking."""
    job = asyncio.run(_get_job(job_id))
    if not job:
        return {"error": "Job not found"}

    owner_id = job["owner_id"]
    payload = job["input_payload"]
    storage = StorageService()
    ffmpeg = FFmpegService()

    try:
        asyncio.run(
            _set_job_state(
                job_id,
                status="processing",
                progress=5,
                stage_message="Validating clip sources...",
                error_message="",
            )
        )

        raw_segments = payload.get("segments") or []
        resolved_segments: list[dict[str, Any]] = []
        for seg in raw_segments:
            obj_key = seg.get("object_key")
            if not obj_key:
                raise RuntimeError("A clip segment is missing its source object_key.")
            local_path = storage.resolve_local_path(str(obj_key))
            meta = asyncio.run(ffmpeg.probe_media(str(local_path)))
            resolved_segments.append(
                {
                    "local_path": str(local_path),
                    "trim_in_sec": float(seg.get("trim_in_sec", 0.0)),
                    "duration_sec": float(seg.get("duration_sec", meta.duration_seconds if meta else 3.0)),
                    "volume": float(seg.get("volume", 100.0)),
                    "transition_in": seg.get("transition_in", "None"),
                    "noise_reduction": bool(seg.get("noise_reduction", False)),
                    "has_audio": meta.has_audio if meta else True,
                }
            )

        if not resolved_segments:
            raise RuntimeError("No source video segments with uploaded files to render.")

        output_key = f"exports/{owner_id}/{job_id}.mp4"
        output_path = storage.local_root / output_key

        srt_text = payload.get("srt_content")
        srt_path: Path | None = None
        if isinstance(srt_text, str) and srt_text.strip():
            srt_path = storage.local_root / f"exports/{owner_id}/{job_id}.srt"
            srt_path.parent.mkdir(parents=True, exist_ok=True)
            srt_path.write_text(srt_text, encoding="utf-8")

        def on_progress(pct: int, msg: str):
            asyncio.run(_set_job_state(job_id, progress=pct, stage_message=msg))

        render_info = ffmpeg.render_mp4_sync(
            segments=resolved_segments,
            output_path=output_path,
            aspect_ratio=str(payload.get("aspect_ratio", "16:9")),
            resolution=str(payload.get("resolution", "1080p")),
            fps=int(payload.get("fps", 30)),
            subtitle_srt_path=srt_path,
            denoise=bool(payload.get("denoise", False)),
            on_progress=on_progress,
        )

        asyncio.run(
            _set_job_state(
                job_id,
                status="completed",
                progress=100,
                stage_message="Export MP4 complete and ready for playback",
                output_key=output_key,
                result_payload=render_info,
            )
        )
        return {"output_key": output_key, **render_info}
    except Exception as exc:
        asyncio.run(
            _set_job_state(
                job_id,
                status="failed",
                progress=0,
                stage_message="FFmpeg export failed",
                error_message=str(exc),
            )
        )
        return {"error": str(exc)}


@celery_app.task(name="ai.step9b_analyze_video")
def step9b_analyze_video_task(
    video_id: str,
    job_id: str | None = None,
    thumbnail_timestamps: list[float] | None = None,
    thumbnail_count: int = 6,
    scene_threshold: float = 27.0,
) -> dict[str, Any]:
    """
    Step 9B Celery worker executing:
    1. FFprobe + OpenCV metadata extraction
    2. OpenCV configurable thumbnails + storyboard grid
    3. PySceneDetect ContentDetector scene detection + scene thumbnails
    4. FFmpeg audio extraction + RMS waveform computation
    """

    async def _load_record():
        async def op(db: AsyncSession):
            row = await db.scalar(select(VideoAnalysis).where(VideoAnalysis.id == video_id))
            if not row:
                return None
            return {
                "id": row.id,
                "owner_id": row.owner_id,
                "object_key": row.object_key,
                "project_id": row.project_id,
            }

        return await _with_session(op)

    async def _update_both(
        *,
        status: str | None = None,
        progress: int | None = None,
        stage_message: str | None = None,
        error_message: str | None = None,
        video_metadata: dict[str, Any] | None = None,
        thumbnails: list[dict[str, Any]] | None = None,
        storyboard: dict[str, Any] | None = None,
        scenes: list[dict[str, Any]] | None = None,
        audio_object_key: str | None = None,
        waveform: dict[str, Any] | None = None,
    ):
        async def op(db: AsyncSession):
            va = await db.scalar(select(VideoAnalysis).where(VideoAnalysis.id == video_id))
            if va:
                if status is not None:
                    va.status = status
                if progress is not None:
                    va.progress = progress
                if stage_message is not None:
                    va.stage_message = stage_message
                if error_message is not None:
                    va.error_message = error_message
                if video_metadata is not None:
                    va.video_metadata = video_metadata
                if thumbnails is not None:
                    va.thumbnails = thumbnails
                if storyboard is not None:
                    va.storyboard = storyboard
                if scenes is not None:
                    va.scenes = scenes
                if audio_object_key is not None:
                    va.audio_object_key = audio_object_key
                if waveform is not None:
                    va.waveform = waveform

            if job_id:
                job = await db.scalar(select(AiProcessingJob).where(AiProcessingJob.id == job_id))
                if job:
                    if status is not None:
                        job.status = status
                    if progress is not None:
                        job.progress = progress
                    if stage_message is not None:
                        job.stage_message = stage_message
                    if error_message is not None:
                        job.error_message = error_message
                    if status == "completed":
                        job.output_key = storyboard.get("object_key") if storyboard else None
                        job.result_payload = {
                            "video_id": video_id,
                            "metadata": video_metadata or {},
                            "thumbnails": thumbnails or [],
                            "storyboard": storyboard or {},
                            "scenes": scenes or [],
                            "audio_object_key": audio_object_key,
                            "waveform": (waveform or {}).get("samples", []),
                        }
            await db.commit()

        await _with_session(op)

    rec = asyncio.run(_load_record())
    if not rec:
        return {"error": "VideoAnalysis record not found"}

    storage = StorageService()
    engine = VideoAnalysisEngine()
    owner_id = rec["owner_id"]
    object_key = rec["object_key"]

    try:
        asyncio.run(
            _update_both(
                status="processing",
                progress=10,
                stage_message="Extracting FFprobe + OpenCV metadata...",
                error_message="",
            )
        )
        local_path = storage.resolve_local_path(object_key)
        meta = engine.extract_detailed_metadata_sync(local_path)
        duration = float(meta["duration_seconds"])

        asyncio.run(
            _update_both(
                progress=32,
                stage_message="Generating thumbnails & OpenCV storyboard...",
                video_metadata=meta,
            )
        )
        thumb_prefix = f"uploads/{owner_id}/step9b/{video_id}"
        out_dir = storage.local_root / thumb_prefix
        thumbnails, storyboard = engine.generate_thumbnails_and_storyboard_sync(
            local_path=local_path,
            duration_seconds=duration,
            out_dir=out_dir,
            key_prefix=thumb_prefix,
            requested_timestamps=thumbnail_timestamps,
            count=thumbnail_count,
        )

        asyncio.run(
            _update_both(
                progress=62,
                stage_message="Detecting scenes with PySceneDetect...",
                thumbnails=thumbnails,
                storyboard=storyboard,
            )
        )
        scenes = engine.detect_scenes_pyscenedetect_sync(
            local_path=local_path,
            duration_seconds=duration,
            out_dir=out_dir,
            key_prefix=thumb_prefix,
            threshold=scene_threshold,
        )

        asyncio.run(
            _update_both(
                progress=85,
                stage_message="Extracting audio WAV & acoustic waveform...",
                scenes=scenes,
            )
        )
        audio_key = f"{thumb_prefix}/audio.wav"
        audio_out_path = storage.local_root / audio_key
        resolved_audio_key, waveform_data = engine.extract_audio_and_waveform_sync(
            local_path=local_path,
            has_audio=bool(meta.get("has_audio", True)),
            audio_out_path=audio_out_path,
            audio_object_key=audio_key,
            duration_seconds=float(meta.get("duration_seconds") or 0.0),
        )

        asyncio.run(
            _update_both(
                status="completed",
                progress=100,
                stage_message="Step 9B analysis complete (metadata, storyboard, scenes & waveform)",
                video_metadata=meta,
                thumbnails=thumbnails,
                storyboard=storyboard,
                scenes=scenes,
                audio_object_key=resolved_audio_key,
                waveform=waveform_data,
            )
        )
        from app.services.credit_engine import CreditEngine
        asyncio.run(_with_session(lambda db: CreditEngine.settle_ai_usage(db, job_id=video_id, success=True)))
        return {
            "video_id": video_id,
            "scene_count": len(scenes),
            "thumbnail_count": len(thumbnails),
        }
    except Exception as exc:
        asyncio.run(
            _update_both(
                status="failed",
                progress=0,
                stage_message="Video analysis failed",
                error_message=str(exc),
            )
        )
        from app.services.credit_engine import CreditEngine
        asyncio.run(_with_session(lambda db: CreditEngine.settle_ai_usage(db, job_id=video_id, success=False, reason=str(exc))))
        return {"error": str(exc)}


@celery_app.task(name="ai.step9c_transcribe_video")
def step9c_transcribe_video_task(
    transcription_id: str,
    ai_job_id: str | None = None,
) -> dict[str, Any]:
    """
    Step 9C Celery worker running real Faster-Whisper speech recognition with:
    - Automatic language detection, English (en), or Tamil (ta)
    - Silero VAD filtering
    - Sentence-level & word-level timestamps
    - Live progress updates pushed to SpeechTranscriptionJob & AiProcessingJob
    """

    async def _load_tr():
        async def op(db: AsyncSession):
            row = await db.scalar(
                select(SpeechTranscriptionJob).where(SpeechTranscriptionJob.id == transcription_id)
            )
            if not row:
                return None
            return {
                "id": row.id,
                "owner_id": row.owner_id,
                "project_id": row.project_id,
                "object_key": row.object_key,
                "language": row.requested_language,
            }

        return await _with_session(op)

    async def _sync_state(
        *,
        status: str | None = None,
        progress: int | None = None,
        stage_message: str | None = None,
        error_message: str | None = None,
        detected_language: str | None = None,
        language_probability: float | None = None,
        provider: str | None = None,
        segments: list[dict[str, Any]] | None = None,
    ):
        async def op(db: AsyncSession):
            tr = await db.scalar(
                select(SpeechTranscriptionJob).where(SpeechTranscriptionJob.id == transcription_id)
            )
            if tr:
                if status is not None:
                    tr.status = status
                if progress is not None:
                    tr.progress = progress
                if stage_message is not None:
                    tr.stage_message = stage_message
                if error_message is not None:
                    tr.error_message = error_message
                if detected_language is not None:
                    tr.detected_language = detected_language
                if language_probability is not None:
                    tr.language_probability = language_probability
                if provider is not None:
                    tr.model_name = provider
                if segments is not None:
                    tr.segments = segments

                if status == "completed" and tr.project_id and segments is not None:
                    pt = await db.scalar(
                        select(ProjectTranscript).where(
                            ProjectTranscript.project_id == tr.project_id,
                            ProjectTranscript.owner_id == tr.owner_id,
                        )
                    )
                    if pt:
                        pt.language = detected_language or tr.requested_language
                        pt.provider = provider or tr.model_name
                        pt.segments = segments
                    else:
                        db.add(
                            ProjectTranscript(
                                project_id=tr.project_id,
                                owner_id=tr.owner_id,
                                language=detected_language or tr.requested_language,
                                provider=provider or tr.model_name,
                                segments=segments,
                                caption_style=tr.caption_style,
                            )
                        )

            if ai_job_id:
                aj = await db.scalar(select(AiProcessingJob).where(AiProcessingJob.id == ai_job_id))
                if aj:
                    if status is not None:
                        aj.status = status
                    if progress is not None:
                        aj.progress = progress
                    if stage_message is not None:
                        aj.stage_message = stage_message
                    if error_message is not None:
                        aj.error_message = error_message
                    if status == "completed" and segments is not None:
                        aj.result_payload = {
                            "transcription_job_id": transcription_id,
                            "detected_language": detected_language,
                            "language_probability": language_probability,
                            "provider": provider,
                            "segments": segments,
                            "model_limitations": TAMIL_AND_MIXED_LIMITATION_NOTE,
                        }
            await db.commit()

        await _with_session(op)

    meta = asyncio.run(_load_tr())
    if not meta:
        return {"error": "Transcription job not found"}

    storage = StorageService()
    ffmpeg = FFmpegService()
    stt = TranscriptionService()
    owner_id = meta["owner_id"]

    try:
        asyncio.run(
            _sync_state(
                status="processing",
                progress=15,
                stage_message="Extracting 16kHz mono WAV audio via FFmpeg...",
                error_message="",
            )
        )
        local_path = storage.resolve_local_path(meta["object_key"])
        scratch_wav = storage.local_root / f"uploads/{owner_id}/audio/tr9c_{transcription_id}.wav"
        is_temp_wav = not str(local_path).lower().endswith(".wav")
        wav_path = scratch_wav if is_temp_wav else local_path
        try:
            if is_temp_wav:
                ok_wav = ffmpeg.extract_audio_track_sync(str(local_path), wav_path)
                if not ok_wav:
                    raise RuntimeError("No audio stream detected in source media.")

            def on_progress(pct: int, msg: str):
                asyncio.run(_sync_state(progress=pct, stage_message=msg))

            res = stt.transcribe_sync(wav_path, language=meta["language"], on_progress=on_progress)
        finally:
            if is_temp_wav:
                scratch_wav.unlink(missing_ok=True)

        asyncio.run(
            _sync_state(
                status="completed",
                progress=100,
                stage_message=f"Transcribed {len(res['segments'])} segment(s) ({res['language']})",
                detected_language=str(res.get("language") or "unknown"),
                language_probability=float(res.get("language_probability") or 0.0),
                provider=str(res.get("provider") or "faster_whisper"),
                segments=res["segments"],
            )
        )
        from app.services.credit_engine import CreditEngine
        asyncio.run(_with_session(lambda db: CreditEngine.settle_ai_usage(db, job_id=transcription_id, success=True)))
        return res
    except Exception as exc:
        asyncio.run(
            _sync_state(
                status="failed",
                progress=0,
                stage_message="Transcription failed",
                error_message=str(exc),
            )
        )
        from app.services.credit_engine import CreditEngine
        asyncio.run(_with_session(lambda db: CreditEngine.settle_ai_usage(db, job_id=transcription_id, success=False, reason=str(exc))))
        return {"error": str(exc)}


@celery_app.task(name="ai.step9d_ai_brain")
def step9d_ai_brain_task(brain_job_id: str, ai_job_id: str | None = None) -> dict[str, Any]:
    """
    Step 9D Celery task:
    1. Checks live Ollama & Qwen / Qwen3-VL model availability
    2. Loads Step 9B scenes/metadata + Step 9C transcript & Silero VAD silence
    3. Samples keyframes & optionally analyses them with Qwen3-VL vision model
    4. Prompts configured Qwen text model for strict schema-validated suggestions & timeline JSON
    """

    async def _load_context() -> dict[str, Any] | None:
        async def op(db: AsyncSession):
            bj = await db.scalar(select(AiEditBrainJob).where(AiEditBrainJob.id == brain_job_id))
            if not bj:
                return None
            proj = await db.scalar(select(Project).where(Project.id == bj.project_id))
            va = await db.scalar(
                select(VideoAnalysis)
                .where(VideoAnalysis.project_id == bj.project_id, VideoAnalysis.status == "completed")
                .order_by(VideoAnalysis.created_at.desc())
            )
            st_job = await db.scalar(
                select(SpeechTranscriptionJob)
                .where(
                    SpeechTranscriptionJob.project_id == bj.project_id,
                    SpeechTranscriptionJob.status == "completed",
                )
                .order_by(SpeechTranscriptionJob.created_at.desc())
            )
            pt = await db.scalar(
                select(ProjectTranscript).where(ProjectTranscript.project_id == bj.project_id)
            )
            sil = await db.scalar(
                select(SilenceAnalysis)
                .where(SilenceAnalysis.project_id == bj.project_id)
                .order_by(SilenceAnalysis.created_at.desc())
            )
            tl = await db.scalar(
                select(ProjectTimeline).where(ProjectTimeline.project_id == bj.project_id)
            )

            raw_assets = list((proj.raw_assets if proj else []) or [])
            default_obj_key = bj.object_key or (
                str(raw_assets[0].get("object_key"))
                if raw_assets and isinstance(raw_assets[0], dict) and raw_assets[0].get("object_key")
                else None
            )

            return {
                "owner_id": bj.owner_id,
                "project_id": bj.project_id,
                "mode": bj.mode,
                "command": bj.command,
                "object_key": default_obj_key,
                "options": (bj.hardware_snapshot or {}).get("request_options", {}),
                "video_metadata": (va.video_metadata if va else {}) or {},
                "scenes": (va.scenes if va else []) or [],
                "waveform": (va.waveform if va else {}) or {},
                "reference_analysis": (
                    (proj.reference_asset or {}).get("analysis")
                    if proj and isinstance(proj.reference_asset, dict)
                    else {}
                )
                or {},
                "project_instructions": (proj.instructions if proj else {}) or {},
                "transcript_segments": (
                    (st_job.segments if st_job and st_job.segments else None)
                    or (pt.segments if pt and pt.segments else [])
                ),
                "silence_data": (
                    {
                        "speech_intervals": sil.speech_intervals,
                        "pause_intervals": sil.pause_intervals,
                        "silence_intervals": sil.silence_intervals,
                    }
                    if sil
                    else {}
                ),
                "timeline_state": (tl.timeline_state if tl else {}) or {},
            }

        return await _with_session(op)

    async def _update_brain_state(
        *,
        status: str | None = None,
        progress: int | None = None,
        stage_message: str | None = None,
        error_message: str | None = None,
        model_used: str | None = None,
        vision_model_used: str | None = None,
        hardware_snapshot: dict[str, Any] | None = None,
        sampled_frames: list[dict[str, Any]] | None = None,
        ai_result: dict[str, Any] | None = None,
    ) -> None:
        async def op(db: AsyncSession):
            bj = await db.scalar(select(AiEditBrainJob).where(AiEditBrainJob.id == brain_job_id))
            if bj:
                if status is not None:
                    bj.status = status
                if progress is not None:
                    bj.progress = max(0, min(100, progress))
                if stage_message is not None:
                    bj.stage_message = stage_message
                if error_message is not None:
                    bj.error_message = error_message
                if model_used is not None:
                    bj.model_used = model_used
                if vision_model_used is not None:
                    bj.vision_model_used = vision_model_used
                if hardware_snapshot is not None:
                    bj.hardware_snapshot = hardware_snapshot
                if sampled_frames is not None:
                    bj.sampled_frames = sampled_frames
                if ai_result is not None:
                    bj.ai_result = ai_result

            if ai_job_id:
                aj = await db.scalar(select(AiProcessingJob).where(AiProcessingJob.id == ai_job_id))
                if aj:
                    if status is not None:
                        aj.status = status
                    if progress is not None:
                        aj.progress = max(0, min(100, progress))
                    if stage_message is not None:
                        aj.stage_message = stage_message
                    if error_message is not None:
                        aj.error_message = error_message
                    if status == "completed" and ai_result is not None:
                        aj.result_payload = ai_result
            await db.commit()

        await _with_session(op)

    ctx = asyncio.run(_load_context())
    if not ctx:
        return {"error": "AI Editing Brain job not found"}

    storage = StorageService()
    ffmpeg = FFmpegService()
    brain = AiEditingBrainService()
    owner_id = ctx["owner_id"]
    req_opts = ctx.get("options") or {}

    try:
        asyncio.run(
            _update_brain_state(
                status="processing",
                progress=10,
                stage_message="Inspecting Ollama & local Qwen model capabilities...",
                error_message="",
            )
        )
        caps = inspect_capabilities_sync()
        if not caps.get("ollama_connected") or not caps.get("selected_text_model"):
            raise LocalModelUnavailableError(caps.get("detail") or "Local Qwen model unavailable in Ollama.")

        text_model = str(caps["selected_text_model"])
        vision_model = str(caps["selected_vision_model"]) if caps.get("selected_vision_model") else None

        meta = dict(ctx["video_metadata"] or {})
        dur = float(meta.get("duration_seconds") or 0.0)
        sampled_frames_public: list[dict[str, Any]] = []
        vision_summary: dict[str, Any] = {"vision_used": False, "observations": []}

        obj_key = ctx.get("object_key")
        if obj_key:
            local_path = storage.resolve_local_path(obj_key)
            if dur <= 0:
                probed = asyncio.run(ffmpeg.probe_media(str(local_path)))
                if probed:
                    dur = probed.duration_seconds
                    meta = {
                        "duration_seconds": probed.duration_seconds,
                        "width": probed.width,
                        "height": probed.height,
                        "fps": probed.fps,
                        "has_audio": probed.has_audio,
                    }

            max_frames = int(req_opts.get("max_vision_frames", 4))
            if max_frames > 0 and dur > 0:
                asyncio.run(
                    _update_brain_state(
                        progress=30,
                        stage_message=f"Sampling keyframes for vision inspection ({vision_model or 'metadata fallback'})...",
                        model_used=text_model,
                        vision_model_used=vision_model,
                        hardware_snapshot=caps,
                    )
                )
                frame_prefix = f"uploads/{owner_id}/brain_frames/{brain_job_id}"
                raw_frames = brain.sample_frames_sync(
                    local_video_path=local_path,
                    duration_seconds=dur,
                    scenes=ctx["scenes"],
                    output_dir=storage.local_root / frame_prefix,
                    object_key_prefix=frame_prefix,
                    max_frames=max_frames,
                )
                sampled_frames_public = [
                    {
                        "index": f["index"],
                        "timestamp_sec": f["timestamp_sec"],
                        "object_key": f["object_key"],
                    }
                    for f in raw_frames
                ]
                if vision_model and raw_frames:
                    asyncio.run(
                        _update_brain_state(
                            progress=50,
                            stage_message=f"Analysing {len(raw_frames)} keyframe(s) with {vision_model}...",
                            sampled_frames=sampled_frames_public,
                        )
                    )
                    vision_summary = brain.analyze_frames_with_vision_sync(
                        frames=raw_frames,
                        vision_model=vision_model,
                        command=ctx["command"],
                    )
        if dur <= 0:
            dur = 12.0

        asyncio.run(
            _update_brain_state(
                progress=72,
                stage_message=f"Generating validated editing plan & timeline JSON with {text_model}...",
                model_used=text_model,
                vision_model_used=vision_model if vision_summary.get("vision_used") else None,
                hardware_snapshot=caps,
                sampled_frames=sampled_frames_public,
            )
        )

        wf_data = ctx.get("waveform") or {}
        beat_timestamps = list(wf_data.get("beat_timestamps") or [])
        estimated_bpm = float(wf_data.get("estimated_bpm") or 0.0)

        validated_plan = brain.run_qwen_planner_sync(
            text_model=text_model,
            command=ctx["command"],
            mode=ctx["mode"],
            duration_seconds=dur,
            metadata=meta,
            scenes=ctx["scenes"],
            transcript_segments=ctx["transcript_segments"],
            silence_data=ctx["silence_data"],
            vision_summary=vision_summary,
            requested_aspect_ratio=req_opts.get("aspect_ratio"),
            target_duration_sec=req_opts.get("target_duration_sec"),
            platform=req_opts.get("platform"),
            beat_timestamps=beat_timestamps,
            estimated_bpm=estimated_bpm,
            reference_analysis=ctx.get("reference_analysis"),
            project_instructions=ctx.get("project_instructions"),
        )

        compiled_timeline = brain.compile_timeline_json(
            plan=validated_plan,
            base_timeline=ctx["timeline_state"],
            primary_object_key=obj_key,
            source_duration=dur,
            beat_timestamps=beat_timestamps,
        )

        result_payload = {
            **validated_plan.model_dump(),
            "vision_analysis": vision_summary,
            "timeline_json": compiled_timeline,
            "non_destructive": True,
        }

        asyncio.run(
            _update_brain_state(
                status="completed",
                progress=100,
                stage_message=f"Generated {len(validated_plan.operations)} operation(s) via {text_model}",
                ai_result=result_payload,
            )
        )
        from app.services.credit_engine import CreditEngine
        asyncio.run(_with_session(lambda db: CreditEngine.settle_ai_usage(db, job_id=brain_job_id, success=True)))
        return result_payload
    except (LocalModelUnavailableError, InvalidAIOutputError, Exception) as exc:
        asyncio.run(
            _update_brain_state(
                status="failed",
                progress=0,
                stage_message="AI Editing Brain failed",
                error_message=str(exc),
            )
        )
        from app.services.credit_engine import CreditEngine
        asyncio.run(_with_session(lambda db: CreditEngine.settle_ai_usage(db, job_id=brain_job_id, success=False, reason=str(exc))))
        return {"error": str(exc)}


@celery_app.task(bind=True, name="ai.step9e_render_video")
def step9e_render_video_task(self, render_job_id: str, ai_job_id: str | None = None) -> dict[str, Any]:
    """
    Step 9E Celery task executing deterministic FFmpeg timeline rendering:
    - Re-resolves owned clip paths via StorageService
    - Checks cancellation flags & task ownership safely between clips and during FFmpeg stdout progress
    - Produces H.264/AAC MP4 master + UTF-8 .SRT and .VTT subtitle exports
    - Cleans temporary working directories automatically while keeping original uploads intact
    """
    current_task_id = self.request.id

    async def _load_render() -> dict[str, Any] | None:
        async def op(db: AsyncSession):
            rj = await db.scalar(
                select(ProfessionalRenderJob).where(ProfessionalRenderJob.id == render_job_id)
            )
            if not rj:
                return None
            return {
                "id": rj.id,
                "owner_id": rj.owner_id,
                "project_id": rj.project_id,
                "celery_task_id": rj.celery_task_id,
                "aspect_ratio": rj.aspect_ratio,
                "resolution": rj.resolution,
                "fps": rj.fps,
                "subtitle_format": rj.subtitle_format,
                "cancel_requested": rj.cancel_requested,
                "status": rj.status,
                "timeline_payload": rj.timeline_payload or {},
            }

        return await _with_session(op)

    async def _is_cancelled() -> bool:
        async def op(db: AsyncSession):
            rj = await db.scalar(
                select(ProfessionalRenderJob).where(ProfessionalRenderJob.id == render_job_id)
            )
            return bool(
                not rj
                or rj.cancel_requested
                or rj.status == "cancelled"
                or (rj.celery_task_id and current_task_id and rj.celery_task_id != current_task_id)
            )

        return await _with_session(op)

    async def _update_render(
        *,
        status: str | None = None,
        progress: int | None = None,
        stage_message: str | None = None,
        error_message: str | None = None,
        output_key: str | None = None,
        srt_output_key: str | None = None,
        vtt_output_key: str | None = None,
        output_bytes: int | None = None,
        rendered_duration_seconds: float | None = None,
        output_width: int | None = None,
        output_height: int | None = None,
        filter_graph_summary: dict[str, Any] | None = None,
    ) -> None:
        async def op(db: AsyncSession):
            rj = await db.scalar(
                select(ProfessionalRenderJob).where(ProfessionalRenderJob.id == render_job_id)
            )
            if rj:
                if rj.celery_task_id and current_task_id and rj.celery_task_id != current_task_id:
                    return
                if status == "processing" and (rj.cancel_requested or rj.status == "cancelled"):
                    raise RuntimeError("Render cancelled by user.")
                if status is not None:
                    rj.status = status
                if progress is not None:
                    rj.progress = max(0, min(100, progress))
                if stage_message is not None:
                    rj.stage_message = stage_message
                if error_message is not None:
                    rj.error_message = error_message
                if output_key is not None:
                    rj.output_key = output_key
                if srt_output_key is not None:
                    rj.srt_output_key = srt_output_key
                if vtt_output_key is not None:
                    rj.vtt_output_key = vtt_output_key
                if output_bytes is not None:
                    rj.output_bytes = output_bytes
                if rendered_duration_seconds is not None:
                    rj.rendered_duration_seconds = rendered_duration_seconds
                if output_width is not None:
                    rj.output_width = output_width
                if output_height is not None:
                    rj.output_height = output_height
                if filter_graph_summary is not None:
                    rj.filter_graph_summary = filter_graph_summary

                if status == "completed":
                    proj = await db.scalar(select(Project).where(Project.id == rj.project_id))
                    if proj:
                        proj.status = "completed"

            if ai_job_id:
                aj = await db.scalar(select(AiProcessingJob).where(AiProcessingJob.id == ai_job_id))
                if aj:
                    if status is not None:
                        aj.status = "failed" if status == "cancelled" else status
                    if progress is not None:
                        aj.progress = progress
                    if stage_message is not None:
                        aj.stage_message = stage_message
                    if error_message is not None:
                        aj.error_message = error_message
                    if output_key is not None:
                        aj.output_key = output_key
            await db.commit()

        await _with_session(op)

    job = _run_worker_coro(_load_render())
    if not job:
        return {"error": "Render job not found"}

    if job["status"] == "completed":
        return {"status": "completed", "deduplicated": True, "output_key": job.get("output_key")}

    if job["cancel_requested"] or job["status"] == "cancelled":
        _run_worker_coro(
            _update_render(
                status="cancelled",
                progress=0,
                stage_message="Render cancelled before start",
            )
        )
        return {"status": "cancelled"}

    storage = StorageService()
    renderer = RenderEngineService()
    owner_id = job["owner_id"]
    payload = job["timeline_payload"]
    clips = list(payload.get("clips") or [])
    probed_sources = dict(payload.get("probed_sources") or {})
    subtitle_style = dict(payload.get("subtitle_style") or {})
    burn_subtitles = bool(payload.get("burn_subtitles", True))
    denoise = bool(payload.get("denoise", False))

    try:
        if asyncio.run(_is_cancelled()):
            asyncio.run(
                _update_render(
                    status="cancelled",
                    progress=0,
                    stage_message="Render cancelled by user",
                )
            )
            return {"status": "cancelled"}
        asyncio.run(
            _update_render(
                status="processing",
                progress=5,
                stage_message="Validating timeline clips and resolving storage paths...",
                error_message="",
            )
        )

        video_clips: list[dict[str, Any]] = []
        audio_clips: list[dict[str, Any]] = []
        caption_cues: list[dict[str, Any]] = []

        for clip in clips:
            kind = str(clip.get("kind") or "main")
            if kind in ("main", "broll") and clip.get("objectKey"):
                obj_key = str(clip["objectKey"])
                local_path = storage.resolve_local_path(obj_key)
                has_audio = bool((probed_sources.get(obj_key) or {}).get("has_audio", True))
                video_clips.append(
                    {
                        **clip,
                        "local_path": str(local_path),
                        "has_audio": has_audio,
                    }
                )
            elif kind in ("music", "voice", "sfx") and clip.get("objectKey"):
                obj_key = str(clip["objectKey"])
                local_path = storage.resolve_local_path(obj_key)
                audio_clips.append(
                    {
                        **clip,
                        "local_path": str(local_path),
                    }
                )
            elif kind == "captions" and str(clip.get("subtitleText") or "").strip():
                s_t = max(0.0, float(clip.get("startSec", 0.0)))
                d_t = max(0.2, float(clip.get("durationSec", 2.0)))
                caption_cues.append(
                    {
                        "start": s_t,
                        "end": round(s_t + d_t, 2),
                        "text": str(clip["subtitleText"]).strip(),
                    }
                )

        if not caption_cues and payload.get("fallback_caption_cues"):
            caption_cues = list(payload["fallback_caption_cues"])

        mp4_key = f"exports/{owner_id}/master_{render_job_id[:8]}.mp4"
        srt_key = (
            f"exports/{owner_id}/subtitles_{render_job_id[:8]}.srt"
            if caption_cues and job["subtitle_format"] in ("srt", "both")
            else None
        )
        vtt_key = (
            f"exports/{owner_id}/subtitles_{render_job_id[:8]}.vtt"
            if caption_cues and job["subtitle_format"] in ("vtt", "both")
            else None
        )

        mp4_path = storage.local_root / mp4_key
        srt_path = (storage.local_root / srt_key) if srt_key else None
        vtt_path = (storage.local_root / vtt_key) if vtt_key else None

        def on_progress(pct: int, msg: str):
            _run_worker_coro(_update_render(progress=pct, stage_message=msg))

        def check_cancel() -> bool:
            return _run_worker_coro(_is_cancelled())

        info = renderer.render_timeline_sync(
            video_clips=video_clips,
            audio_clips=audio_clips,
            caption_cues=caption_cues,
            subtitle_style=subtitle_style,
            output_mp4_path=mp4_path,
            output_srt_path=srt_path,
            output_vtt_path=vtt_path,
            aspect_ratio=job["aspect_ratio"],
            resolution=job["resolution"],
            fps=int(job["fps"]),
            burn_subtitles=burn_subtitles,
            denoise=denoise,
            on_progress=on_progress,
            is_cancelled=check_cancel,
        )

        asyncio.run(
            _update_render(
                status="completed",
                progress=100,
                stage_message="Master MP4 rendered and verified via FFprobe",
                output_key=mp4_key,
                srt_output_key=srt_key if (srt_path and srt_path.exists()) else None,
                vtt_output_key=vtt_key if (vtt_path and vtt_path.exists()) else None,
                output_bytes=int(info["output_bytes"]),
                rendered_duration_seconds=float(info["rendered_duration_seconds"]),
                output_width=int(info["output_width"]),
                output_height=int(info["output_height"]),
                filter_graph_summary=dict(info["filter_graph_summary"]),
            )
        )
        from app.services.credit_engine import CreditEngine
        asyncio.run(_with_session(lambda db: CreditEngine.settle_render_usage(db, render_job_id=render_job_id, success=True)))
        return {"status": "completed", "output_key": mp4_key, **info}
    except SoftTimeLimitExceeded:
        logger.error("step9e_render_video_task hit soft time limit for job %s", render_job_id)
        _run_worker_coro(
            _update_render(
                status="failed",
                progress=0,
                stage_message="FFmpeg render timed out",
                error_message="Render exceeded soft time limit.",
            )
        )
        from app.services.credit_engine import CreditEngine
        _run_worker_coro(_with_session(lambda db: CreditEngine.settle_render_usage(db, render_job_id=render_job_id, success=False, reason="Render exceeded soft time limit")))
        return {"error": "Render exceeded soft time limit."}
    except Exception as exc:
        cancelled_now = asyncio.run(_is_cancelled())
        if cancelled_now:
            asyncio.run(
                _update_render(
                    status="cancelled",
                    progress=0,
                    stage_message="Render safely cancelled",
                    error_message="Cancelled by user",
                )
            )
            from app.services.credit_engine import CreditEngine
            asyncio.run(_with_session(lambda db: CreditEngine.settle_render_usage(db, render_job_id=render_job_id, success=False, reason="Render cancelled by user")))
            return {"status": "cancelled"}
        asyncio.run(
            _update_render(
                status="failed",
                progress=0,
                stage_message="FFmpeg render failed",
                error_message=str(exc),
            )
        )
        from app.services.credit_engine import CreditEngine
        asyncio.run(_with_session(lambda db: CreditEngine.settle_render_usage(db, render_job_id=render_job_id, success=False, reason=str(exc))))
        return {"error": str(exc)}


@celery_app.task(name="media.process_uploaded_asset")
def process_uploaded_asset_task(asset_id: str) -> dict[str, Any]:
    """
    Post-upload background processing for 2 GB multipart assets:
    - Preserves original footage intact.
    - Runs FFprobe metadata extraction.
    - Generates JPEG thumbnail and 720p H.264/AAC editing proxy.
    - Updates MediaAsset and linked Project upload status in PostgreSQL.
    """
    import subprocess
    import tempfile
    from app.models.upload import MediaAsset

    async def _load_asset():
        async def op(db):
            row = await db.scalar(select(MediaAsset).where(MediaAsset.id == asset_id))
            if not row:
                return None
            row.processing_status = "processing"
            await db.commit()
            return {
                "id": row.id,
                "user_id": row.user_id,
                "project_id": row.project_id,
                "object_key": row.object_key,
                "filename": row.filename,
                "storage_driver": row.storage_driver,
            }
        return await _with_session(op)

    asset = asyncio.run(_load_asset())
    if not asset:
        return {"error": "MediaAsset not found"}

    storage = StorageService()
    ffmpeg = FFmpegService()

    async def _mark_failed(err_msg: str):
        async def op(db):
            row = await db.scalar(select(MediaAsset).where(MediaAsset.id == asset_id))
            if row:
                row.processing_status = "failed"
                row.processing_error = err_msg[:1000]
                await db.commit()
        await _with_session(op)

    try:
        with tempfile.TemporaryDirectory(prefix="gencut_asset_") as tmpdir:
            tmp = Path(tmpdir)
            src_path = storage.ensure_local_copy(asset["object_key"], tmp / asset["filename"])
            probed = asyncio.run(ffmpeg.probe_media(str(src_path)))
            if probed is None:
                asyncio.run(_mark_failed("FFprobe could not read a valid video stream."))
                return {"error": "Invalid video stream"}

            thumb_local = tmp / f"{asset['id']}.jpg"
            proxy_local = tmp / f"{asset['id']}_proxy.mp4"
            thumb_key = f"uploads/{asset['user_id']}/thumbnails/{asset['id']}.jpg"
            proxy_key = f"uploads/{asset['user_id']}/proxies/{asset['id']}_proxy.mp4"

            seek_sec = min(1.0, max(0.0, probed.duration_seconds * 0.25))
            subprocess.run(
                [
                    ffmpeg.ffmpeg_bin,
                    "-y",
                    "-v",
                    "error",
                    "-ss",
                    str(seek_sec),
                    "-i",
                    str(src_path),
                    "-frames:v",
                    "1",
                    "-vf",
                    "scale=480:-2",
                    str(thumb_local),
                ],
                check=False,
                timeout=60,
            )

            proxy_cmd = [
                ffmpeg.ffmpeg_bin,
                "-y",
                "-v",
                "error",
                "-i",
                str(src_path),
                "-vf",
                "scale='min(1280,iw)':-2,format=yuv420p",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "26",
            ]
            if probed.has_audio:
                proxy_cmd.extend(["-c:a", "aac", "-b:a", "128k"])
            else:
                proxy_cmd.append("-an")
            proxy_cmd.append(str(proxy_local))
            subprocess.run(proxy_cmd, check=False, timeout=300)

            saved_thumb = None
            saved_proxy = None
            if thumb_local.is_file() and thumb_local.stat().st_size > 0:
                storage.upload_derived_object(thumb_local, thumb_key, "image/jpeg")
                saved_thumb = thumb_key
            if proxy_local.is_file() and proxy_local.stat().st_size > 0:
                storage.upload_derived_object(proxy_local, proxy_key, "video/mp4")
                saved_proxy = proxy_key

            async def _save_ready():
                async def op(db):
                    row = await db.scalar(select(MediaAsset).where(MediaAsset.id == asset_id))
                    if not row:
                        return
                    row.duration_seconds = probed.duration_seconds
                    row.width = probed.width
                    row.height = probed.height
                    row.fps = probed.fps
                    row.codec = probed.codec
                    row.has_audio = probed.has_audio
                    row.audio_channels = probed.audio_channels
                    row.bitrate_kbps = probed.bitrate_kbps
                    row.thumbnail_key = saved_thumb
                    row.proxy_key = saved_proxy
                    row.processing_status = "ready"
                    row.processing_error = None

                    if row.project_id:
                        proj = await db.scalar(select(Project).where(Project.id == row.project_id))
                        if proj:
                            updated_raws = []
                            matched = False
                            for item in proj.raw_assets or []:
                                entry = dict(item)
                                if entry.get("object_key") == row.object_key:
                                    matched = True
                                    entry.update(
                                        {
                                            "duration_seconds": probed.duration_seconds,
                                            "width": probed.width,
                                            "height": probed.height,
                                            "fps": probed.fps,
                                            "codec": probed.codec,
                                            "thumbnail_key": saved_thumb,
                                            "proxy_key": saved_proxy,
                                            "processing_status": "ready",
                                        }
                                    )
                                updated_raws.append(entry)
                            if not matched and row.kind == "raw":
                                updated_raws.append(
                                    {
                                        "object_key": row.object_key,
                                        "filename": row.filename,
                                        "size_bytes": row.file_size_bytes,
                                        "duration_seconds": probed.duration_seconds,
                                        "width": probed.width,
                                        "height": probed.height,
                                        "fps": probed.fps,
                                        "codec": probed.codec,
                                        "thumbnail_key": saved_thumb,
                                        "proxy_key": saved_proxy,
                                        "processing_status": "ready",
                                    }
                                )
                            proj.raw_assets = updated_raws
                            if proj.status == "draft":
                                proj.status = "ready"
                    await db.commit()

                return await _with_session(op)

            asyncio.run(_save_ready())
            return {
                "asset_id": asset_id,
                "processing_status": "ready",
                "thumbnail_key": saved_thumb,
                "proxy_key": saved_proxy,
            }
    except Exception as exc:
        asyncio.run(_mark_failed(str(exc)))
        return {"error": str(exc)}
