from typing import Any

from sqlalchemy import BigInteger, Boolean, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDTimestampMixin


class ProfessionalRenderJob(Base, UUIDTimestampMixin):
    """Persisted Step 9E FFmpeg master render & export artifact record."""

    __tablename__ = "professional_render_jobs"

    owner_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    project_id: Mapped[str] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    ai_job_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    celery_task_id: Mapped[str | None] = mapped_column(String(128), index=True, nullable=True)

    status: Mapped[str] = mapped_column(String(32), default="queued", index=True, nullable=False)
    cancel_requested: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    progress: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    stage_message: Mapped[str] = mapped_column(String(255), default="Queued", nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    aspect_ratio: Mapped[str] = mapped_column(String(16), default="16:9", nullable=False)
    resolution: Mapped[str] = mapped_column(String(16), default="1080p", nullable=False)
    fps: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    export_format: Mapped[str] = mapped_column(String(16), default="mp4", nullable=False)
    subtitle_format: Mapped[str] = mapped_column(String(16), default="both", nullable=False)

    timeline_payload: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    filter_graph_summary: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)

    output_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    srt_output_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    vtt_output_key: Mapped[str | None] = mapped_column(String(512), nullable=True)

    output_bytes: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    rendered_duration_seconds: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    output_width: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    output_height: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
