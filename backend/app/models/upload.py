from typing import Any

from sqlalchemy import BigInteger, Boolean, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDTimestampMixin


class MultipartUploadSession(Base, UUIDTimestampMixin):
    """Tracks 2 GB chunked multipart uploads (Cloudflare R2 S3-compatible or local staging)."""

    __tablename__ = "multipart_upload_sessions"

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    project_id: Mapped[str | None] = mapped_column(
        ForeignKey("projects.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    object_key: Mapped[str] = mapped_column(String(512), unique=True, index=True, nullable=False)
    upload_id: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_driver: Mapped[str] = mapped_column(String(32), default="local", nullable=False)
    kind: Mapped[str] = mapped_column(String(32), default="raw", nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(128), default="video/mp4", nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    chunk_size_bytes: Mapped[int] = mapped_column(Integer, default=16 * 1024 * 1024, nullable=False)
    total_parts: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256_expected: Mapped[str | None] = mapped_column(String(128), nullable=True)
    uploaded_parts: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="initiated", index=True, nullable=False)
    asset_id: Mapped[str | None] = mapped_column(String(64), nullable=True)


class MediaAsset(Base, UUIDTimestampMixin):
    """Persisted media asset metadata, FFprobe telemetry, thumbnail, and proxy keys."""

    __tablename__ = "media_assets"

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    project_id: Mapped[str | None] = mapped_column(
        ForeignKey("projects.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    object_key: Mapped[str] = mapped_column(String(512), unique=True, index=True, nullable=False)
    storage_driver: Mapped[str] = mapped_column(String(32), default="local", nullable=False)
    kind: Mapped[str] = mapped_column(String(32), default="raw", nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(128), default="video/mp4", nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    etag: Mapped[str | None] = mapped_column(String(128), nullable=True)
    sha256: Mapped[str | None] = mapped_column(String(128), nullable=True)
    duration_seconds: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    width: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    height: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    fps: Mapped[float] = mapped_column(Float, default=30.0, nullable=False)
    codec: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    has_audio: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    audio_channels: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    bitrate_kbps: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    thumbnail_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    proxy_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    processing_status: Mapped[str] = mapped_column(String(32), default="queued", index=True, nullable=False)
    processing_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    celery_task_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
