import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import AuthenticatedUser, get_current_user
from app.db.session import get_db
from app.models.ai_edit_brain import AiEditBrainJob
from app.models.ai_job import AiProcessingJob
from app.models.project import Project
from app.models.project_timeline import ProjectRevision, ProjectTimeline
from app.schemas.ai_edit_brain import (
    AiEditApplyRequest,
    AiEditApplyResponse,
    AiEditBrainJobRead,
    AiEditBrainQueuedResponse,
    AiEditHighlightsRequest,
    AiEditShortsRequest,
    AiEditSuggestRequest,
    AiModelStructuredPlan,
)
from app.services.ai_editing_brain_service import AiEditingBrainService, inspect_capabilities_sync
from app.services.storage_service import ALLOWED_VIDEO_EXTENSIONS
from app.workers.tasks.video_tasks import step9d_ai_brain_task

router = APIRouter()


def _parse_uuid_or_404(value: str, label: str = "Resource") -> None:
    try:
        uuid.UUID(value)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=f"{label} not found.") from exc


def _validate_owned_object_key_optional(object_key: str | None, user_id: str) -> str | None:
    if not object_key:
        return None
    clean = object_key.strip()
    if (
        not clean
        or "\x00" in clean
        or "\\" in clean
        or ".." in clean.split("/")
        or not clean.startswith(f"uploads/{user_id}/")
    ):
        raise HTTPException(status_code=403, detail="Unauthorized video object key.")
    ext = "." + clean.rsplit(".", 1)[-1].lower() if "." in clean else ""
    if ext and ext not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"Unsupported video file type '{ext}'.")
    return clean


async def _ensure_project(project_id: str, owner_id: str, db: AsyncSession) -> Project:
    _parse_uuid_or_404(project_id, "Project")
    proj = await db.scalar(
        select(Project).where(Project.id == project_id, Project.owner_id == owner_id)
    )
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found or access denied.")
    return proj


async def _queue_brain_job(
    *,
    db: AsyncSession,
    owner_id: str,
    project: Project,
    mode: str,
    command: str,
    object_key: str | None,
    options: dict[str, Any],
) -> AiEditBrainQueuedResponse:
    caps = inspect_capabilities_sync()
    if not caps.get("ollama_connected") or not caps.get("selected_text_model"):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=caps.get("detail") or "Ollama or Qwen text model is not installed/running.",
        )

    ai_job = AiProcessingJob(
        project_id=project.id,
        owner_id=owner_id,
        job_type=f"ai_brain_{mode}",
        status="queued",
        progress=0,
        stage_message=f"Queued AI Editing Brain ({mode})",
        input_payload={"command": command, "mode": mode, "options": options},
    )
    db.add(ai_job)
    await db.flush()

    bj = AiEditBrainJob(
        owner_id=owner_id,
        project_id=project.id,
        ai_job_id=ai_job.id,
        mode=mode,
        command=command.strip(),
        object_key=object_key,
        model_used=caps.get("selected_text_model"),
        vision_model_used=caps.get("selected_vision_model"),
        status="queued",
        progress=0,
        stage_message=f"Queued on {caps.get('selected_text_model')}",
        hardware_snapshot={**caps, "request_options": options},
    )
    db.add(bj)
    await db.flush()

    from app.services.credit_engine import (
        CreditEngine,
        InsufficientCreditsError,
        raise_insufficient_credits_http,
    )
    op_type = "ai_editing" if mode == "suggest" else "ai_recommendations"
    try:
        await CreditEngine.charge_ai_operation(
            db,
            user_id=owner_id,
            project_id=project.id,
            job_id=bj.id,
            operation_type=op_type,
            model_name=caps.get("selected_text_model"),
            duration_seconds=0.0,
            idempotency_key=f"ai_brain:{bj.id}",
            details={"mode": mode},
        )
    except InsufficientCreditsError as exc:
        await db.rollback()
        raise_insufficient_credits_http(exc)

    await db.refresh(bj)

    res = step9d_ai_brain_task.delay(bj.id, ai_job.id)
    ai_job.celery_task_id = res.id
    await db.commit()

    return AiEditBrainQueuedResponse(
        job_id=bj.id,
        ai_job_id=ai_job.id,
        project_id=project.id,
        status=bj.status,
        progress=bj.progress,
        stage_message=bj.stage_message,
        capabilities=caps,
    )


@router.get("/capabilities")
async def get_ai_brain_capabilities(
    _user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict[str, Any]:
    """Inspect real host Ollama & Qwen/Qwen3-VL availability before running inference."""
    return inspect_capabilities_sync()


@router.get("/project/{project_id}", response_model=list[AiEditBrainJobRead])
async def list_project_brain_jobs(
    project_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[AiEditBrainJobRead]:
    """List recent Step 9D AI Editing Brain jobs for a project."""
    await _ensure_project(project_id, current_user.user_id, db)
    rows = (
        await db.scalars(
            select(AiEditBrainJob)
            .where(
                AiEditBrainJob.project_id == project_id,
                AiEditBrainJob.owner_id == current_user.user_id,
            )
            .order_by(AiEditBrainJob.created_at.desc())
            .limit(25)
        )
    ).all()
    return [AiEditBrainJobRead.model_validate(r) for r in rows]


@router.post(
    "/suggest",
    response_model=AiEditBrainQueuedResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def suggest_ai_edit(
    payload: AiEditSuggestRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AiEditBrainQueuedResponse:
    """Queue a general natural-language AI editing brain analysis & timeline suggestion job."""
    proj = await _ensure_project(payload.project_id, current_user.user_id, db)
    obj_key = _validate_owned_object_key_optional(payload.object_key, current_user.user_id)
    return await _queue_brain_job(
        db=db,
        owner_id=current_user.user_id,
        project=proj,
        mode="suggest",
        command=payload.command,
        object_key=obj_key,
        options={
            "max_vision_frames": payload.max_vision_frames,
            "aspect_ratio": payload.aspect_ratio,
        },
    )


@router.post(
    "/highlights",
    response_model=AiEditBrainQueuedResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def suggest_ai_highlights(
    payload: AiEditHighlightsRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AiEditBrainQueuedResponse:
    """Queue highlight, hook, and key-moment extraction powered by Qwen + Qwen3-VL + transcripts."""
    proj = await _ensure_project(payload.project_id, current_user.user_id, db)
    obj_key = _validate_owned_object_key_optional(payload.object_key, current_user.user_id)
    cmd = f"{payload.command} (Identify up to {payload.max_highlights} highlights and hooks.)"
    return await _queue_brain_job(
        db=db,
        owner_id=current_user.user_id,
        project=proj,
        mode="highlights",
        command=cmd,
        object_key=obj_key,
        options={"max_vision_frames": payload.max_vision_frames},
    )


@router.post(
    "/shorts",
    response_model=AiEditBrainQueuedResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def suggest_ai_shorts(
    payload: AiEditShortsRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AiEditBrainQueuedResponse:
    """Queue short-form (30s/60s Reels/YouTube Shorts) cut + vertical crop suggestion job."""
    proj = await _ensure_project(payload.project_id, current_user.user_id, db)
    obj_key = _validate_owned_object_key_optional(payload.object_key, current_user.user_id)
    platform_label = "Instagram Reels" if payload.platform == "instagram_reels" else "YouTube Shorts"
    default_cmd = (
        f"Create a {platform_label} edit in {payload.aspect_ratio} aspect ratio "
        f"(maximum target length {payload.target_duration_sec}s, clamped to actual video duration) "
        f"with up to {payload.max_clips} engaging clips and punchy captions."
    )
    return await _queue_brain_job(
        db=db,
        owner_id=current_user.user_id,
        project=proj,
        mode="shorts",
        command=(payload.command or default_cmd),
        object_key=obj_key,
        options={
            "max_vision_frames": payload.max_vision_frames,
            "target_duration_sec": payload.target_duration_sec,
            "platform": payload.platform,
            "aspect_ratio": payload.aspect_ratio,
        },
    )


@router.post("/apply", response_model=AiEditApplyResponse)
async def apply_ai_edit_decision(
    payload: AiEditApplyRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AiEditApplyResponse:
    """
    Non-destructive Accept / Reject / Undo handler for Step 9D AI suggestions:
    - accept: snapshots prior timeline, validates selected operations against allowlisted plan, persists ProjectTimeline & ProjectRevision
    - reject: marks suggestion job rejected without touching timeline or source media
    - undo: restores saved previous_timeline_snapshot & adds rollback revision
    """
    _parse_uuid_or_404(payload.job_id, "AI brain job")
    bj = await db.scalar(
        select(AiEditBrainJob).where(
            AiEditBrainJob.id == payload.job_id,
            AiEditBrainJob.owner_id == current_user.user_id,
        )
    )
    if not bj:
        raise HTTPException(status_code=404, detail="AI brain job not found.")

    tl = await db.scalar(
        select(ProjectTimeline).where(
            ProjectTimeline.project_id == bj.project_id,
            ProjectTimeline.owner_id == current_user.user_id,
        )
    )

    if payload.action == "reject":
        bj.status = "rejected"
        bj.stage_message = "Suggestions rejected by user"
        await db.commit()
        return AiEditApplyResponse(
            job_id=bj.id,
            project_id=bj.project_id,
            action="reject",
            status="rejected",
            timeline_version=tl.version if tl else 1,
            can_undo=bj.previous_timeline_snapshot is not None,
            message="AI suggestions rejected; timeline and source media left untouched.",
            timeline_state=tl.timeline_state if tl else None,
        )

    if payload.action == "undo":
        if bj.previous_timeline_snapshot is None:
            raise HTTPException(status_code=400, detail="No snapshot recorded to undo.")
        if not tl:
            raise HTTPException(status_code=404, detail="Project timeline not found.")
        tl.timeline_state = bj.previous_timeline_snapshot
        tl.version = (tl.version or 1) + 1
        db.add(
            ProjectRevision(
                project_id=bj.project_id,
                owner_id=current_user.user_id,
                version=tl.version,
                label=f"Undo AI Brain: {bj.command[:40]}",
                snapshot=tl.timeline_state,
            )
        )
        bj.status = "reverted"
        bj.stage_message = f"Reverted to pre-AI state (v{tl.version})"
        await db.commit()
        return AiEditApplyResponse(
            job_id=bj.id,
            project_id=bj.project_id,
            action="undo",
            status="reverted",
            timeline_version=tl.version,
            can_undo=False,
            message="Timeline safely restored to pre-AI snapshot.",
            timeline_state=tl.timeline_state,
        )

    # action == "accept"
    if bj.status not in ("completed", "reverted") or not bj.ai_result:
        raise HTTPException(
            status_code=400,
            detail="AI job must be completed with validated suggestions before applying.",
        )

    brain = AiEditingBrainService()
    plan = AiModelStructuredPlan.model_validate(
        {
            k: bj.ai_result[k]
            for k in (
                "summary",
                "overall_confidence",
                "suggested_crop",
                "operations",
                "clips",
                "highlights",
                "hooks",
                "sections",
                "captions",
                "music_placements",
            )
            if k in bj.ai_result
        }
    )

    prev_state = (
        dict(tl.timeline_state)
        if (tl and tl.timeline_state)
        else {"settings": {}, "tracks": [], "clips": []}
    )
    bj.previous_timeline_snapshot = prev_state

    source_dur = float(
        ((bj.ai_result.get("timeline_json") or {}).get("clips") or [{}])[0].get("sourceDurationSec")
        or 15.0
    )
    compiled_timeline = brain.compile_timeline_json(
        plan=plan,
        base_timeline=prev_state,
        primary_object_key=bj.object_key,
        source_duration=source_dur,
        selected_operation_ids=payload.selected_operation_ids,
    )

    if tl:
        tl.timeline_state = compiled_timeline
        tl.version = (tl.version or 1) + 1
    else:
        tl = ProjectTimeline(
            project_id=bj.project_id,
            owner_id=current_user.user_id,
            version=1,
            timeline_state=compiled_timeline,
        )
        db.add(tl)

    db.add(
        ProjectRevision(
            project_id=bj.project_id,
            owner_id=current_user.user_id,
            version=tl.version,
            label=f"AI Brain: {bj.command[:45]}",
            snapshot=compiled_timeline,
        )
    )
    bj.status = "applied"
    bj.applied_version = tl.version
    bj.stage_message = f"Applied cleanly to timeline v{tl.version}"
    await db.commit()

    return AiEditApplyResponse(
        job_id=bj.id,
        project_id=bj.project_id,
        action="accept",
        status="applied",
        timeline_version=tl.version,
        can_undo=True,
        message="Validated AI timeline applied non-destructively (undo available).",
        timeline_state=compiled_timeline,
    )


@router.get("/{job_id}", response_model=AiEditBrainJobRead)
async def get_ai_edit_brain_job(
    job_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AiEditBrainJobRead:
    """Retrieve live progress, sampled vision frames, validated suggestions, and timeline JSON."""
    _parse_uuid_or_404(job_id, "AI brain job")
    row = await db.scalar(
        select(AiEditBrainJob).where(
            AiEditBrainJob.id == job_id,
            AiEditBrainJob.owner_id == current_user.user_id,
        )
    )
    if not row:
        raise HTTPException(status_code=404, detail="AI brain job not found.")
    return AiEditBrainJobRead.model_validate(row)
