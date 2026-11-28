from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.roles import ADMIN_PORTAL_ROLES, UserRole, get_permissions_for_role
from app.core.security import AuthenticatedUser, require_permission, require_role
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import AuthUserRead

router = APIRouter()


class RoleUpdateRequest(BaseModel):
    role: UserRole


@router.get("/overview")
async def get_admin_overview(
    admin_user: Annotated[
        AuthenticatedUser,
        Depends(require_role(*ADMIN_PORTAL_ROLES)),
    ],
) -> dict[str, object]:
    """Server-side RBAC gate for all admin-portal roles."""
    return {
        "status": "authorized",
        "admin_id": admin_user.user_id,
        "role": admin_user.role,
        "permissions": get_permissions_for_role(admin_user.role),
    }


@router.get("/users", response_model=list[AuthUserRead])
async def list_admin_users(
    _admin: Annotated[AuthenticatedUser, Depends(require_permission("admin:users:read"))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[AuthUserRead]:
    """List tenant users (Super Admin, Admin, Support)."""
    rows = (await db.scalars(select(User).order_by(User.created_at.desc()).limit(100))).all()
    return [AuthUserRead.model_validate(u) for u in rows]


@router.patch("/users/{user_id}/role", response_model=AuthUserRead)
async def update_user_role(
    user_id: str,
    payload: RoleUpdateRequest,
    _super_admin: Annotated[AuthenticatedUser, Depends(require_role(UserRole.SUPER_ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthUserRead:
    """Assign RBAC roles (strictly restricted to Super Admin)."""
    target = await db.scalar(select(User).where(User.id == user_id))
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    target.role = payload.role.value
    await db.commit()
    await db.refresh(target)
    return AuthUserRead.model_validate(target)


@router.get("/jobs")
async def get_admin_jobs(
    admin_user: Annotated[AuthenticatedUser, Depends(require_permission("admin:jobs:read"))],
) -> dict[str, object]:
    """Render queue telemetry (Super Admin, Admin, Support)."""
    return {
        "authorized_role": admin_user.role,
        "queues": ["video.probe_media", "video.render_timeline"],
        "status": "operational",
    }


@router.get("/finance")
async def get_admin_finance(
    admin_user: Annotated[AuthenticatedUser, Depends(require_permission("admin:finance"))],
) -> dict[str, object]:
    """Revenue, billing, and credit ledger overview (Super Admin, Admin, Finance Manager)."""
    return {
        "authorized_role": admin_user.role,
        "currency": "USD",
        "billing_status": "ready",
    }
