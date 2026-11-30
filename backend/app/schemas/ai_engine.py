from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class AiJobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    project_id: str | None
    celery_task_id: str | None
    job_type: str
    status: str
    progress: int
    stage_message: str
    input_payload: dict[str, Any]
    result_payload: dict[str, Any]
    output_key: str | None
    error_message: str | None
    created_at: datetime
    updated_at: datetime


class AnalyzeMediaRequest(BaseModel):
    object_key: str = Field(min_length=5)
    noise_db: float = Field(default=-35.0, ge=-60.0, le=-10.0)
    min_silence: float = Field(default=0.4, ge=0.1, le=5.0)
    scene_threshold: float = Field(default=0.28, ge=0.05, le=0.9)


class SilenceDetectRequest(BaseModel):
    object_key: str = Field(min_length=5)
    noise_db: float = Field(default=-35.0, ge=-60.0, le=-10.0)
    min_duration: float = Field(default=0.4, ge=0.1, le=5.0)


class TranscribeRequest(BaseModel):
    object_key: str = Field(min_length=5)
    language: str = Field(default="en", pattern="^(en|ta)$")


class TranscriptSegmentSchema(BaseModel):
    id: str
    start: float = Field(ge=0)
    end: float = Field(ge=0)
    text: str
    words: list[dict[str, Any]] = Field(default_factory=list)


class CaptionStyleSchema(BaseModel):
    mode: str = Field(default="sentence", pattern="^(sentence|word)$")
    font: str = Field(default="Inter", max_length=64)
    size: int = Field(default=24, ge=12, le=72)
    color: str = Field(default="#FFFFFF", max_length=32)
    position: str = Field(default="bottom", pattern="^(bottom|middle|top)$")
    animation: str = Field(default="fade", pattern="^(none|fade|pop|typewriter)$")


class TranscriptUpdateRequest(BaseModel):
    language: str = Field(default="en", pattern="^(en|ta)$")
    segments: list[TranscriptSegmentSchema] = Field(default_factory=list)
    caption_style: CaptionStyleSchema = Field(default_factory=CaptionStyleSchema)


class TranscriptStateResponse(BaseModel):
    project_id: str
    stt_configured: bool
    stt_provider_detail: str
    language: str
    provider: str
    segments: list[TranscriptSegmentSchema]
    caption_style: CaptionStyleSchema


class ShortsSuggestRequest(BaseModel):
    object_key: str = Field(min_length=5)
    aspect_ratio: str = Field(default="9:16", pattern="^(9:16|16:9|1:1|4:5)$")
    max_clips: int = Field(default=4, ge=1, le=10)


class RenderSegmentInput(BaseModel):
    object_key: str = Field(min_length=5)
    trim_in_sec: float = Field(default=0.0, ge=0.0)
    duration_sec: float = Field(default=3.0, gt=0.1)
    volume: float = Field(default=100.0, ge=0.0, le=200.0)
    transition_in: str = Field(default="None")
    noise_reduction: bool = False


class StartRenderRequest(BaseModel):
    segments: list[RenderSegmentInput] = Field(min_length=1)
    aspect_ratio: str = Field(default="16:9", pattern="^(16:9|9:16|1:1|4:5)$")
    resolution: str = Field(default="1080p", pattern="^(720p|1080p|4K)$")
    fps: int = Field(default=30, ge=24, le=120)
    include_subtitles: bool = False
    denoise: bool = False
