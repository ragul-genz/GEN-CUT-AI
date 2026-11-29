from pydantic import BaseModel


class StorageStatusResponse(BaseModel):
    connected: bool
    driver: str
    detail: str


class MediaMetadataSchema(BaseModel):
    duration_seconds: float
    width: int
    height: int
    fps: float
    codec: str
    has_audio: bool
    audio_channels: int
    bitrate_kbps: int


class UploadedMediaResponse(BaseModel):
    object_key: str
    filename: str
    content_type: str
    bytes_written: int
    storage_driver: str
    kind: str
    metadata: MediaMetadataSchema | None = None


class AnalyzeReferenceRequest(BaseModel):
    object_key: str


class ReferenceAnalysisResponse(BaseModel):
    object_key: str
    aspect_ratio: str
    resolution: str
    fps: float
    duration_seconds: float
    codec: str
    has_audio: bool
    pacing_profile: str
    recommended_style: str
    notes: list[str]
