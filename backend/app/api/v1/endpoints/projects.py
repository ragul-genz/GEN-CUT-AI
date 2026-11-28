from fastapi import APIRouter, Depends, HTTPException, status

from app.core.security import AuthenticatedUser, get_current_user
from app.schemas.project import ProjectCreate, ProjectRead

router = APIRouter()


@router.get("", response_model=list[ProjectRead])
async def list_projects(
    _user: AuthenticatedUser = Depends(get_current_user),
) -> list[ProjectRead]:
    """List creator projects (database query wired in Phase 2)."""
    return []


@router.post("", response_model=ProjectRead, status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreate,
    _user: AuthenticatedUser = Depends(get_current_user),
) -> ProjectRead:
    """Create a new project (database persistence wired in Phase 2)."""
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail=f"Project persistence for '{payload.title}' is scheduled for Phase 2.",
    )
