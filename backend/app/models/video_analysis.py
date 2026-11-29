from typing import Any

from sqlalchemy import JSON, BigInteger, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDTimestampMixin


class VideoAnalysis(Base, UUIDTimestampMixin):
    """
    Persisted Step 9B video analysis results produced by FFmpeg, FFprobe,
    OpenCV, and PySceneDetect via background Celery workers.
    """

    __tablename__ = "video_analyses"

    owner_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    project_id: Mapped[str | None] = mapped_column(
        ForeignKey("projects.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    job_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    object_key: Mapped[str] = mapped_column(String(512), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)

    status: Mapped[str] = mapped_column(String(32), default="queued", index=True, nullable=False)
    progress: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    stage_message: Mapped[str] = mapped_column(String(255), default="Queued", nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    video_metadata: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    thumbnails: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    storyboard: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    scenes: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    audio_object_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    waveform: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
