from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class TimelineRevisionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    version: int
    label: str
    created_at: datetime


class TimelineSaveRequest(BaseModel):
    timeline_state: dict[str, Any]
    title: str | None = Field(default=None, min_length=2, max_length=255)
    create_revision: bool = False
    revision_label: str = Field(default="Auto-save", max_length=255)


class TimelineResponse(BaseModel):
    project_id: str
    version: int
    timeline_state: dict[str, Any]
    revisions: list[TimelineRevisionRead] = Field(default_factory=list)
    updated_at: datetime


class TimelineExportRequest(BaseModel):
    aspect_ratio: str = Field(default="16:9", pattern="^(16:9|9:16|1:1|4:5)$")
    resolution: str = Field(default="1080p", pattern="^(720p|1080p|4K)$")
    fps: int = Field(default=30, ge=24, le=120)
    format: str = Field(default="mp4", pattern="^(mp4|mov|webm)$")


class TimelineExportResponse(BaseModel):
    job_id: str
    project_id: str
    status: str
    message: str
