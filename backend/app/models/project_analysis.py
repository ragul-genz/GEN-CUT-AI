from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDTimestampMixin


class ProjectAnalysis(Base, UUIDTimestampMixin):
    """Persisted Reference Video Intelligence report and user-reviewed editing plan."""

    __tablename__ = "project_analyses"

    project_id: Mapped[str] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"),
        index=True,
        unique=True,
        nullable=False,
    )
    owner_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    prompt: Mapped[str] = mapped_column(Text, default="", nullable=False)
    ai_backend_connected: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    analysis_mode: Mapped[str] = mapped_column(
        String(48), default="integration_preview", nullable=False
    )
    ffprobe_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    reference_analysis: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    raw_analysis: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    editing_plan: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    approved: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    approval_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
