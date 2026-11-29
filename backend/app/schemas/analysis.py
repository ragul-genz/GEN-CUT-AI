from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class SceneSegmentSchema(BaseModel):
    label: str
    start_time: str
    end_time: str
    duration_seconds: float
    summary: str


class ReferenceAnalysisSchema(BaseModel):
    scene_breakdown: list[SceneSegmentSchema]
    cut_timing: dict[str, Any]
    editing_pace: dict[str, Any]
    transition_types: list[dict[str, Any]]
    camera_movements: list[dict[str, Any]]
    broll_placement: dict[str, Any]
    text_animation: dict[str, Any]
    music_synchronization: dict[str, Any]
    sound_effects: list[dict[str, Any]]
    color_grading: dict[str, Any]
    subtitle_style: dict[str, Any]


class RawAnalysisSchema(BaseModel):
    probed_clips: list[dict[str, Any]]
    scene_detection: list[dict[str, Any]]
    speech_recognition: dict[str, Any]
    important_moments: list[dict[str, Any]]
    silence_detection: dict[str, Any]
    audio_quality: dict[str, Any]
    movement_detection: list[dict[str, Any]]
    broll_opportunities: list[dict[str, Any]]


class EditingPlanStepSchema(BaseModel):
    id: str
    timestamp: str
    source_clip: str
    action: str
    transition: str
    audio_instruction: str
    broll_recommendation: str
    effects: str
    duration_seconds: float = Field(gt=0)
    included: bool = True


class AnalysisRunRequest(BaseModel):
    raw_assets: list[dict[str, Any]] = Field(default_factory=list)
    reference_asset: dict[str, Any] | None = None
    prompt: str | None = Field(default=None, max_length=2000)


class ApprovePlanRequest(BaseModel):
    plan_items: list[EditingPlanStepSchema] = Field(min_length=1)
    approval_notes: str | None = Field(default=None, max_length=1000)


class ProjectAnalysisResponse(BaseModel):
    project_id: str
    ai_backend_connected: bool
    analysis_mode: str
    ffprobe_verified: bool
    ai_provider: str
    disclaimer: str
    prompt: str
    reference_analysis: ReferenceAnalysisSchema
    raw_analysis: RawAnalysisSchema
    editing_plan: list[EditingPlanStepSchema]
    approved: bool
    approved_at: datetime | None = None
    approval_notes: str | None = None
    updated_at: datetime
