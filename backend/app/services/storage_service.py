from app.core.config import settings


class StorageService:
    """Object storage abstraction supporting local disk, AWS S3, and Cloudflare R2."""

    def __init__(self) -> None:
        self.driver = settings.STORAGE_DRIVER
        self.bucket = settings.S3_BUCKET_NAME

    def get_object_key(self, project_id: str, filename: str) -> str:
        return f"projects/{project_id}/{filename}"
