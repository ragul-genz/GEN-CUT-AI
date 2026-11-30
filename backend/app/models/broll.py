from __future__ import annotations

from sqlalchemy import Boolean, Float, ForeignKey, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDTimestampMixin


class BrollAsset(Base, UUIDTimestampMixin):
    """Curated or user-uploaded B-Roll footage metadata with licensing and AI matching tags."""

    __tablename__ = "broll_assets"

    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")

    tags: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    mood: Mapped[str] = mapped_column(String(64), nullable=False, default="neutral")
    pacing: Mapped[str] = mapped_column(String(32), nullable=False, default="medium")
    aspect_ratio: Mapped[str] = mapped_column(String(16), nullable=False, default="16:9")
    duration_seconds: Mapped[float] = mapped_column(Float, nullable=False, default=5.0)
    width: Mapped[int] = mapped_column(Integer, nullable=False, default=1280)
    height: Mapped[int] = mapped_column(Integer, nullable=False, default=720)

    object_key: Mapped[str] = mapped_column(String(512), nullable=False)
    thumbnail_url: Mapped[str | None] = mapped_column(String(512), nullable=True)

    # Source & licensing metadata (never fake external stock licensing)
    source_provider: Mapped[str] = mapped_column(String(80), nullable=False, default="gen_cut_studio")
    license_type: Mapped[str] = mapped_column(String(120), nullable=False, default="CC0-1.0 Studio Clip")
    attribution_required: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    availability_status: Mapped[str] = mapped_column(String(32), nullable=False, default="available_local")


class UserBrollFavourite(Base, UUIDTimestampMixin):
    """Per-user persisted favourite B-Roll clips."""

    __tablename__ = "user_broll_favourites"
    __table_args__ = (
        UniqueConstraint("user_id", "broll_id", name="uq_user_broll_favourite"),
    )

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    broll_id: Mapped[str] = mapped_column(
        ForeignKey("broll_assets.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
