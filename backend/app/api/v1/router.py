from fastapi import APIRouter

from app.api.v1.endpoints import (
    admin,
    ai_edit_brain,
    ai_engine,
    ai_infra,
    auth,
    billing,
    broll,
    health,
    jobs,
    projects,
    render_engine,
    speech_captions,
    uploads,
    video_analysis,
)

api_router = APIRouter()
api_router.include_router(health.router, prefix="/health", tags=["health"])
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(billing.router, prefix="/billing", tags=["billing"])
api_router.include_router(broll.router, prefix="/broll", tags=["broll"])
api_router.include_router(uploads.router, prefix="/uploads", tags=["uploads"])
api_router.include_router(projects.router, prefix="/projects", tags=["projects"])
api_router.include_router(video_analysis.router, prefix="/video", tags=["video-analysis"])
api_router.include_router(speech_captions.router, tags=["speech-captions"])
api_router.include_router(ai_infra.router, prefix="/ai", tags=["ai-infrastructure"])
api_router.include_router(ai_edit_brain.router, prefix="/ai/edit", tags=["ai-editing-brain"])
api_router.include_router(ai_engine.router, prefix="/ai", tags=["ai-engine"])
api_router.include_router(render_engine.router, prefix="/render", tags=["render-engine"])
api_router.include_router(jobs.router, prefix="/jobs", tags=["jobs"])
api_router.include_router(admin.router, prefix="/admin", tags=["admin"])
