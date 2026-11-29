from datetime import datetime
import re
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

AllowedOperationType = Literal[
    "remove_silence",
    "extract_highlight",
    "create_short_30s",
    "create_short_60s",
    "generate_tamil_captions",
    "generate_english_captions",
    "create_instagram_reel",
    "create_youtube_short",
    "mark_important_moments",
    "clean_professional_edit",
    "suggest_background_music",
    "apply_crop_aspect",
    "emphasize_captions",
    "add_section_marker",
]

AllowedAspectRatio = Literal["16:9", "9:16", "1:1", "4:5"]
AllowedTrackKind = Literal["main", "broll", "overlay", "text", "captions", "music", "voice", "sfx"]

SHELL_INJECTION_PATTERN = re.compile(
    r"(\$\(|`[^`]+`|\|\||&&|\brm\s+-rf\b|\bos\.system\b|\bsubprocess\b|\beval\()",
    re.IGNORECASE,
)


def _reject_unsafe_strings(value: str | None) -> str | None:
    if value is None:
        return None
    if SHELL_INJECTION_PATTERN.search(value):
        raise ValueError("Unsafe command or code injection pattern detected in AI text field.")
    return value


class AiEditSuggestRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: str
    command: str = Field(min_length=2, max_length=600)
    object_key: str | None = Field(default=None, max_length=512)
    max_vision_frames: int = Field(default=4, ge=0, le=6)
    aspect_ratio: AllowedAspectRatio | None = None


class AiEditHighlightsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: str
    command: str = Field(default="Find best highlights and important moments.", max_length=600)
    object_key: str | None = Field(default=None, max_length=512)
    max_highlights: int = Field(default=5, ge=1, le=10)
    max_vision_frames: int = Field(default=4, ge=0, le=6)


class AiEditShortsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: str
    command: str | None = Field(default=None, max_length=600)
    object_key: str | None = Field(default=None, max_length=512)
    target_duration_sec: int = Field(default=30, ge=10, le=90)
    platform: Literal["instagram_reels", "youtube_shorts"] = "youtube_shorts"
    aspect_ratio: AllowedAspectRatio = "9:16"
    max_clips: int = Field(default=3, ge=1, le=6)
    max_vision_frames: int = Field(default=4, ge=0, le=6)


class AiEditApplyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    job_id: str
    action: Literal["accept", "reject", "undo"]
    selected_operation_ids: list[str] | None = None


class AiOperationSuggestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=64)
    operation_type: AllowedOperationType
    title: str = Field(min_length=1, max_length=140)
    description: str = Field(min_length=1, max_length=500)
    start_sec: float = Field(ge=0.0)
    end_sec: float = Field(gt=0.0)
    confidence: float = Field(ge=0.0, le=1.0)
    params: dict[str, Any] = Field(default_factory=dict)

    @field_validator("title", "description")
    @classmethod
    def sanitize_text(cls, v: str) -> str:
        _reject_unsafe_strings(v)
        return v

    @model_validator(mode="after")
    def validate_bounds(self) -> "AiOperationSuggestion":
        if self.end_sec <= self.start_sec:
            raise ValueError(f"end_sec ({self.end_sec}) must exceed start_sec ({self.start_sec}).")
        for k, val in self.params.items():
            if isinstance(val, str):
                _reject_unsafe_strings(val)
            if SHELL_INJECTION_PATTERN.search(str(k)):
                raise ValueError("Unsafe param key in AI operation.")
        return self


class AiCaptionRecommendation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start_sec: float = Field(ge=0.0)
    end_sec: float = Field(gt=0.0)
    text: str = Field(min_length=1, max_length=300)
    emphasis_words: list[str] = Field(default_factory=list, max_length=8)
    language: Literal["en", "ta", "auto"] = "auto"
    confidence: float = Field(ge=0.0, le=1.0)

    @model_validator(mode="after")
    def validate_range(self) -> "AiCaptionRecommendation":
        if self.end_sec <= self.start_sec:
            raise ValueError("Caption recommendation end_sec must exceed start_sec.")
        _reject_unsafe_strings(self.text)
        return self


class AiSectionMarker(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: str = Field(min_length=1, max_length=120)
    start_sec: float = Field(ge=0.0)
    end_sec: float = Field(gt=0.0)
    section_type: Literal["hook", "intro", "body", "climax", "cta", "silence", "moment"] = "body"
    confidence: float = Field(ge=0.0, le=1.0)

    @model_validator(mode="after")
    def validate_range(self) -> "AiSectionMarker":
        if self.end_sec <= self.start_sec:
            raise ValueError("Section marker end_sec must exceed start_sec.")
        _reject_unsafe_strings(self.label)
        return self


class AiCropSuggestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    aspect_ratio: AllowedAspectRatio = "16:9"
    focus_x_percent: float = Field(default=50.0, ge=0.0, le=100.0)
    focus_y_percent: float = Field(default=50.0, ge=0.0, le=100.0)
    scale_percent: float = Field(default=100.0, ge=50.0, le=220.0)
    rationale: str = Field(min_length=1, max_length=300)
    confidence: float = Field(ge=0.0, le=1.0)


class AiMusicRecommendation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start_sec: float = Field(ge=0.0)
    end_sec: float = Field(gt=0.0)
    mood: str = Field(min_length=1, max_length=100)
    volume_percent: int = Field(default=35, ge=5, le=100)
    duck_under_speech: bool = True
    rationale: str = Field(min_length=1, max_length=300)
    confidence: float = Field(ge=0.0, le=1.0)

    @model_validator(mode="after")
    def validate_range(self) -> "AiMusicRecommendation":
        if self.end_sec <= self.start_sec:
            raise ValueError("Music placement end_sec must exceed start_sec.")
        return self


class AiValidatedClipProposal(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=80)
    kind: AllowedTrackKind = "main"
    title: str = Field(min_length=1, max_length=160)
    source_start_sec: float = Field(ge=0.0)
    source_end_sec: float = Field(gt=0.0)
    timeline_start_sec: float = Field(ge=0.0)
    duration_sec: float = Field(gt=0.1)
    operation_type: AllowedOperationType
    subtitle_text: str | None = Field(default=None, max_length=300)
    confidence: float = Field(ge=0.0, le=1.0)

    @model_validator(mode="after")
    def validate_bounds(self) -> "AiValidatedClipProposal":
        if self.source_end_sec <= self.source_start_sec:
            raise ValueError("Clip source_end_sec must exceed source_start_sec.")
        _reject_unsafe_strings(self.title)
        _reject_unsafe_strings(self.subtitle_text)
        return self


class AiModelStructuredPlan(BaseModel):
    """Strict Pydantic contract enforced against raw Ollama/Qwen JSON output."""

    model_config = ConfigDict(extra="forbid")

    summary: str = Field(min_length=3, max_length=800)
    overall_confidence: float = Field(ge=0.0, le=1.0)
    suggested_crop: AiCropSuggestion
    operations: list[AiOperationSuggestion] = Field(min_length=1, max_length=25)
    clips: list[AiValidatedClipProposal] = Field(min_length=1, max_length=40)
    highlights: list[AiOperationSuggestion] = Field(default_factory=list, max_length=12)
    hooks: list[AiSectionMarker] = Field(default_factory=list, max_length=10)
    sections: list[AiSectionMarker] = Field(default_factory=list, max_length=16)
    captions: list[AiCaptionRecommendation] = Field(default_factory=list, max_length=40)
    music_placements: list[AiMusicRecommendation] = Field(default_factory=list, max_length=8)


class AiEditBrainQueuedResponse(BaseModel):
    job_id: str
    ai_job_id: str | None
    project_id: str
    status: str
    progress: int
    stage_message: str
    capabilities: dict[str, Any] = Field(default_factory=dict)


class AiEditBrainJobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    project_id: str
    ai_job_id: str | None
    mode: str
    command: str
    object_key: str | None
    model_used: str | None
    vision_model_used: str | None
    status: str
    progress: int
    stage_message: str
    error_message: str | None
    hardware_snapshot: dict[str, Any]
    sampled_frames: list[dict[str, Any]]
    ai_result: dict[str, Any]
    applied_version: int | None
    created_at: datetime
    updated_at: datetime


class AiEditApplyResponse(BaseModel):
    job_id: str
    project_id: str
    action: Literal["accept", "reject", "undo"]
    status: str
    timeline_version: int
    can_undo: bool
    message: str
    timeline_state: dict[str, Any] | None = None
