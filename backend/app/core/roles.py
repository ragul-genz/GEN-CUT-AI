from enum import StrEnum


class UserRole(StrEnum):
    """Canonical RBAC roles across GEN CUT AI."""

    USER = "user"
    SUPER_ADMIN = "super_admin"
    ADMIN = "admin"
    SUPPORT = "support"
    FINANCE_MANAGER = "finance_manager"


ADMIN_PORTAL_ROLES: tuple[UserRole, ...] = (
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.SUPPORT,
    UserRole.FINANCE_MANAGER,
)

ROLE_PERMISSIONS: dict[UserRole, frozenset[str]] = {
    UserRole.USER: frozenset({
        "projects:read",
        "projects:write",
        "editor:access",
        "exports:render",
        "billing:self",
    }),
    UserRole.SUPPORT: frozenset({
        "projects:read",
        "admin:read",
        "admin:users:read",
        "admin:jobs:read",
        "admin:support",
    }),
    UserRole.FINANCE_MANAGER: frozenset({
        "projects:read",
        "admin:read",
        "admin:finance",
        "admin:analytics",
    }),
    UserRole.ADMIN: frozenset({
        "projects:read",
        "projects:write",
        "editor:access",
        "exports:render",
        "billing:self",
        "admin:read",
        "admin:users:read",
        "admin:users:write",
        "admin:jobs:read",
        "admin:jobs:write",
        "admin:finance",
        "admin:analytics",
        "admin:support",
    }),
    UserRole.SUPER_ADMIN: frozenset({
        "projects:read",
        "projects:write",
        "editor:access",
        "exports:render",
        "billing:self",
        "admin:read",
        "admin:users:read",
        "admin:users:write",
        "admin:roles:manage",
        "admin:jobs:read",
        "admin:jobs:write",
        "admin:finance",
        "admin:analytics",
        "admin:support",
    }),
}


def get_permissions_for_role(role: str) -> list[str]:
    try:
        parsed = UserRole(role)
    except ValueError:
        return []
    return sorted(ROLE_PERMISSIONS.get(parsed, frozenset()))


def role_has_permission(role: str, permission: str) -> bool:
    try:
        parsed = UserRole(role)
    except ValueError:
        return False
    return permission in ROLE_PERMISSIONS.get(parsed, frozenset())
