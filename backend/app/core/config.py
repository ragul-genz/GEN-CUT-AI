from functools import lru_cache
from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Centralized typed configuration loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    PROJECT_NAME: str = "GEN CUT AI API"
    API_V1_PREFIX: str = "/api/v1"
    CORS_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3100",
    ]

    JWT_SECRET_KEY: str = "replace-with-32-byte-random-secret"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:3000/oauth/google/callback"

    DATABASE_URL: str = "postgresql+asyncpg://gencut:gencut_dev_password@localhost:5432/gencut_ai"
    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/1"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/2"

    STORAGE_DRIVER: str = "local"
    STORAGE_LOCAL_DIR: str = "./media_tmp"
    S3_BUCKET_NAME: str = "gencut-media"
    S3_REGION: str = "us-east-1"
    R2_ACCOUNT_ID: str = ""
    R2_ENDPOINT_URL: str = ""
    R2_ACCESS_KEY_ID: str = ""
    R2_SECRET_ACCESS_KEY: str = ""
    R2_BUCKET_NAME: str = ""
    UPLOAD_CHUNK_SIZE_BYTES: int = 16 * 1024 * 1024  # 16 MB
    MAX_UPLOAD_BYTES: int = 10 * 1024 * 1024 * 1024  # 10 GB

    FFMPEG_BINARY: str = "ffmpeg"
    FFPROBE_BINARY: str = "ffprobe"

    AI_ANALYSIS_ENABLED: bool = False
    AI_PROVIDER_NAME: str = "Not Configured"
    OLLAMA_BASE_URL: str = "http://host.docker.internal:11434"
    OLLAMA_MODEL: str = "qwen2.5:7b"
    OLLAMA_VISION_MODEL: str = "qwen3-vl:4b"
    OLLAMA_TIMEOUT_SECONDS: float = 120.0
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "llama-3.3-70b-versatile"
    OPENAI_API_KEY: str = ""
    OPENAI_STT_MODEL: str = "whisper-1"
    STT_PROVIDER: str = "auto"  # auto | openai | faster_whisper | none
    WHISPER_MODEL_SIZE: str = "base"

    # Billing, Credit Metering & Payment Provider Configuration
    PAYMENT_PROVIDER: str = "none"  # none | razorpay
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = ""
    CREDIT_LOW_THRESHOLD: int = 20
    FREE_PLAN_MONTHLY_CREDITS: int = 100
    PRO_PLAN_MONTHLY_CREDITS: int = 1200
    PRO_PLAN_MONTHLY_PRICE_CENTS: int = 2900
    BUSINESS_PLAN_MONTHLY_CREDITS: int = 4000
    BUSINESS_PLAN_MONTHLY_PRICE_CENTS: int = 7900

    @model_validator(mode="after")
    def validate_production_secrets(self):
        if self.ENVIRONMENT.strip().lower() == "production":
            if not self.JWT_SECRET_KEY or self.JWT_SECRET_KEY == "replace-with-32-byte-random-secret" or len(self.JWT_SECRET_KEY) < 32:
                raise ValueError("JWT_SECRET_KEY must be set to a strong >=32-char secret in production.")
        return self

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
