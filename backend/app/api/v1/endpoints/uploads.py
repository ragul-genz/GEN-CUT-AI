import math
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, File, Header, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import FileResponse
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import AuthenticatedUser, SESSION_COOKIE_NAME, get_current_user
from app.db.session import get_db
from app.models.project import Project
from app.models.upload import MediaAsset, MultipartUploadSession
from app.schemas.upload import (
    AnalyzeReferenceRequest,
    MediaAssetListItem,
    MediaAssetListResponse,
    MediaMetadataSchema,
    MultipartCompleteRequest,
    MultipartCompleteResponse,
    MultipartInitRequest,
    MultipartInitResponse,
    MultipartPartUrlResponse,
    MultipartSessionStatusResponse,
    ReferenceAnalysisResponse,
    StorageStatusResponse,
    UploadedMediaResponse,
)
from app.services.ffmpeg_service import FFmpegService
from app.services.storage_service import (
    FileValidationError,
    StorageNotConnectedError,
    StorageService,
)

router = APIRouter()


def _infer_aspect_ratio(width: int, height: int) -> str:
    if width <= 0 or height <= 0:
        return "16:9"
    ratio = width / height
    if ratio < 0.7:
        return "9:16"
    if ratio < 0.9:
        return "4:5"
    if ratio < 1.15:
        return "1:1"
    return "16:9"


@router.get("/storage-status", response_model=StorageStatusResponse)
async def get_storage_status(
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> StorageStatusResponse:
    """Report active storage driver and connection readiness."""
    storage = StorageService()
    connected, detail = storage.is_connected()
    return StorageStatusResponse(connected=connected, driver=storage.driver, detail=detail)


@router.get("/media", response_model=MediaAssetListResponse)
async def list_uploaded_media(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MediaAssetListResponse:
    """List persisted user media assets with project associations and video metadata."""
    storage = StorageService()
    ffmpeg = FFmpegService()

    try:
        stored_items = storage.list_user_objects(current_user.user_id)
    except StorageNotConnectedError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    stmt = select(Project).where(Project.owner_id == current_user.user_id)
    projects = (await db.execute(stmt)).scalars().all()

    assoc_map: dict[str, tuple[str, str, dict | None]] = {}
    for proj in projects:
        for raw in proj.raw_assets or []:
            key = str(raw.get("object_key") or "")
            if key:
                assoc_map[key] = (proj.id, proj.title, raw)
        if isinstance(proj.reference_asset, dict):
            ref_key = str(proj.reference_asset.get("object_key") or "")
            if ref_key:
                assoc_map[ref_key] = (proj.id, proj.title, proj.reference_asset)

    response_items: list[MediaAssetListItem] = []
    for entry in stored_items:
        obj_key = entry["object_key"]
        proj_id, proj_title, cached = assoc_map.get(obj_key, (None, None, None))
        metadata_schema: MediaMetadataSchema | None = None

        if isinstance(cached, dict) and cached.get("width") and cached.get("height"):
            metadata_schema = MediaMetadataSchema(
                duration_seconds=float(cached.get("duration_seconds") or 0.0),
                width=int(cached.get("width") or 0),
                height=int(cached.get("height") or 0),
                fps=float(cached.get("fps") or 30.0),
                codec=str(cached.get("codec") or "h264"),
                has_audio=bool(cached.get("has_audio", True)),
                audio_channels=int(cached.get("audio_channels") or 2),
                bitrate_kbps=int(cached.get("bitrate_kbps") or 0),
            )
        elif len(response_items) < 25:
            probed = await ffmpeg.probe_media(entry["storage_path"])
            if probed is not None:
                metadata_schema = MediaMetadataSchema(
                    duration_seconds=probed.duration_seconds,
                    width=probed.width,
                    height=probed.height,
                    fps=probed.fps,
                    codec=probed.codec,
                    has_audio=probed.has_audio,
                    audio_channels=probed.audio_channels,
                    bitrate_kbps=probed.bitrate_kbps,
                )

        response_items.append(
            MediaAssetListItem(
                object_key=obj_key,
                filename=entry["filename"],
                kind=entry["kind"],
                bytes_written=entry["bytes_written"],
                storage_driver=entry["storage_driver"],
                storage_path=entry["storage_path"],
                project_id=proj_id,
                project_title=proj_title,
                metadata=metadata_schema,
                modified_at=entry["modified_at"],
            )
        )

    return MediaAssetListResponse(items=response_items, total=len(response_items))


@router.post("/multipart/init", response_model=MultipartInitResponse, status_code=status.HTTP_201_CREATED)
async def init_multipart_upload(
    payload: MultipartInitRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MultipartInitResponse:
    """
    Authorize a 2 GB multipart upload (16 MB initial chunks) and initialize Cloudflare R2
    or local staging without routing file bytes through FastAPI.
    """
    storage = StorageService()
    try:
        safe_name = storage.validate_upload_metadata(
            payload.filename,
            payload.content_type,
            payload.file_size_bytes,
        )
    except FileValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if payload.project_id:
        proj = await db.scalar(
            select(Project).where(
                Project.id == payload.project_id,
                Project.owner_id == current_user.user_id,
            )
        )
        if not proj:
            raise HTTPException(status_code=404, detail="Project not found or access denied.")

    chunk_size = max(5 * 1024 * 1024, settings.UPLOAD_CHUNK_SIZE_BYTES)
    total_parts = max(1, math.ceil(payload.file_size_bytes / chunk_size))
    kind = "reference" if payload.kind == "reference" else "raw"
    object_key = storage.build_object_key(current_user.user_id, kind, safe_name)

    session = MultipartUploadSession(
        user_id=current_user.user_id,
        project_id=payload.project_id,
        object_key=object_key,
        upload_id="pending",
        storage_driver=storage.driver,
        kind=kind,
        filename=safe_name,
        content_type=payload.content_type or "video/mp4",
        file_size_bytes=payload.file_size_bytes,
        chunk_size_bytes=chunk_size,
        total_parts=total_parts,
        sha256_expected=payload.sha256_expected,
        uploaded_parts=[],
        status="initiated",
    )
    db.add(session)
    await db.flush()

    try:
        upload_id = storage.initiate_multipart(object_key, session.content_type, session.id)
    except StorageNotConnectedError as exc:
        await db.rollback()
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    session.upload_id = upload_id
    await db.commit()
    await db.refresh(session)

    return MultipartInitResponse(
        session_id=session.id,
        upload_id=session.upload_id,
        object_key=session.object_key,
        storage_driver=session.storage_driver,
        chunk_size_bytes=session.chunk_size_bytes,
        total_parts=session.total_parts,
    )


@router.get("/multipart/{session_id}", response_model=MultipartSessionStatusResponse)
async def get_multipart_session(
    session_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MultipartSessionStatusResponse:
    """Return multipart session state and uploaded parts for pause/resume."""
    session = await db.scalar(
        select(MultipartUploadSession).where(
            MultipartUploadSession.id == session_id,
            MultipartUploadSession.user_id == current_user.user_id,
        )
    )
    if not session:
        raise HTTPException(status_code=404, detail="Upload session not found.")
    return MultipartSessionStatusResponse(
        session_id=session.id,
        object_key=session.object_key,
        status=session.status,
        storage_driver=session.storage_driver,
        file_size_bytes=session.file_size_bytes,
        chunk_size_bytes=session.chunk_size_bytes,
        total_parts=session.total_parts,
        uploaded_parts=list(session.uploaded_parts or []),
    )


@router.get("/multipart/{session_id}/part-url", response_model=MultipartPartUrlResponse)
async def get_multipart_part_url(
    session_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    part_number: int = Query(..., ge=1, le=10000),
) -> MultipartPartUrlResponse:
    """Generate a direct Cloudflare R2 presigned PUT URL (or local staging URL in dev)."""
    session = await db.scalar(
        select(MultipartUploadSession).where(
            MultipartUploadSession.id == session_id,
            MultipartUploadSession.user_id == current_user.user_id,
        )
    )
    if not session:
        raise HTTPException(status_code=404, detail="Upload session not found.")
    if session.status in ("completed", "aborted"):
        raise HTTPException(status_code=400, detail=f"Upload session is already '{session.status}'.")
    if part_number > session.total_parts:
        raise HTTPException(status_code=400, detail="part_number exceeds total_parts.")

    storage = StorageService()
    if storage.is_r2_active():
        url = storage.get_presigned_part_url(session.object_key, session.upload_id, part_number)
        return MultipartPartUrlResponse(
            part_number=part_number,
            url=url,
            method="PUT",
            direct_to_r2=True,
            expires_in=3600,
        )

    return MultipartPartUrlResponse(
        part_number=part_number,
        url=f"{settings.API_V1_PREFIX}/uploads/multipart/{session.id}/part/{part_number}",
        method="PUT",
        direct_to_r2=False,
        expires_in=3600,
    )


@router.put("/multipart/{session_id}/part/{part_number}")
async def upload_local_multipart_chunk(
    session_id: str,
    part_number: int,
    request: Request,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, object]:
    """Local dev chunk receiver when STORAGE_DRIVER=local (disabled when R2 is active)."""
    storage = StorageService()
    if storage.is_r2_active():
        raise HTTPException(status_code=400, detail="Direct R2 presigned URL must be used in R2 mode.")

    session = await db.scalar(
        select(MultipartUploadSession).where(
            MultipartUploadSession.id == session_id,
            MultipartUploadSession.user_id == current_user.user_id,
        )
    )
    if not session:
        raise HTTPException(status_code=404, detail="Upload session not found.")
    if session.status in ("completed", "aborted"):
        raise HTTPException(status_code=400, detail=f"Upload session is '{session.status}'.")
    if part_number < 1 or part_number > session.total_parts:
        raise HTTPException(status_code=400, detail="Invalid part_number.")

    chunk_bytes = await request.body()
    if not chunk_bytes or len(chunk_bytes) > session.chunk_size_bytes + 1024 * 1024:
        raise HTTPException(status_code=400, detail="Invalid chunk size.")

    etag = storage.save_local_part(session.id, part_number, chunk_bytes)

    # Re-read and lock session row after disk write to prevent concurrent chunk JSON overwrites
    locked_session = await db.scalar(
        select(MultipartUploadSession)
        .where(MultipartUploadSession.id == session_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    assert locked_session is not None
    existing = [p for p in (locked_session.uploaded_parts or []) if int(p.get("part_number", 0)) != part_number]
    existing.append({"part_number": part_number, "etag": etag, "size_bytes": len(chunk_bytes)})
    locked_session.uploaded_parts = existing
    locked_session.status = "uploading"
    await db.commit()
    return {"part_number": part_number, "etag": etag, "size_bytes": len(chunk_bytes)}


@router.post("/multipart/{session_id}/complete", response_model=MultipartCompleteResponse)
async def complete_multipart_upload(
    session_id: str,
    payload: MultipartCompleteRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MultipartCompleteResponse:
    """Verify integrity, complete R2/local multipart upload, save MediaAsset, and trigger Celery processing."""
    session = await db.scalar(
        select(MultipartUploadSession).where(
            MultipartUploadSession.id == session_id,
            MultipartUploadSession.user_id == current_user.user_id,
        )
    )
    if not session:
        raise HTTPException(status_code=404, detail="Upload session not found.")
    if session.status == "aborted":
        raise HTTPException(status_code=400, detail="Cannot complete an aborted upload.")

    storage = StorageService()
    try:
        etag = storage.complete_multipart(
            object_key=session.object_key,
            upload_id=session.upload_id,
            session_id=session.id,
            parts=[p.model_dump() for p in payload.parts],
            expected_size_bytes=session.file_size_bytes,
        )
    except FileValidationError as exc:
        session.status = "failed"
        await db.commit()
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    meta_schema: MediaMetadataSchema | None = None
    if not storage.is_r2_active():
        probed = await FFmpegService().probe_media(str(storage.resolve_local_path(session.object_key)))
        if probed is None:
            storage.delete_object(session.object_key, current_user.user_id)
            session.status = "failed"
            await db.commit()
            raise HTTPException(status_code=422, detail="Assembled file is not a valid readable video stream.")
        meta_schema = MediaMetadataSchema(
            duration_seconds=probed.duration_seconds,
            width=probed.width,
            height=probed.height,
            fps=probed.fps,
            codec=probed.codec,
            has_audio=probed.has_audio,
            audio_channels=probed.audio_channels,
            bitrate_kbps=probed.bitrate_kbps,
        )

    asset = MediaAsset(
        user_id=current_user.user_id,
        project_id=session.project_id,
        object_key=session.object_key,
        storage_driver=session.storage_driver,
        kind=session.kind,
        filename=session.filename,
        content_type=session.content_type,
        file_size_bytes=session.file_size_bytes,
        etag=etag,
        sha256=session.sha256_expected,
        duration_seconds=meta_schema.duration_seconds if meta_schema else 0.0,
        width=meta_schema.width if meta_schema else 0,
        height=meta_schema.height if meta_schema else 0,
        fps=meta_schema.fps if meta_schema else 30.0,
        codec=meta_schema.codec if meta_schema else "",
        has_audio=meta_schema.has_audio if meta_schema else True,
        audio_channels=meta_schema.audio_channels if meta_schema else 2,
        bitrate_kbps=meta_schema.bitrate_kbps if meta_schema else 0,
        processing_status="queued",
    )
    db.add(asset)
    await db.flush()

    session.status = "completed"
    session.asset_id = asset.id
    session.uploaded_parts = [p.model_dump() for p in payload.parts]
    await db.commit()
    await db.refresh(asset)

    from app.workers.tasks.video_tasks import process_uploaded_asset_task
    task_res = process_uploaded_asset_task.delay(asset.id)
    asset.celery_task_id = task_res.id
    await db.commit()

    return MultipartCompleteResponse(
        asset_id=asset.id,
        object_key=asset.object_key,
        filename=asset.filename,
        file_size_bytes=asset.file_size_bytes,
        storage_driver=asset.storage_driver,
        kind=asset.kind,
        processing_status=asset.processing_status,
        celery_task_id=asset.celery_task_id,
        metadata=meta_schema,
    )


@router.post("/multipart/{session_id}/abort")
async def abort_multipart_upload(
    session_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, object]:
    """Cancel an active multipart upload and clean up R2/local staging parts."""
    session = await db.scalar(
        select(MultipartUploadSession).where(
            MultipartUploadSession.id == session_id,
            MultipartUploadSession.user_id == current_user.user_id,
        )
    )
    if not session:
        raise HTTPException(status_code=404, detail="Upload session not found.")

    StorageService().abort_multipart(session.object_key, session.upload_id, session.id)
    session.status = "aborted"
    await db.commit()
    return {"aborted": True, "session_id": session.id}


@router.post("/media", response_model=UploadedMediaResponse, status_code=status.HTTP_201_CREATED)
async def upload_media_file(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    file: UploadFile = File(...),
    kind: str = Query(default="raw", pattern="^(raw|reference)$"),
) -> UploadedMediaResponse:
    """Validate and persist real uploaded video bytes to configured storage, then inspect with FFprobe."""
    storage = StorageService()
    ffmpeg = FFmpegService()

    try:
        stored = await storage.save_upload(current_user.user_id, kind, file)
    except StorageNotConnectedError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except FileValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    probed = await ffmpeg.probe_media(str(stored.local_path))
    if probed is None:
        storage.delete_object(stored.object_key, current_user.user_id)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Uploaded file is not a valid readable video stream.",
        )

    return UploadedMediaResponse(
        object_key=stored.object_key,
        filename=stored.original_filename,
        content_type=stored.content_type,
        bytes_written=stored.bytes_written,
        storage_driver=stored.storage_driver,
        kind=kind,
        metadata=MediaMetadataSchema(
            duration_seconds=probed.duration_seconds,
            width=probed.width,
            height=probed.height,
            fps=probed.fps,
            codec=probed.codec,
            has_audio=probed.has_audio,
            audio_channels=probed.audio_channels,
            bitrate_kbps=probed.bitrate_kbps,
        ),
    )


@router.delete("/media")
async def remove_uploaded_media(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    object_key: str = Query(..., min_length=5),
) -> dict[str, bool]:
    """Delete an uploaded media file belonging to the current user."""
    storage = StorageService()
    deleted = storage.delete_object(object_key, current_user.user_id)
    return {"deleted": deleted}


@router.get("/media/file")
async def stream_uploaded_media(
    db: Annotated[AsyncSession, Depends(get_db)],
    object_key: str = Query(..., min_length=5),
    token: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
    session_cookie: str | None = Cookie(default=None, alias=SESSION_COOKIE_NAME),
) -> FileResponse:
    """Stream an owned uploaded media file for browser HTML5 video/audio playback."""
    raw_token = token
    if not raw_token and authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization.split(" ", 1)[1].strip()
    if not raw_token:
        raw_token = session_cookie
    if not raw_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    try:
        payload = jwt.decode(raw_token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        if payload.get("type") != "access":
            raise ValueError("Invalid token type")
        user_id = str(payload.get("sub") or "")
        if not user_id:
            raise ValueError("Missing subject")
    except (JWTError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token.") from exc

    from app.models.user import User

    user = await db.scalar(select(User).where(User.id == user_id))
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User inactive or not found.")

    if not (
        object_key.startswith(f"uploads/{user_id}/")
        or object_key.startswith(f"exports/{user_id}/")
        or object_key.startswith("broll/")
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Unauthorized object key.")

    storage = StorageService()
    try:
        local_path = storage.resolve_local_path(object_key)
    except FileValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except (StorageNotConnectedError, FileNotFoundError) as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    return FileResponse(path=local_path)


@router.post("/analyze-reference", response_model=ReferenceAnalysisResponse)
async def analyze_reference_video(
    payload: AnalyzeReferenceRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> ReferenceAnalysisResponse:
    """Inspect a stored reference video with FFprobe and derive structural edit specs."""
    if not payload.object_key.startswith(f"uploads/{current_user.user_id}/"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Unauthorized object key.")

    storage = StorageService()
    ffmpeg = FFmpegService()

    try:
        file_path = storage.resolve_local_path(payload.object_key)
    except StorageNotConnectedError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    meta = await ffmpeg.probe_media(str(file_path))
    if meta is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="FFprobe could not inspect the reference video stream.",
        )

    ratio = _infer_aspect_ratio(meta.width, meta.height)
    pacing = (
        "High-Energy Shortform"
        if ratio in ("9:16", "4:5") or meta.duration_seconds <= 60
        else "Narrative Longform"
    )
    style = "Reels" if ratio == "9:16" else "Cinematic" if meta.fps <= 25 else "YouTube"

    return ReferenceAnalysisResponse(
        object_key=payload.object_key,
        aspect_ratio=ratio,
        resolution=f"{meta.width}x{meta.height}",
        fps=meta.fps,
        duration_seconds=meta.duration_seconds,
        codec=meta.codec,
        has_audio=meta.has_audio,
        pacing_profile=pacing,
        recommended_style=style,
        notes=[
            f"Inspected via FFprobe ({meta.codec}, {meta.width}x{meta.height} @ {meta.fps} fps).",
            f"Audio track: {'Detected (' + str(meta.audio_channels) + ' ch)' if meta.has_audio else 'Silent / No audio stream'}.",
            f"Recommended output aspect ratio: {ratio} ({pacing}).",
        ],
    )
