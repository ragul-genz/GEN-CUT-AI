import os
import re
from dataclasses import dataclass
from pathlib import Path
from uuid import uuid4

from fastapi import UploadFile

from app.core.config import settings

ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".mov", ".webm", ".mkv", ".avi", ".m4v"}
ALLOWED_VIDEO_MIME_PREFIXES = ("video/",)
MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024  # 2 GB


class StorageNotConnectedError(RuntimeError):
    """Raised when cloud storage is selected without active credentials/connection."""


class FileValidationError(ValueError):
    """Raised when an uploaded media file fails type or size validation."""


@dataclass
class StoredUploadResult:
    object_key: str
    local_path: Path
    storage_driver: str
    bytes_written: int
    original_filename: str
    content_type: str


class StorageService:
    """Object storage adapter supporting local disk and cloud connection guards."""

    def __init__(self) -> None:
        self.driver = settings.STORAGE_DRIVER.lower().strip()
        self.bucket = settings.S3_BUCKET_NAME
        self.local_root = Path(settings.STORAGE_LOCAL_DIR).resolve()

    def is_connected(self) -> tuple[bool, str]:
        if self.driver == "local":
            self.local_root.mkdir(parents=True, exist_ok=True)
            return True, f"Local volume active ({self.local_root})"
        return (
            False,
            f"Cloud storage driver '{self.driver}' is not connected. Configure S3/R2 credentials or use local storage.",
        )

    def _sanitize_filename(self, filename: str) -> str:
        base = os.path.basename(filename or "video.mp4")
        cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base)
        return cleaned[:120] or "video.mp4"

    def validate_video_upload(self, file: UploadFile) -> str:
        filename = self._sanitize_filename(file.filename or "")
        ext = Path(filename).suffix.lower()
        if ext not in ALLOWED_VIDEO_EXTENSIONS:
            raise FileValidationError(
                f"Unsupported file extension '{ext or 'none'}'. Allowed: {', '.join(sorted(ALLOWED_VIDEO_EXTENSIONS))}."
            )
        content_type = (file.content_type or "").lower()
        if content_type and not content_type.startswith(ALLOWED_VIDEO_MIME_PREFIXES):
            raise FileValidationError(
                f"Invalid MIME type '{content_type}'. Only video files are permitted."
            )
        return filename

    async def save_upload(
        self,
        user_id: str,
        kind: str,
        file: UploadFile,
    ) -> StoredUploadResult:
        connected, reason = self.is_connected()
        if not connected:
            raise StorageNotConnectedError(reason)

        safe_name = self.validate_video_upload(file)
        safe_kind = "reference" if kind == "reference" else "raw"
        unique_name = f"{uuid4().hex[:12]}_{safe_name}"
        object_key = f"uploads/{user_id}/{safe_kind}/{unique_name}"
        dest_path = (self.local_root / object_key).resolve()
        if not str(dest_path).startswith(str(self.local_root)):
            raise FileValidationError("Invalid storage path.")

        dest_path.parent.mkdir(parents=True, exist_ok=True)

        total_bytes = 0
        try:
            with dest_path.open("wb") as out:
                while chunk := await file.read(1024 * 1024):
                    total_bytes += len(chunk)
                    if total_bytes > MAX_UPLOAD_BYTES:
                        raise FileValidationError("File exceeds maximum 2 GB upload limit.")
                    out.write(chunk)
        except Exception:
            if dest_path.exists():
                dest_path.unlink(missing_ok=True)
            raise

        if total_bytes == 0:
            dest_path.unlink(missing_ok=True)
            raise FileValidationError("Uploaded file is empty (0 bytes).")

        return StoredUploadResult(
            object_key=object_key,
            local_path=dest_path,
            storage_driver=self.driver,
            bytes_written=total_bytes,
            original_filename=safe_name,
            content_type=file.content_type or "video/mp4",
        )

    def resolve_local_path(self, object_key: str) -> Path:
        connected, reason = self.is_connected()
        if not connected:
            raise StorageNotConnectedError(reason)
        if not object_key or "\x00" in object_key or "\\" in object_key or ".." in object_key.split("/"):
            raise FileValidationError("Invalid storage object key.")
        candidate = (self.local_root / object_key).resolve()
        if not candidate.is_relative_to(self.local_root) or not candidate.is_file():
            raise FileNotFoundError(f"Stored object not found: {object_key}")
        return candidate

    def delete_object(self, object_key: str, user_id: str) -> bool:
        expected_prefix = f"uploads/{user_id}/"
        if not object_key.startswith(expected_prefix):
            return False
        try:
            target = self.resolve_local_path(object_key)
            target.unlink(missing_ok=True)
            return True
        except (FileNotFoundError, StorageNotConnectedError, FileValidationError):
            return False
