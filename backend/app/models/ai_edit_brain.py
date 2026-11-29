from typing import Any

from sqlalchemy import JSON, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDTimestampMixin


class AiEditBrainJob(Base, UUIDTimestampMixin):
    """Persisted Step 9D AI Editing Brain analysis, suggestions, validated timeline JSON, and rollback state."""

    __tablename__ = "ai_edit_brain_jobs"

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

    mode: Mapped[str] = mapped_column(String(32), default="suggest", nullable=False)
    command: Mapped[str] = mapped_column(Text, nullable=False)
    object_key: Mapped[str | None] = mapped_column(String(512), nullable=True)

    model_used: Mapped[str | None] = mapped_column(String(128), nullable=True)
    vision_model_used: Mapped[str | None] = mapped_column(String(128), nullable=True)

    status: Mapped[str] = mapped_column(String(32), default="queued", index=True, nullable=False)
    progress: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    stage_message: Mapped[str] = mapped_column(String(255), default="Queued", nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    hardware_snapshot: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    sampled_frames: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    ai_result: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)

    previous_timeline_snapshot: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    applied_version: Mapped[int | None] = mapped_column(Integer, nullable=True)
