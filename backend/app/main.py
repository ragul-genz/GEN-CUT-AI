import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import app.models  # noqa: F401
from app.api.v1.endpoints import ai_edit_brain, ai_infra, render_engine, speech_captions, video_analysis
from app.api.v1.router import api_router
from app.core.config import settings
from app.core.logging import configure_logging
from app.db.base import Base
from app.db.session import engine

configure_logging()
logger = logging.getLogger("gencut.api")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize database schema in development and tear down cleanly."""
    logger.info("Starting %s (%s)", settings.PROJECT_NAME, settings.ENVIRONMENT)
    if settings.ENVIRONMENT == "development":
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
    yield
    await engine.dispose()
    logger.info("Shutting down %s", settings.PROJECT_NAME)


def create_app() -> FastAPI:
    """Application factory for the GEN CUT AI FastAPI service."""
    app = FastAPI(
        title=settings.PROJECT_NAME,
        description="Commercial AI video editing SaaS backend by GEN Z NEURAL-X.",
        version="0.1.0",
        openapi_url=f"{settings.API_V1_PREFIX}/openapi.json",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server exception: %s", exc)
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "code": "INTERNAL_SERVER_ERROR",
                    "message": "An unexpected error occurred.",
                }
            },
        )

    app.include_router(api_router, prefix=settings.API_V1_PREFIX)
    # Step 9A, 9B, 9C, 9D & 9E required endpoints mounted cleanly at /api/*
    app.include_router(ai_infra.router, prefix="/api/ai", tags=["ai-infrastructure"])
    app.include_router(ai_edit_brain.router, prefix="/api/ai/edit", tags=["ai-editing-brain"])
    app.include_router(render_engine.router, prefix="/api/render", tags=["render-engine"])
    app.include_router(video_analysis.router, prefix="/api/video", tags=["video-analysis"])
    app.include_router(speech_captions.router, prefix="/api", tags=["speech-captions"])
    return app


app = create_app()
