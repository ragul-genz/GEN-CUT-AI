from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class CaptionCustomizationSchema(BaseModel):
    preset: str = Field(
        default="Modern",
        pattern="^(Modern|Bold|Minimal|Karaoke|Word-by-word|Professional)$",
    )
    mode: str = Field(default="sentence", pattern="^(sentence|word|word-by-word|karaoke)$")
    font_family: str = Field(default="Inter", max_length=64)
    font_size: int = Field(default=24, ge=12, le=72)
    text_color: str = Field(default="#FFFFFF", max_length=32)
    background_color: str = Field(default="rgba(9, 10, 15, 0.82)", max_length=64)
    position: str = Field(default="bottom", pattern="^(bottom|middle|top)$")
    stroke_color: str = Field(default="#000000", max_length=32)
    stroke_width: int = Field(default=1, ge=0, le=6)
    shadow: str = Field(default="0 2px 8px rgba(0, 0, 0, 0.7)", max_length=128)
    animation: str = Field(
        default="fade",
        pattern="^(none|fade|pop|typewriter|karaoke-sweep)$",
    )


class TranscriptionStartRequest(BaseModel):
    object_key: str = Field(min_length=5, max_length=512)
    project_id: str | None = None
    language: str = Field(default="auto", pattern="^(auto|en|ta)$")


class TranscriptionQueuedResponse(BaseModel):
    job_id: str
    ai_job_id: str | None
    project_id: str | None
    status: str
    progress: int
    stage_message: str


class SpeechTranscriptionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    project_id: str | None
    ai_job_id: str | None
    object_key: str
    requested_language: str
    detected_language: str | None
    language_probability: float | None
    model_name: str
    model_limitations: str
    status: str
    progress: int
    stage_message: str
    error_message: str | None
    segments: list[dict[str, Any]]
    caption_style: dict[str, Any]
    created_at: datetime
    updated_at: datetime


class TranscriptSegmentsResponse(BaseModel):
    job_id: str
    status: str
    detected_language: str | None
    language_probability: float | None
    model_limitations: str
    segments: list[dict[str, Any]]
    caption_style: dict[str, Any]


class TranscriptSegmentsUpdateRequest(BaseModel):
    segments: list[dict[str, Any]] = Field(default_factory=list)
    caption_style: CaptionCustomizationSchema = Field(default_factory=CaptionCustomizationSchema)


class TranscriptImportRequest(BaseModel):
    content: str = Field(min_length=4, max_length=500000)


class SubtitleExportRequest(BaseModel):
    format: str = Field(default="srt", pattern="^(srt|vtt)$")
    mode: str | None = Field(default=None, pattern="^(sentence|word|word-by-word|karaoke)$")


class SilenceDetectStep9cRequest(BaseModel):
    object_key: str = Field(min_length=5, max_length=512)
    project_id: str | None = None
    vad_threshold: float = Field(default=0.45, ge=0.1, le=0.9)
    min_silence_ms: int = Field(default=400, ge=150, le=3000)


class SilencePreviewInterval(BaseModel):
    start: float = Field(ge=0.0)
    end: float = Field(gt=0.0)


class SilencePreviewRequest(BaseModel):
    object_key: str = Field(min_length=5, max_length=512)
    project_id: str | None = None
    keep_segments: list[SilencePreviewInterval] = Field(min_length=1)
