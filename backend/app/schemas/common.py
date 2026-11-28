from datetime import datetime
from pydantic import BaseModel, ConfigDict


class ApiResponse(BaseModel):
    """Standard API envelope."""

    model_config = ConfigDict(from_attributes=True)
    status: str = "ok"


class HealthCheckResponse(BaseModel):
    """Service readiness payload."""

    service: str
    company: str
    status: str
    environment: str
    timestamp: datetime
    dependencies: dict[str, str]
