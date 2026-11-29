from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ProjectCreate(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    description: str | None = None
    category: str = Field(default="YouTube", max_length=64)
    editing_style: str = Field(default="Cinematic", max_length=64)
    aspect_ratio: str = Field(default="16:9", pattern="^(16:9|9:16|1:1|4:5)$")
    export_resolution: str = Field(default="1080p", pattern="^(720p|1080p|4K)$")
    fps: int = Field(default=30, ge=24, le=120)
    raw_assets: list[dict[str, Any]] = Field(min_length=1)
    reference_asset: dict[str, Any] | None = None
    instructions: dict[str, Any] = Field(default_factory=dict)
    export_settings: dict[str, Any] = Field(default_factory=dict)


class ProjectRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    title: str
    description: str | None
    category: str
    editing_style: str
    aspect_ratio: str
    export_resolution: str
    fps: int
    status: str
    raw_assets: list[dict[str, Any]]
    reference_asset: dict[str, Any] | None
    instructions: dict[str, Any]
    export_settings: dict[str, Any]
    created_at: datetime
    updated_at: datetime
