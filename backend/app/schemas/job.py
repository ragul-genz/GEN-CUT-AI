from datetime import datetime
from pydantic import BaseModel, ConfigDict


class RenderJobCreate(BaseModel):
    project_id: str
    job_type: str = "export"


class RenderJobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    project_id: str
    celery_task_id: str | None
    job_type: str
    status: str
    progress: int
    output_key: str | None
    error_message: str | None
    created_at: datetime
    updated_at: datetime
