import hashlib
import os
import re
import shutil
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from uuid import uuid4

import boto3
from botocore.client import Config as BotoConfig
from fastapi import UploadFile

from app.core.config import settings

ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".mov", ".webm", ".mkv", ".avi", ".m4v"}
ALLOWED_VIDEO_MIME_PREFIXES = ("video/",)
MAX_UPLOAD_BYTES = settings.MAX_UPLOAD_BYTES  # 2 GB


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
        self.bucket = (settings.R2_BUCKET_NAME or settings.S3_BUCKET_NAME).strip()
        self.local_root = Path(settings.STORAGE_LOCAL_DIR).resolve()
        self.r2_endpoint = (
            settings.R2_ENDPOINT_URL.strip()
            or (f"https://{settings.R2_ACCOUNT_ID.strip()}.r2.cloudflarestorage.com" if settings.R2_ACCOUNT_ID.strip() else "")
        )

    def is_r2_active(self) -> bool:
        return bool(
            self.driver in ("r2", "s3")
            and self.r2_endpoint
            and settings.R2_ACCESS_KEY_ID.strip()
            and settings.R2_SECRET_ACCESS_KEY.strip()
            and self.bucket
        )

    def _r2_client(self):
        if not self.is_r2_active():
            raise StorageNotConnectedError("Cloudflare R2 credentials are not configured.")
        return boto3.client(
            "s3",
            endpoint_url=self.r2_endpoint,
            aws_access_key_id=settings.R2_ACCESS_KEY_ID.strip(),
            aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY.strip(),
            region_name="auto",
            config=BotoConfig(signature_version="s3v4"),
        )

    def is_connected(self) -> tuple[bool, str]:
        if self.driver == "local":
            self.local_root.mkdir(parents=True, exist_ok=True)
            return True, f"Local volume active ({self.local_root})"
        if self.is_r2_active():
            return True, f"Cloudflare R2 active ({self.bucket})"
        return (
            False,
            f"Cloud storage driver '{self.driver}' is not connected. Configure R2_ENDPOINT_URL, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME.",
        )

    def _sanitize_filename(self, filename: str) -> str:
        base = os.path.basename(filename or "video.mp4")
        cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base)
        return cleaned[:120] or "video.mp4"

    def validate_upload_metadata(
        self,
        filename: str,
        content_type: str | None,
        file_size_bytes: int,
    ) -> str:
        safe_name = self._sanitize_filename(filename)
        ext = Path(safe_name).suffix.lower()
        if ext not in ALLOWED_VIDEO_EXTENSIONS:
            raise FileValidationError(
                f"Unsupported file extension '{ext or 'none'}'. Allowed: {', '.join(sorted(ALLOWED_VIDEO_EXTENSIONS))}."
            )
        ctype = (content_type or "").lower().strip()
        if ctype and not ctype.startswith(ALLOWED_VIDEO_MIME_PREFIXES):
            raise FileValidationError(
                f"Invalid MIME type '{ctype}'. Only video files are permitted."
            )
        if file_size_bytes <= 0:
            raise FileValidationError("File size must be greater than 0 bytes.")
        if file_size_bytes > MAX_UPLOAD_BYTES:
            raise FileValidationError("File exceeds maximum 2 GB (2,147,483,648 bytes) upload limit.")
        return safe_name

    def build_object_key(self, user_id: str, kind: str, safe_name: str) -> str:
        safe_kind = "reference" if kind == "reference" else "raw"
        unique_name = f"{uuid4().hex[:12]}_{safe_name}"
        return f"uploads/{user_id}/{safe_kind}/{unique_name}"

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

    def list_user_objects(self, user_id: str) -> list[dict[str, Any]]:
        """List stored raw and reference video files owned by the user."""
        connected, reason = self.is_connected()
        if not connected:
            raise StorageNotConnectedError(reason)

        user_root = (self.local_root / "uploads" / user_id).resolve()
        if not user_root.is_relative_to(self.local_root) or not user_root.exists():
            return []

        items: list[dict[str, Any]] = []
        for kind in ("raw", "reference"):
            kind_dir = user_root / kind
            if not kind_dir.is_dir():
                continue
            for file_path in kind_dir.iterdir():
                if not file_path.is_file():
                    continue
                stat = file_path.stat()
                object_key = f"uploads/{user_id}/{kind}/{file_path.name}"
                # Stored names use "<12-hex>_<original>" prefix; strip prefix for display
                display_name = (
                    file_path.name.split("_", 1)[1]
                    if len(file_path.name) > 13 and file_path.name[12] == "_"
                    else file_path.name
                )
                items.append(
                    {
                        "object_key": object_key,
                        "filename": display_name,
                        "kind": kind,
                        "bytes_written": stat.st_size,
                        "storage_driver": self.driver,
                        "storage_path": str(file_path.resolve()),
                        "modified_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
                        "_mtime": stat.st_mtime,
                    }
                )

        items.sort(key=lambda entry: entry["_mtime"], reverse=True)
        for entry in items:
            entry.pop("_mtime", None)
        return items

    def initiate_multipart(self, object_key: str, content_type: str, session_id: str) -> str:
        """Create a multipart upload session on Cloudflare R2 or local staging."""
        connected, reason = self.is_connected()
        if not connected:
            raise StorageNotConnectedError(reason)
        if self.is_r2_active():
            client = self._r2_client()
            resp = client.create_multipart_upload(
                Bucket=self.bucket,
                Key=object_key,
                ContentType=content_type or "video/mp4",
            )
            return str(resp["UploadId"])
        staging_dir = (self.local_root / ".multipart" / session_id).resolve()
        staging_dir.mkdir(parents=True, exist_ok=True)
        return f"local_{session_id}"

    def get_presigned_part_url(
        self,
        object_key: str,
        upload_id: str,
        part_number: int,
        expires_in: int = 3600,
    ) -> str:
        client = self._r2_client()
        return str(
            client.generate_presigned_url(
                ClientMethod="upload_part",
                Params={
                    "Bucket": self.bucket,
                    "Key": object_key,
                    "UploadId": upload_id,
                    "PartNumber": part_number,
                },
                ExpiresIn=expires_in,
            )
        )

    def save_local_part(self, session_id: str, part_number: int, data: bytes) -> str:
        staging_dir = (self.local_root / ".multipart" / session_id).resolve()
        staging_dir.mkdir(parents=True, exist_ok=True)
        part_file = staging_dir / f"part_{part_number:06d}"
        part_file.write_bytes(data)
        return hashlib.md5(data).hexdigest()

    def complete_multipart(
        self,
        *,
        object_key: str,
        upload_id: str,
        session_id: str,
        parts: list[dict[str, Any]],
        expected_size_bytes: int,
    ) -> str:
        """Finalize multipart upload and verify exact byte integrity."""
        sorted_parts = sorted(parts, key=lambda p: int(p["part_number"]))
        if self.is_r2_active():
            client = self._r2_client()
            resp = client.complete_multipart_upload(
                Bucket=self.bucket,
                Key=object_key,
                UploadId=upload_id,
                MultipartUpload={
                    "Parts": [
                        {"PartNumber": int(p["part_number"]), "ETag": str(p["etag"])}
                        for p in sorted_parts
                    ]
                },
            )
            head = client.head_object(Bucket=self.bucket, Key=object_key)
            actual_size = int(head.get("ContentLength", 0))
            if actual_size != expected_size_bytes:
                raise FileValidationError(
                    f"Upload integrity mismatch: expected {expected_size_bytes} bytes, got {actual_size} bytes."
                )
            return str(resp.get("ETag") or head.get("ETag") or "").strip('"')

        staging_dir = (self.local_root / ".multipart" / session_id).resolve()
        dest_path = (self.local_root / object_key).resolve()
        if not dest_path.is_relative_to(self.local_root):
            raise FileValidationError("Invalid storage object path.")
        dest_path.parent.mkdir(parents=True, exist_ok=True)

        total_written = 0
        md5_hasher = hashlib.md5()
        with dest_path.open("wb") as out:
            for part in sorted_parts:
                part_num = int(part["part_number"])
                part_path = staging_dir / f"part_{part_num:06d}"
                if not part_path.is_file():
                    raise FileValidationError(f"Missing uploaded chunk part {part_num}.")
                chunk = part_path.read_bytes()
                total_written += len(chunk)
                md5_hasher.update(chunk)
                out.write(chunk)

        if total_written != expected_size_bytes:
            dest_path.unlink(missing_ok=True)
            raise FileValidationError(
                f"Upload integrity mismatch: expected {expected_size_bytes} bytes, assembled {total_written} bytes."
            )
        shutil.rmtree(staging_dir, ignore_errors=True)
        return md5_hasher.hexdigest()

    def abort_multipart(self, object_key: str, upload_id: str, session_id: str) -> None:
        if self.is_r2_active():
            try:
                self._r2_client().abort_multipart_upload(
                    Bucket=self.bucket,
                    Key=object_key,
                    UploadId=upload_id,
                )
            except Exception:
                pass
        staging_dir = (self.local_root / ".multipart" / session_id).resolve()
        shutil.rmtree(staging_dir, ignore_errors=True)

    def ensure_local_copy(self, object_key: str, temp_dest: Path) -> Path:
        """Return local file path or download from R2 into temp_dest without altering original."""
        if not self.is_r2_active():
            return self.resolve_local_path(object_key)
        temp_dest.parent.mkdir(parents=True, exist_ok=True)
        self._r2_client().download_file(self.bucket, object_key, str(temp_dest))
        return temp_dest

    def upload_derived_object(self, local_path: Path, object_key: str, content_type: str) -> None:
        """Store derived thumbnail or proxy in R2 or local volume."""
        if self.is_r2_active():
            self._r2_client().upload_file(
                str(local_path),
                self.bucket,
                object_key,
                ExtraArgs={"ContentType": content_type},
            )
            return
        dest = (self.local_root / object_key).resolve()
        if dest != local_path.resolve():
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(local_path, dest)
