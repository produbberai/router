"""Authentication and API Key management routes."""
from datetime import datetime, timezone
import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.app.database.session import get_db
from backend.app.models.entities import ApiKey, AuditLog, User
from backend.app.schemas.common import ApiKeyCreate, LoginRequest, TokenResponse
from backend.app.security.auth import create_access_token, get_current_user, require_role
from backend.app.security.crypto import generate_api_key, verify_password

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)):
    stmt = select(User).options(selectinload(User.role)).where(User.email == payload.email)
    res = await db.execute(stmt)
    user = res.scalar_one_or_none()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled")

    user.last_login_at = datetime.now(timezone.utc)
    role_name = user.role.name if user.role else "viewer"
    token = create_access_token(subject=user.email, role=role_name)
    db.add(
        AuditLog(
            actor=user.email,
            action="user.login",
            resource_type="user",
            resource_id=str(user.id),
            details="User authenticated via JWT",
            tone="cyan",
        )
    )
    return TokenResponse(
        access_token=token,
        user={"id": user.id, "email": user.email, "username": user.username, "role": role_name},
    )


@router.get("/me")
async def get_me(user: User = Depends(get_current_user)):
    return {
        "id": user.id,
        "email": user.email,
        "username": user.username,
        "role": user.role.name if user.role else "viewer",
        "is_active": user.is_active,
    }


@router.get("/api-keys")
async def list_api_keys(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(ApiKey).where(ApiKey.user_id == user.id).order_by(ApiKey.created_at.desc()))
    keys = res.scalars().all()
    return [
        {
            "id": k.id,
            "name": k.name,
            "key_prefix": k.key_prefix,
            "rate_limit_rpm": k.rate_limit_rpm,
            "enabled": k.enabled,
            "last_used_at": k.last_used_at,
            "created_at": k.created_at,
        }
        for k in keys
    ]


@router.post("/api-keys", status_code=status.HTTP_201_CREATED)
async def create_api_key(
    payload: ApiKeyCreate,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    raw_key, prefix, key_hash = generate_api_key()
    key = ApiKey(
        id=f"key-{uuid.uuid4().hex[:8]}",
        user_id=user.id,
        name=payload.name,
        key_prefix=prefix,
        key_hash=key_hash,
        rate_limit_rpm=payload.rate_limit_rpm,
        enabled=True,
    )
    db.add(key)
    db.add(
        AuditLog(
            actor=user.email,
            action="api_key.create",
            resource_type="api_key",
            resource_id=key.id,
            details=f"Created gateway API key {payload.name} ({prefix}...)",
            tone="violet",
        )
    )
    return {
        "id": key.id,
        "name": key.name,
        "key_prefix": prefix,
        "raw_key": raw_key,  # Returned once at creation time only
        "rate_limit_rpm": key.rate_limit_rpm,
    }


@router.post("/api-keys/{key_id}/rotate")
async def rotate_api_key(
    key_id: str,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(ApiKey).where(ApiKey.id == key_id, ApiKey.user_id == user.id))
    key = res.scalar_one_or_none()
    if not key:
        raise HTTPException(status_code=404, detail="API key not found")
    raw_key, prefix, key_hash = generate_api_key()
    key.key_prefix = prefix
    key.key_hash = key_hash
    db.add(
        AuditLog(
            actor=user.email,
            action="api_key.rotate",
            resource_type="api_key",
            resource_id=key.id,
            details=f"Rotated gateway API key {key.name}",
            tone="amber",
        )
    )
    return {"id": key.id, "key_prefix": prefix, "raw_key": raw_key}


@router.delete("/api-keys/{key_id}")
async def delete_api_key(
    key_id: str,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(ApiKey).where(ApiKey.id == key_id, ApiKey.user_id == user.id))
    key = res.scalar_one_or_none()
    if not key:
        raise HTTPException(status_code=404, detail="API key not found")
    await db.delete(key)
    return {"deleted": True, "id": key_id}
