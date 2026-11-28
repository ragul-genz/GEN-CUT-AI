from app.workers.celery_app import celery_app


@celery_app.task(name="video.probe_media")
def probe_media_task(asset_id: str, object_key: str) -> dict[str, str]:
    """Placeholder Celery task for FFprobe metadata extraction (Phase 3)."""
    return {"asset_id": asset_id, "object_key": object_key, "status": "stubbed"}


@celery_app.task(name="video.render_timeline")
def render_timeline_task(job_id: str, project_id: str) -> dict[str, str]:
    """Placeholder Celery task for deterministic FFmpeg timeline rendering (Phase 4)."""
    return {"job_id": job_id, "project_id": project_id, "status": "stubbed"}
