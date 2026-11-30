from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import AuthenticatedUser, get_current_user
from app.db.session import get_db
from app.models.job import RenderJob
from app.models.project import Project
from app.models.project_analysis import ProjectAnalysis
from app.models.project_timeline import ProjectRevision, ProjectTimeline
from app.schemas.analysis import (
    AnalysisRunRequest,
    ApprovePlanRequest,
    ProjectAnalysisResponse,
)
from app.schemas.project import ProjectCreate, ProjectRead
from app.schemas.timeline import (
    TimelineExportRequest,
    TimelineExportResponse,
    TimelineResponse,
    TimelineRevisionRead,
    TimelineSaveRequest,
)
from app.services.analysis_service import ReferenceIntelligenceService

router = APIRouter()


@router.get("", response_model=list[ProjectRead])
async def list_projects(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[ProjectRead]:
    """List projects owned by the authenticated user."""
    rows = (
        await db.scalars(
            select(Project)
            .where(Project.owner_id == current_user.user_id)
            .order_by(Project.created_at.desc())
        )
    ).all()
    return [ProjectRead.model_validate(row) for row in rows]


@router.post("", response_model=ProjectRead, status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreate,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProjectRead:
    """Create and persist a new project with uploaded assets and editing configuration."""
    project = Project(
        owner_id=current_user.user_id,
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        category=payload.category,
        editing_style=payload.editing_style,
        aspect_ratio=payload.aspect_ratio,
        export_resolution=payload.export_resolution,
        fps=payload.fps,
        status="draft",
        raw_assets=payload.raw_assets,
        reference_asset=payload.reference_asset,
        instructions=payload.instructions,
        export_settings=payload.export_settings,
    )
    db.add(project)
    await db.commit()
    await db.refresh(project)
    return ProjectRead.model_validate(project)


@router.get("/{project_id}", response_model=ProjectRead)
async def get_project(
    project_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProjectRead:
    """Retrieve a single project owned by the authenticated user."""
    project = await db.scalar(
        select(Project).where(
            Project.id == project_id,
            Project.owner_id == current_user.user_id,
        )
    )
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return ProjectRead.model_validate(project)


def _to_analysis_response(row: ProjectAnalysis) -> ProjectAnalysisResponse:
    from app.core.config import settings

    provider = settings.AI_PROVIDER_NAME if row.ai_backend_connected else "Not Configured"
    disclaimer = (
        "Live AI vision & speech intelligence pipeline active."
        if row.ai_backend_connected
        else (
            "AI vision, speech-to-text, and scene-semantics backend is not connected yet. "
            "Container streams below come from real FFprobe inspection when uploaded locally, "
            "while creative breakdowns and the editing plan use integration-ready preview schemas."
        )
    )
    return ProjectAnalysisResponse(
        project_id=row.project_id,
        ai_backend_connected=row.ai_backend_connected,
        analysis_mode=row.analysis_mode,
        ffprobe_verified=row.ffprobe_verified,
        ai_provider=provider,
        disclaimer=disclaimer,
        prompt=row.prompt,
        reference_analysis=row.reference_analysis,
        raw_analysis=row.raw_analysis,
        editing_plan=row.editing_plan,
        approved=row.approved,
        approved_at=row.approved_at,
        approval_notes=row.approval_notes,
        updated_at=row.updated_at,
    )


async def _get_owned_project(
    project_id: str,
    owner_id: str,
    db: AsyncSession,
) -> Project:
    project = await db.scalar(
        select(Project).where(Project.id == project_id, Project.owner_id == owner_id)
    )
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")
    return project


@router.get("/{project_id}/analysis", response_model=ProjectAnalysisResponse | None)
async def get_project_analysis(
    project_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    allow_empty: bool = Query(default=False),
) -> ProjectAnalysisResponse | None:
    """Fetch existing Reference Video Intelligence report for an owned project."""
    await _get_owned_project(project_id, current_user.user_id, db)
    existing = await db.scalar(
        select(ProjectAnalysis).where(
            ProjectAnalysis.project_id == project_id,
            ProjectAnalysis.owner_id == current_user.user_id,
        )
    )
    if not existing:
        if allow_empty:
            return None
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Analysis has not been run for this project yet.",
        )
    return _to_analysis_response(existing)


@router.post("/{project_id}/analysis", response_model=ProjectAnalysisResponse)
async def run_project_analysis(
    project_id: str,
    payload: AnalysisRunRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProjectAnalysisResponse:
    """
    Run media FFprobe inspection and generate integration-ready Reference
    Analysis, RAW Footage Analysis, and a reviewable AI Editing Plan.
    """
    project = await _get_owned_project(project_id, current_user.user_id, db)

    raw_assets = payload.raw_assets or project.raw_assets
    reference_asset = (
        payload.reference_asset if payload.reference_asset is not None else project.reference_asset
    )
    prompt = (
        payload.prompt.strip()
        if payload.prompt is not None
        else str((project.instructions or {}).get("prompt") or "")
    )

    service = ReferenceIntelligenceService()
    computed = await service.build_analysis(
        raw_assets=raw_assets,
        reference_asset=reference_asset,
        editing_style=project.editing_style,
        aspect_ratio=project.aspect_ratio,
        prompt=prompt,
        instructions=project.instructions,
    )

    if payload.raw_assets:
        project.raw_assets = payload.raw_assets
    if payload.reference_asset is not None:
        project.reference_asset = payload.reference_asset
    if payload.prompt is not None:
        merged_instructions = dict(project.instructions or {})
        merged_instructions["prompt"] = prompt
        project.instructions = merged_instructions

    existing = await db.scalar(
        select(ProjectAnalysis).where(
            ProjectAnalysis.project_id == project_id,
            ProjectAnalysis.owner_id == current_user.user_id,
        )
    )

    if existing:
        existing.prompt = computed["prompt"]
        existing.ai_backend_connected = computed["ai_backend_connected"]
        existing.analysis_mode = computed["analysis_mode"]
        existing.ffprobe_verified = computed["ffprobe_verified"]
        existing.reference_analysis = computed["reference_analysis"]
        existing.raw_analysis = computed["raw_analysis"]
        existing.editing_plan = computed["editing_plan"]
        existing.approved = False
        existing.approved_at = None
        record = existing
    else:
        record = ProjectAnalysis(
            project_id=project.id,
            owner_id=current_user.user_id,
            prompt=computed["prompt"],
            ai_backend_connected=computed["ai_backend_connected"],
            analysis_mode=computed["analysis_mode"],
            ffprobe_verified=computed["ffprobe_verified"],
            reference_analysis=computed["reference_analysis"],
            raw_analysis=computed["raw_analysis"],
            editing_plan=computed["editing_plan"],
            approved=False,
        )
        db.add(record)

    await db.flush()

    from uuid import uuid4
    from app.services.credit_engine import (
        CreditEngine,
        InsufficientCreditsError,
        raise_insufficient_credits_http,
    )
    try:
        await CreditEngine.charge_ai_operation(
            db,
            user_id=current_user.user_id,
            project_id=project.id,
            job_id=record.id,
            operation_type="ai_recommendations",
            model_name="qwen2.5:7b" if computed.get("ai_backend_connected") else "ffprobe-heuristic",
            duration_seconds=0.0,
            idempotency_key=f"project_analysis:{project.id}:{uuid4().hex}",
            details={"analysis_mode": computed.get("analysis_mode")},
        )
    except InsufficientCreditsError as exc:
        await db.rollback()
        raise_insufficient_credits_http(exc)

    await db.refresh(record)
    return _to_analysis_response(record)


@router.post("/{project_id}/analysis/approve", response_model=ProjectAnalysisResponse)
async def approve_project_analysis_plan(
    project_id: str,
    payload: ApprovePlanRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProjectAnalysisResponse:
    """Persist user-reviewed editing plan decisions and mark approved before editing."""
    project = await _get_owned_project(project_id, current_user.user_id, db)
    existing = await db.scalar(
        select(ProjectAnalysis).where(
            ProjectAnalysis.project_id == project_id,
            ProjectAnalysis.owner_id == current_user.user_id,
        )
    )
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Run analysis before approving an editing plan.",
        )

    existing.editing_plan = [item.model_dump() for item in payload.plan_items]
    existing.approved = True
    existing.approved_at = datetime.now(timezone.utc)
    existing.approval_notes = payload.approval_notes.strip() if payload.approval_notes else None
    project.status = "ready"

    await db.commit()
    await db.refresh(existing)
    return _to_analysis_response(existing)


async def _fetch_revisions(
    project_id: str,
    owner_id: str,
    db: AsyncSession,
) -> list[TimelineRevisionRead]:
    rows = (
        await db.scalars(
            select(ProjectRevision)
            .where(
                ProjectRevision.project_id == project_id,
                ProjectRevision.owner_id == owner_id,
            )
            .order_by(ProjectRevision.version.desc(), ProjectRevision.created_at.desc())
            .limit(20)
        )
    ).all()
    return [TimelineRevisionRead.model_validate(r) for r in rows]


@router.get("/{project_id}/timeline", response_model=TimelineResponse)
async def get_project_timeline(
    project_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TimelineResponse:
    """Return persisted timeline JSON and recent revision snapshots for an owned project."""
    project = await _get_owned_project(project_id, current_user.user_id, db)
    existing = await db.scalar(
        select(ProjectTimeline).where(
            ProjectTimeline.project_id == project_id,
            ProjectTimeline.owner_id == current_user.user_id,
        )
    )
    if not existing:
        existing = ProjectTimeline(
            project_id=project.id,
            owner_id=current_user.user_id,
            version=1,
            timeline_state={},
        )
        db.add(existing)
        await db.commit()
        await db.refresh(existing)

    revisions = await _fetch_revisions(project_id, current_user.user_id, db)
    return TimelineResponse(
        project_id=existing.project_id,
        version=existing.version,
        timeline_state=existing.timeline_state,
        revisions=revisions,
        updated_at=existing.updated_at,
    )


@router.put("/{project_id}/timeline", response_model=TimelineResponse)
async def save_project_timeline(
    project_id: str,
    payload: TimelineSaveRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TimelineResponse:
    """Persist timeline edits and optionally append an immutable revision snapshot."""
    project = await _get_owned_project(project_id, current_user.user_id, db)
    existing = await db.scalar(
        select(ProjectTimeline).where(
            ProjectTimeline.project_id == project_id,
            ProjectTimeline.owner_id == current_user.user_id,
        )
    )

    if payload.title:
        project.title = payload.title.strip()
    seq_settings = payload.timeline_state.get("settings")
    if isinstance(seq_settings, dict):
        if seq_settings.get("aspectRatio") in ("16:9", "9:16", "1:1", "4:5"):
            project.aspect_ratio = seq_settings["aspectRatio"]
        if seq_settings.get("resolution") in ("720p", "1080p", "4K"):
            project.export_resolution = seq_settings["resolution"]
        if isinstance(seq_settings.get("fps"), int) and 24 <= seq_settings["fps"] <= 120:
            project.fps = seq_settings["fps"]

    if existing:
        next_version = existing.version + 1
        existing.version = next_version
        existing.timeline_state = payload.timeline_state
        timeline_row = existing
    else:
        next_version = 1
        timeline_row = ProjectTimeline(
            project_id=project.id,
            owner_id=current_user.user_id,
            version=next_version,
            timeline_state=payload.timeline_state,
        )
        db.add(timeline_row)

    if payload.create_revision:
        db.add(
            ProjectRevision(
                project_id=project.id,
                owner_id=current_user.user_id,
                version=next_version,
                label=payload.revision_label.strip() or f"Revision v{next_version}",
                snapshot=payload.timeline_state,
            )
        )

    await db.commit()
    await db.refresh(timeline_row)
    revisions = await _fetch_revisions(project_id, current_user.user_id, db)
    return TimelineResponse(
        project_id=timeline_row.project_id,
        version=timeline_row.version,
        timeline_state=timeline_row.timeline_state,
        revisions=revisions,
        updated_at=timeline_row.updated_at,
    )


@router.post("/{project_id}/timeline/revisions/{revision_id}/restore", response_model=TimelineResponse)
async def restore_timeline_revision(
    project_id: str,
    revision_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TimelineResponse:
    """Restore a saved timeline revision snapshot cleanly and append a restore entry."""
    await _get_owned_project(project_id, current_user.user_id, db)
    revision = await db.scalar(
        select(ProjectRevision).where(
            ProjectRevision.id == revision_id,
            ProjectRevision.project_id == project_id,
            ProjectRevision.owner_id == current_user.user_id,
        )
    )
    if not revision:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Revision not found.")

    timeline_row = await db.scalar(
        select(ProjectTimeline).where(
            ProjectTimeline.project_id == project_id,
            ProjectTimeline.owner_id == current_user.user_id,
        )
    )
    next_version = (timeline_row.version + 1) if timeline_row else 1
    if timeline_row:
        timeline_row.version = next_version
        timeline_row.timeline_state = revision.snapshot
    else:
        timeline_row = ProjectTimeline(
            project_id=project_id,
            owner_id=current_user.user_id,
            version=next_version,
            timeline_state=revision.snapshot,
        )
        db.add(timeline_row)

    db.add(
        ProjectRevision(
            project_id=project_id,
            owner_id=current_user.user_id,
            version=next_version,
            label=f"Restored v{revision.version} ({revision.label})",
            snapshot=revision.snapshot,
        )
    )
    await db.commit()
    await db.refresh(timeline_row)
    revisions = await _fetch_revisions(project_id, current_user.user_id, db)
    return TimelineResponse(
        project_id=timeline_row.project_id,
        version=timeline_row.version,
        timeline_state=timeline_row.timeline_state,
        revisions=revisions,
        updated_at=timeline_row.updated_at,
    )


@router.post("/{project_id}/timeline/export", response_model=TimelineExportResponse)
async def queue_timeline_export(
    project_id: str,
    payload: TimelineExportRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TimelineExportResponse:
    """Queue an FFmpeg render job record in PostgreSQL for the active timeline."""
    project = await _get_owned_project(project_id, current_user.user_id, db)
    job = RenderJob(
        project_id=project.id,
        job_type="export",
        status="queued",
        progress=0,
        output_key=f"exports/{project.id}/master_{payload.resolution}_{payload.fps}fps.{payload.format}",
    )
    project.status = "processing"
    db.add(job)
    await db.flush()

    from app.services.credit_engine import (
        CreditEngine,
        InsufficientCreditsError,
        raise_insufficient_credits_http,
    )
    try:
        await CreditEngine.charge_render_operation(
            db,
            user_id=current_user.user_id,
            project_id=project.id,
            render_job_id=job.id,
            resolution=payload.resolution,
            aspect_ratio=payload.aspect_ratio,
            fps=payload.fps,
            duration_seconds=0.0,
            idempotency_key=f"timeline_export:{job.id}",
            details={"format": payload.format},
        )
    except InsufficientCreditsError as exc:
        await db.rollback()
        raise_insufficient_credits_http(exc)

    await db.refresh(job)
    return TimelineExportResponse(
        job_id=job.id,
        project_id=project.id,
        status=job.status,
        message=(
            f"Export job queued ({payload.aspect_ratio}, {payload.resolution} @ {payload.fps} FPS, {payload.format.upper()}). "
            "Celery FFmpeg worker execution runs in Phase 4."
        ),
    )
