"""AI Provider management and real connection testing routes."""
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.app.database.session import get_db
from backend.app.models.entities import AIModel, AuditLog, HealthCheck, Provider, Proxy, User
from backend.app.providers.adapters import get_adapter
from backend.app.schemas.common import ProviderCreate, ProviderTestRequest, ProviderUpdate
from backend.app.security.auth import get_current_user, require_role
from backend.app.security.crypto import decrypt_secret

router = APIRouter(prefix="/api/providers", tags=["AI Providers"])


def _serialize_provider(p: Provider) -> dict:
    return {
        "id": p.id,
        "name": p.name,
        "adapter_type": p.adapter_type,
        "base_url": p.base_url,
        "auth_scheme": p.auth_scheme,
        "enabled": p.enabled,
        "priority": p.priority,
        "rate_limit_rpm": p.rate_limit_rpm,
        "timeout_seconds": p.timeout_seconds,
        "health_status": p.health_status,
        "last_checked_at": p.last_checked_at,
        "last_error": p.last_error,
        "models": [
            {
                "id": m.model_id,
                "display_name": m.display_name,
                "context_window": m.context_window,
                "supports_streaming": m.supports_streaming,
                "input_cost_per_1k": m.input_cost_per_1k,
                "output_cost_per_1k": m.output_cost_per_1k,
                "enabled": m.enabled,
            }
            for m in p.models
        ],
    }


@router.get("")
async def list_providers(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Provider).options(selectinload(Provider.models)).order_by(Provider.priority))
    return [_serialize_provider(p) for p in res.scalars().all()]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_provider(
    payload: ProviderCreate,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    existing = await db.execute(select(Provider).where(Provider.id == payload.id))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Provider ID already exists")
    provider = Provider(
        id=payload.id,
        name=payload.name,
        adapter_type=payload.adapter_type,
        base_url=payload.base_url,
        auth_scheme=payload.auth_scheme,
        priority=payload.priority,
        rate_limit_rpm=payload.rate_limit_rpm,
        timeout_seconds=payload.timeout_seconds,
        enabled=payload.enabled,
        health_status="unconfigured",
    )
    db.add(provider)
    db.add(
        AuditLog(
            actor=user.email,
            action="provider.create",
            resource_type="provider",
            resource_id=provider.id,
            details=f"Added provider {provider.name} ({provider.adapter_type})",
            tone="cyan",
        )
    )
    await db.commit()
    res = await db.execute(select(Provider).options(selectinload(Provider.models)).where(Provider.id == provider.id))
    return _serialize_provider(res.scalar_one())


@router.patch("/{provider_id}")
async def update_provider(
    provider_id: str,
    payload: ProviderUpdate,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Provider).options(selectinload(Provider.models)).where(Provider.id == provider_id))
    provider = res.scalar_one_or_none()
    if not provider:
        raise HTTPException(status_code=404, detail="Provider not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(provider, field, value)
    await db.commit()
    await db.refresh(provider)
    return _serialize_provider(provider)


@router.post("/{provider_id}/test")
async def test_provider_connection(
    provider_id: str,
    payload: ProviderTestRequest,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Provider).options(selectinload(Provider.models)).where(Provider.id == provider_id))
    provider = res.scalar_one_or_none()
    if not provider:
        raise HTTPException(status_code=404, detail="Provider not found")

    proxy_url = None
    if payload.proxy_id:
        px_res = await db.execute(select(Proxy).where(Proxy.id == payload.proxy_id))
        px = px_res.scalar_one_or_none()
        if px:
            auth = ""
            if px.username and px.encrypted_password:
                auth = f"{px.username}:{decrypt_secret(px.encrypted_password)}@"
            proxy_url = f"{px.protocol}://{auth}{px.host}:{px.port}"

    adapter = get_adapter(provider.adapter_type)
    v = await adapter.verify(provider.base_url, payload.api_key, proxy_url=proxy_url, timeout=provider.timeout_seconds)

    provider.health_status = "ready" if v.ok else "error"
    provider.last_checked_at = datetime.now(timezone.utc)
    provider.last_error = v.error

    # Sync discovered models if any
    if v.ok and v.models:
        existing_ids = {m.model_id for m in provider.models}
        for model_id in v.models[:20]:
            if model_id not in existing_ids:
                db.add(
                    AIModel(
                        provider_id=provider.id,
                        model_id=model_id,
                        display_name=model_id,
                    )
                )

    db.add(
        HealthCheck(
            target_type="provider",
            target_id=provider.id,
            status=provider.health_status,
            latency_ms=v.latency_ms,
            message=v.error or f"Discovered {len(v.models)} models",
        )
    )
    await db.commit()
    return {
        "ok": v.ok,
        "status": v.status,
        "latency_ms": v.latency_ms,
        "models_discovered": v.models,
        "error": v.error,
    }
