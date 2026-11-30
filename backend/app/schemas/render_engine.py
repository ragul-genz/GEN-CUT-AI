from datetime import datetime
import re
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

AllowedRenderAspectRatio = Literal["9:16", "16:9", "1:1", "4:5"]
AllowedRenderResolution = Literal["720p", "1080p", "4K"]
AllowedClipKind = Literal["main", "broll", "overlay", "text", "captions", "music", "voice", "sfx"]
AllowedTransition = Literal["None", "Cross Dissolve", "Whip Pan", "J-Cut", "Dip to Black"]

UNSAFE_TEXT_RE = re.compile(r"(\$\(|`[^`]+`|\|\||&&|;|\brm\s+-rf\b|\bsubprocess\b)", re.IGNORECASE)
SAFE_FONT_NAMES = {
    "Inter",
    "Arial",
    "JetBrains Mono",
    "Impact",
    "Noto Sans Tamil",
    "Georgia",
    "DejaVu Sans",
    "Liberation Sans",
}
HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")


def _check_safe_path_token(key: str | None) -> str | None:
    if key is None:
        return None
    clean = key.strip()
    if not clean:
        return None
    if "\x00" in clean or "\\" in clean or ".." in clean.split("/") or UNSAFE_TEXT_RE.search(clean):
        raise ValueError("Unsafe or invalid object_key path.")
    return clean


class RenderColorSettings(BaseModel):
    model_config = ConfigDict(extra="ignore")

    brightness: float = Field(default=100.0, ge=50.0, le=150.0)
    contrast: float = Field(default=100.0, ge=50.0, le=150.0)
    saturation: float = Field(default=100.0, ge=0.0, le=200.0)
    warmth: float = Field(default=0.0, ge=-50.0, le=50.0)
    lutPreset: str = Field(default="Neutral Rec.709", max_length=80)


class RenderTransitionConfig(BaseModel):
    model_config = ConfigDict(extra="ignore")

    type: AllowedTransition = "None"
    durationSec: float = Field(default=0.35, ge=0.1, le=2.0)


class RenderClipInput(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1, max_length=96)
    trackId: str = Field(default="trk-main", max_length=64)
    kind: AllowedClipKind = "main"
    title: str = Field(default="Clip", max_length=160)
    objectKey: str | None = Field(default=None, max_length=512)
    subtitleText: str | None = Field(default=None, max_length=500)

    startSec: float = Field(default=0.0, ge=0.0, le=7200.0)
    durationSec: float = Field(gt=0.1, le=3600.0)
    trimInSec: float = Field(default=0.0, ge=0.0, le=7200.0)
    sourceDurationSec: float = Field(default=10.0, gt=0.0, le=7200.0)

    # Spatial transform & cropping
    cropX: float | None = Field(default=None, ge=0.0, le=1.0)
    cropY: float | None = Field(default=None, ge=0.0, le=1.0)
    cropWidth: float | None = Field(default=None, gt=0.05, le=1.0)
    cropHeight: float | None = Field(default=None, gt=0.05, le=1.0)
    positionX: float = Field(default=0.0, ge=-100.0, le=100.0)
    positionY: float = Field(default=0.0, ge=-100.0, le=100.0)
    scale: float = Field(default=100.0, ge=50.0, le=300.0)
    rotation: float = Field(default=0.0, ge=-360.0, le=360.0)

    # Speed, Audio & Fades
    speed: float = Field(default=1.0, ge=0.25, le=4.0)
    volume: float = Field(default=100.0, ge=0.0, le=200.0)
    fadeInSec: float = Field(default=0.0, ge=0.0, le=10.0)
    fadeOutSec: float = Field(default=0.0, ge=0.0, le=10.0)
    noiseReduction: bool = False
    voiceClarity: bool = False

    color: RenderColorSettings = Field(default_factory=RenderColorSettings)
    transitionIn: RenderTransitionConfig = Field(default_factory=RenderTransitionConfig)
    transitionOut: RenderTransitionConfig = Field(default_factory=RenderTransitionConfig)

    @field_validator("objectKey")
    @classmethod
    def validate_obj_key(cls, v: str | None) -> str | None:
        return _check_safe_path_token(v)

    @model_validator(mode="after")
    def validate_crop_bounds(self) -> "RenderClipInput":
        cx = self.cropX or 0.0
        cy = self.cropY or 0.0
        if self.cropWidth is not None and cx + self.cropWidth > 1.01:
            raise ValueError("cropX + cropWidth must not exceed 1.0")
        if self.cropHeight is not None and cy + self.cropHeight > 1.01:
            raise ValueError("cropY + cropHeight must not exceed 1.0")
        return self


class RenderSubtitleStyleInput(BaseModel):
    model_config = ConfigDict(extra="ignore")

    font_family: str = Field(default="DejaVu Sans", max_length=64)
    font_size: int = Field(default=28, ge=12, le=72)
    text_color: str = Field(default="#FFFFFF")
    background_color: str = Field(default="rgba(9, 10, 15, 0.82)", max_length=64)
    position: Literal["bottom", "middle", "top"] = "bottom"
    stroke_color: str = Field(default="#000000")
    stroke_width: int = Field(default=2, ge=0, le=6)
    shadow: str = Field(default="1", max_length=64)

    @field_validator("font_family")
    @classmethod
    def validate_font(cls, v: str) -> str:
        clean = v.strip()
        return clean if clean in SAFE_FONT_NAMES else "DejaVu Sans"

    @field_validator("text_color", "stroke_color")
    @classmethod
    def validate_hex(cls, v: str) -> str:
        return v if HEX_COLOR_RE.match(v.strip()) else "#FFFFFF"


class RenderStartRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: str
    aspect_ratio: AllowedRenderAspectRatio = "16:9"
    resolution: AllowedRenderResolution = "1080p"
    fps: int = Field(default=30, ge=24, le=60)
    export_format: Literal["mp4"] = "mp4"
    subtitle_format: Literal["none", "srt", "vtt", "both"] = "both"
    burn_subtitles: bool = True
    denoise: bool = False

    clips: list[RenderClipInput] = Field(min_length=1, max_length=120)
    subtitle_style: RenderSubtitleStyleInput = Field(default_factory=RenderSubtitleStyleInput)

    @model_validator(mode="after")
    def validate_has_video_clip(self) -> "RenderStartRequest":
        has_renderable_video = any(
            c.kind in ("main", "broll") and c.objectKey for c in self.clips
        )
        if not has_renderable_video:
            raise ValueError("Timeline must include at least one main/broll clip with uploaded video objectKey.")
        return self


class RenderStartResponse(BaseModel):
    job_id: str
    ai_job_id: str | None
    project_id: str
    status: str
    progress: int
    stage_message: str
    aspect_ratio: str
    resolution: str
    fps: int


class RenderJobStatusRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    project_id: str
    ai_job_id: str | None
    status: str
    cancel_requested: bool
    progress: int
    stage_message: str
    error_message: str | None
    aspect_ratio: str
    resolution: str
    fps: int
    export_format: str
    subtitle_format: str
    filter_graph_summary: dict[str, Any]
    output_key: str | None
    srt_output_key: str | None
    vtt_output_key: str | None
    output_bytes: int
    rendered_duration_seconds: float
    output_width: int
    output_height: int
    video_codec: str | None = None
    audio_codec: str | None = None
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="after")
    def hydrate_codecs_from_summary(self) -> "RenderJobStatusRead":
        summary = self.filter_graph_summary or {}
        if self.video_codec is None and summary.get("video_codec"):
            self.video_codec = str(summary["video_codec"])
        if self.audio_codec is None and summary.get("audio_codec"):
            self.audio_codec = str(summary["audio_codec"])
        return self


class RenderActionResponse(BaseModel):
    job_id: str
    status: str
    message: str
