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


class MediaAssetListItem(BaseModel):
    object_key: str
    filename: str
    kind: str
    bytes_written: int
    storage_driver: str
    storage_path: str
    project_id: str | None = None
    project_title: str | None = None
    metadata: MediaMetadataSchema | None = None
    modified_at: str


class MediaAssetListResponse(BaseModel):
    items: list[MediaAssetListItem]
    total: int


class MultipartInitRequest(BaseModel):
    filename: str
    content_type: str = "video/mp4"
    file_size_bytes: int
    kind: str = "raw"
    project_id: str | None = None
    sha256_expected: str | None = None


class MultipartInitResponse(BaseModel):
    session_id: str
    upload_id: str
    object_key: str
    storage_driver: str
    chunk_size_bytes: int
    total_parts: int


class MultipartPartUrlResponse(BaseModel):
    part_number: int
    url: str
    method: str = "PUT"
    direct_to_r2: bool
    expires_in: int = 3600


class MultipartPartCommitItem(BaseModel):
    part_number: int
    etag: str
    size_bytes: int = 0


class MultipartCompleteRequest(BaseModel):
    parts: list[MultipartPartCommitItem]


class MultipartCompleteResponse(BaseModel):
    asset_id: str
    object_key: str
    filename: str
    file_size_bytes: int
    storage_driver: str
    kind: str
    processing_status: str
    celery_task_id: str | None = None
    metadata: MediaMetadataSchema | None = None


class MultipartSessionStatusResponse(BaseModel):
    session_id: str
    object_key: str
    status: str
    storage_driver: str
    file_size_bytes: int
    chunk_size_bytes: int
    total_parts: int
    uploaded_parts: list[dict]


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
