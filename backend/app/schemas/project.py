from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class ProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: str | None = None
    aspect_ratio: str = "16:9"
    fps: int = Field(default=30, ge=24, le=120)


class ProjectRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    title: str
    description: str | None
    aspect_ratio: str
    fps: int
    status: str
    created_at: datetime
    updated_at: datetime
