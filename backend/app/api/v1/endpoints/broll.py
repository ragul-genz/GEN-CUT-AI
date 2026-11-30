from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import AuthenticatedUser, get_current_user
from app.db.session import get_db
from app.models.broll import BrollAsset
from app.schemas.broll import (
    BROLL_CATEGORIES,
    BrollAssetRead,
    BrollListResponse,
    BrollRecommendRequest,
    BrollRecommendResponse,
)
from app.services.broll_service import (
    ensure_broll_catalog_seeded,
    list_broll_assets,
    recommend_broll_for_context,
    set_broll_favourite,
)
from app.services.storage_service import FileValidationError, StorageNotConnectedError, StorageService

router = APIRouter()


@router.get("/categories", response_model=list[str])
async def get_broll_categories() -> list[str]:
    """Return all 10 curated B-Roll categories."""
    return list(BROLL_CATEGORIES)


@router.get("", response_model=BrollListResponse)
async def list_broll(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    category: str | None = Query(default=None),
    q: str | None = Query(default=None),
    favourites_only: bool = Query(default=False),
    aspect_ratio: str | None = Query(default=None),
) -> BrollListResponse:
    """List curated studio B-Roll clips with category/search/favourite filtering."""
    return await list_broll_assets(
        db,
        current_user.user_id,
        category=category,
        query=q,
        favourites_only=favourites_only,
        aspect_ratio=aspect_ratio,
    )


@router.post("/{broll_id}/favourite", response_model=BrollAssetRead)
async def favourite_broll(
    broll_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BrollAssetRead:
    """Persist a B-Roll clip in the authenticated user's favourites."""
    updated = await set_broll_favourite(db, current_user.user_id, broll_id, True)
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="B-Roll asset not found.")
    return updated


@router.delete("/{broll_id}/favourite", response_model=BrollAssetRead)
async def unfavourite_broll(
    broll_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BrollAssetRead:
    """Remove a B-Roll clip from the authenticated user's favourites."""
    updated = await set_broll_favourite(db, current_user.user_id, broll_id, False)
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="B-Roll asset not found.")
    return updated


@router.post("/recommend", response_model=BrollRecommendResponse)
async def recommend_broll(
    payload: BrollRecommendRequest,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BrollRecommendResponse:
    """Context-aware AI B-Roll recommendation matching subject, spoken topic, mood, pacing, and continuity."""
    return await recommend_broll_for_context(db, current_user.user_id, payload)


@router.get("/{broll_id}/stream")
async def stream_broll_clip(
    broll_id: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> FileResponse:
    """Stream a curated B-Roll clip MP4."""
    await ensure_broll_catalog_seeded(db)
    asset = await db.scalar(select(BrollAsset).where(BrollAsset.id == broll_id))
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="B-Roll asset not found.")
    storage = StorageService()
    try:
        local_path = storage.resolve_local_path(asset.object_key)
    except (FileValidationError, StorageNotConnectedError, FileNotFoundError) as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return FileResponse(path=local_path, media_type="video/mp4")
