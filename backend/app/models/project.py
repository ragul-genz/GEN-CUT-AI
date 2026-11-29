from typing import Any

from sqlalchemy import JSON, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDTimestampMixin


class Project(Base, UUIDTimestampMixin):
    """Video editing project workspace owned by a user."""

    __tablename__ = "projects"

    owner_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(64), default="YouTube", nullable=False)
    editing_style: Mapped[str] = mapped_column(String(64), default="Cinematic", nullable=False)
    aspect_ratio: Mapped[str] = mapped_column(String(16), default="16:9", nullable=False)
    export_resolution: Mapped[str] = mapped_column(String(16), default="1080p", nullable=False)
    fps: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="draft", nullable=False)
    raw_assets: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    reference_asset: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    instructions: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    export_settings: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
