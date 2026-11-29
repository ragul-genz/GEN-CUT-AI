from typing import Any

from sqlalchemy import JSON, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDTimestampMixin


class SpeechTranscriptionJob(Base, UUIDTimestampMixin):
    """Step 9C Faster-Whisper speech-to-text job, segments, and caption customization."""

    __tablename__ = "speech_transcriptions"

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
    ai_job_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    object_key: Mapped[str] = mapped_column(String(512), nullable=False)
    requested_language: Mapped[str] = mapped_column(String(16), default="auto", nullable=False)
    detected_language: Mapped[str | None] = mapped_column(String(16), nullable=True)
    language_probability: Mapped[float | None] = mapped_column(Float, nullable=True)
    model_name: Mapped[str] = mapped_column(String(64), default="faster-whisper:base", nullable=False)
    model_limitations: Mapped[str] = mapped_column(Text, default="", nullable=False)

    status: Mapped[str] = mapped_column(String(32), default="queued", index=True, nullable=False)
    progress: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    stage_message: Mapped[str] = mapped_column(String(255), default="Queued", nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    segments: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    caption_style: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)


class SilenceAnalysis(Base, UUIDTimestampMixin):
    """Step 9C Silero VAD speech, pause, and silence interval analysis + preview export."""

    __tablename__ = "silence_analyses"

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
    object_key: Mapped[str] = mapped_column(String(512), nullable=False)
    detector: Mapped[str] = mapped_column(String(64), default="Silero VAD (ONNX)", nullable=False)
    threshold: Mapped[float] = mapped_column(Float, default=0.45, nullable=False)
    min_silence_ms: Mapped[int] = mapped_column(Integer, default=400, nullable=False)
    duration_seconds: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    speech_intervals: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    pause_intervals: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    silence_intervals: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    preview_object_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="completed", nullable=False)
