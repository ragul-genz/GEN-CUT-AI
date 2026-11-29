from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, File, Header, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from jose import JWTError, jwt

from app.core.config import settings
from app.core.security import AuthenticatedUser, SESSION_COOKIE_NAME, get_current_user
from app.schemas.upload import (
    AnalyzeReferenceRequest,
    MediaMetadataSchema,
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
        user_id = str(payload.get("sub") or "")
        if not user_id:
            raise ValueError("Missing subject")
    except (JWTError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token.") from exc

    if not (
        object_key.startswith(f"uploads/{user_id}/")
        or object_key.startswith(f"exports/{user_id}/")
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
