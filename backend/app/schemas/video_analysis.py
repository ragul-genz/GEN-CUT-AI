from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class VideoAnalyzeJsonRequest(BaseModel):
    object_key: str = Field(min_length=5, max_length=512)
    project_id: str | None = None
    thumbnail_timestamps: list[float] | None = Field(default=None, max_length=24)
    thumbnail_count: int = Field(default=6, ge=1, le=24)
    scene_threshold: float = Field(default=27.0, ge=5.0, le=80.0)


class VideoAnalysisQueuedResponse(BaseModel):
    video_id: str
    job_id: str | None
    project_id: str | None
    status: str
    progress: int
    stage_message: str


class VideoAnalysisRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    project_id: str | None
    job_id: str | None
    object_key: str
    filename: str
    file_size_bytes: int
    status: str
    progress: int
    stage_message: str
    error_message: str | None
    video_metadata: dict[str, Any]
    thumbnails: list[dict[str, Any]]
    storyboard: dict[str, Any]
    scenes: list[dict[str, Any]]
    audio_object_key: str | None
    waveform: dict[str, Any]
    created_at: datetime
    updated_at: datetime


class VideoMetadataResponse(BaseModel):
    video_id: str
    filename: str
    status: str
    metadata: dict[str, Any]


class VideoScenesResponse(BaseModel):
    video_id: str
    filename: str
    status: str
    scene_count: int
    scenes: list[dict[str, Any]]
    storyboard: dict[str, Any]
