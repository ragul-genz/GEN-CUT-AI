from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

BROLL_CATEGORIES = [
    "Nature",
    "Business",
    "Technology",
    "Lifestyle",
    "Food",
    "Travel",
    "Education",
    "Cinematic",
    "Urban",
    "Sports",
]


class BrollAssetRead(BaseModel):
    id: str
    slug: str
    title: str
    category: str
    description: str
    tags: list[str]
    mood: str
    pacing: str
    aspect_ratio: str
    duration_seconds: float
    width: int
    height: int
    object_key: str
    thumbnail_url: str | None = None
    source_provider: str
    license_type: str
    attribution_required: bool
    availability_status: str
    is_favourite: bool = False
    created_at: datetime

    model_config = {"from_attributes": True}


class BrollCategoryCount(BaseModel):
    category: str
    count: int


class BrollListResponse(BaseModel):
    items: list[BrollAssetRead]
    total: int
    categories: list[BrollCategoryCount]


class BrollRecommendRequest(BaseModel):
    project_id: str | None = None
    scene_subject: str = Field(..., min_length=2, max_length=500)
    spoken_topic: str = Field(default="", max_length=1500)
    mood: str = Field(default="", max_length=100)
    pacing: Literal["slow", "medium", "fast", ""] = ""
    visual_continuity: str = Field(default="", max_length=400)
    aspect_ratio: str = Field(default="16:9", max_length=16)
    limit: int = Field(default=5, ge=1, le=10)


class BrollRecommendationItem(BaseModel):
    asset: BrollAssetRead
    relevance_score: float
    match_reason: str
    continuity_note: str
    suggested_duration_sec: float


class BrollRecommendResponse(BaseModel):
    recommendations: list[BrollRecommendationItem]
    model_used: str
    context_summary: str
