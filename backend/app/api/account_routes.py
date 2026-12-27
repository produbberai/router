"""GodMode Account Pool CRUD, encrypted credential storage, import/export, and verification."""
import csv
from datetime import datetime, timezone
import io
import json
from typing import Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.app.database.session import get_db
from backend.app.models.entities import (
    Account,
    AuditLog,
    EncryptedCredential,
    HealthCheck,
    Provider,
    Proxy,
    User,
)
from backend.app.providers.adapters import get_adapter
from backend.app.schemas.common import (
    AccountBulkIds,
    AccountCreate,
    AccountImportPayload,
    AccountUpdate,
)
from backend.app.security.auth import get_current_user, require_role
from backend.app.security.crypto import decrypt_secret, encrypt_secret, mask_email, mask_secret
from backend.app.websocket.hub import telemetry_hub

router = APIRouter(prefix="/api/accounts", tags=["Account Pool"])


def _serialize_account(acc: Account) -> dict:
    cred_preview = acc.credentials[0].masked_preview if acc.credentials else ""
    return {
        "id": acc.id,
        "provider_id": acc.provider_id,
        "proxy_id": acc.proxy_id,
        "label": acc.label,
        "masked_identity": acc.masked_identity,
        "auth_method": acc.auth_method,
        "credential_preview": cred_preview,
        "status": acc.status if acc.enabled else "Disabled",
        "enabled": acc.enabled,
        "priority": acc.priority,
        "concurrency_limit": acc.concurrency_limit,
        "active_requests": acc.active_requests,
        "rate_limit_rpm": acc.rate_limit_rpm,
        "usage_count": acc.usage_count,
        "usage_limit": acc.usage_limit,
        "avg_latency_ms": acc.avg_latency_ms,
        "available_models": acc.available_models,
        "last_verified_at": acc.last_verified_at,
        "last_error": acc.last_error,
        "created_at": acc.created_at,
    }


@router.get("")
async def list_accounts(
    search: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    provider_id: Optional[str] = Query(default=None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Account).options(selectinload(Account.credentials)).order_by(Account.created_at.desc())
    if provider_id:
        stmt = stmt.where(Account.provider_id == provider_id)
    res = await db.execute(stmt)
    accounts = res.scalars().all()

    items = [_serialize_account(a) for a in accounts]
    if status_filter and status_filter != "All":
        items = [i for i in items if i["status"] == status_filter]
    if search:
        q = search.lower()
        items = [
            i
            for i in items
            if q in i["label"].lower()
            or q in i["masked_identity"].lower()
            or q in i["provider_id"].lower()
            or q in i["id"].lower()
        ]
    return items


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_account(
    payload: AccountCreate,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    prov_res = await db.execute(select(Provider).where(Provider.id == payload.provider_id))
    provider = prov_res.scalar_one_or_none()
    if not provider:
        raise HTTPException(status_code=404, detail=f"Provider '{payload.provider_id}' not found")

    acc_id = f"acc-{uuid.uuid4().hex[:8]}"
    initial_status = "Ready" if (payload.enabled and (payload.secret or payload.auth_method == "none")) else (
        "Disabled" if not payload.enabled else "Unauthorized"
    )
    account = Account(
        id=acc_id,
        provider_id=payload.provider_id,
        proxy_id=payload.proxy_id,
        label=payload.label,
        masked_identity=mask_email(payload.identity),
        auth_method=payload.auth_method,
        status=initial_status,
        enabled=payload.enabled,
        priority=payload.priority,
        concurrency_limit=payload.concurrency_limit,
        rate_limit_rpm=payload.rate_limit_rpm,
        usage_limit=payload.usage_limit,
        available_models=payload.available_models,
    )
    db.add(account)
    await db.flush()

    if payload.secret:
        db.add(
            EncryptedCredential(
                account_id=account.id,
                credential_type=payload.auth_method,
                encrypted_payload=encrypt_secret(payload.secret),
                masked_preview=mask_secret(payload.secret),
            )
        )

    db.add(
        AuditLog(
            actor=user.email,
            action="account.create",
            resource_type="account",
            resource_id=account.id,
            details=f"Added {provider.name} account '{payload.label}' ({account.masked_identity})",
            tone="cyan",
        )
    )
    await db.commit()
    res = await db.execute(select(Account).options(selectinload(Account.credentials)).where(Account.id == acc_id))
    created = res.scalar_one()
    await telemetry_hub.broadcast("account_update", _serialize_account(created))
    return _serialize_account(created)


@router.patch("/{account_id}")
async def update_account(
    account_id: str,
    payload: AccountUpdate,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Account).options(selectinload(Account.credentials)).where(Account.id == account_id)
    )
    account = res.scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")

    if payload.label is not None:
        account.label = payload.label
    if payload.identity is not None:
        account.masked_identity = mask_email(payload.identity)
    if payload.priority is not None:
        account.priority = payload.priority
    if payload.concurrency_limit is not None:
        account.concurrency_limit = payload.concurrency_limit
    if payload.rate_limit_rpm is not None:
        account.rate_limit_rpm = payload.rate_limit_rpm
    if payload.usage_limit is not None:
        account.usage_limit = payload.usage_limit
    if payload.proxy_id is not None:
        account.proxy_id = payload.proxy_id or None
    if payload.available_models is not None:
        account.available_models = payload.available_models
    if payload.enabled is not None:
        account.enabled = payload.enabled
        account.status = "Ready" if payload.enabled else "Disabled"

    if payload.secret:
        if account.credentials:
            cred = account.credentials[0]
            cred.encrypted_payload = encrypt_secret(payload.secret)
            cred.masked_preview = mask_secret(payload.secret)
            cred.key_version += 1
            cred.rotated_at = datetime.now(timezone.utc)
        else:
            db.add(
                EncryptedCredential(
                    account_id=account.id,
                    credential_type=account.auth_method,
                    encrypted_payload=encrypt_secret(payload.secret),
                    masked_preview=mask_secret(payload.secret),
                )
            )

    db.add(
        AuditLog(
            actor=user.email,
            action="account.update",
            resource_type="account",
            resource_id=account.id,
            details=f"Updated account '{account.label}'",
            tone="violet",
        )
    )
    await db.commit()
    await db.refresh(account)
    data = _serialize_account(account)
    await telemetry_hub.broadcast("account_update", data)
    return data


@router.delete("/{account_id}")
async def delete_account(
    account_id: str,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Account).where(Account.id == account_id))
    account = res.scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")
    label = account.label
    await db.delete(account)
    db.add(
        AuditLog(
            actor=user.email,
            action="account.delete",
            resource_type="account",
            resource_id=account_id,
            details=f"Deleted account '{label}'",
            tone="red",
        )
    )
    await telemetry_hub.broadcast("account_deleted", {"id": account_id})
    return {"deleted": True, "id": account_id}


async def _verify_single_account(db: AsyncSession, account: Account) -> dict:
    prov_res = await db.execute(select(Provider).where(Provider.id == account.provider_id))
    provider = prov_res.scalar_one_or_none()
    if not provider:
        account.status = "Error"
        account.last_error = "Provider missing"
        return _serialize_account(account)

    secret = None
    if account.credentials:
        secret = decrypt_secret(account.credentials[0].encrypted_payload)

    proxy_url = None
    if account.proxy_id:
        px_res = await db.execute(select(Proxy).where(Proxy.id == account.proxy_id, Proxy.enabled.is_(True)))
        px = px_res.scalar_one_or_none()
        if px:
            auth = ""
            if px.username and px.encrypted_password:
                auth = f"{px.username}:{decrypt_secret(px.encrypted_password)}@"
            proxy_url = f"{px.protocol}://{auth}{px.host}:{px.port}"

    adapter = get_adapter(provider.adapter_type)
    result = await adapter.verify(provider.base_url, secret, proxy_url=proxy_url, timeout=15)

    account.status = result.status if account.enabled else "Disabled"
    account.avg_latency_ms = result.latency_ms
    account.last_verified_at = datetime.now(timezone.utc)
    account.last_error = result.error
    if result.ok:
        account.consecutive_failures = 0
        account.circuit_open_until = None
        if result.models:
            account.available_models = result.models
    db.add(
        HealthCheck(
            target_type="account",
            target_id=account.id,
            status=account.status,
            latency_ms=result.latency_ms,
            message=result.error or "Verified OK",
        )
    )
    return _serialize_account(account)


@router.post("/{account_id}/verify")
async def verify_account(
    account_id: str,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Account).options(selectinload(Account.credentials)).where(Account.id == account_id)
    )
    account = res.scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=404, detail="Account not found")
    data = await _verify_single_account(db, account)
    db.add(
        AuditLog(
            actor=user.email,
            action="account.verify",
            resource_type="account",
            resource_id=account.id,
            details=f"Verified '{account.label}' -> {data['status']} ({data['avg_latency_ms']}ms)",
            tone="cyan" if data["status"] == "Ready" else "amber",
        )
    )
    await db.commit()
    await telemetry_hub.broadcast("account_update", data)
    return data


@router.post("/verify-batch")
async def verify_batch(
    payload: AccountBulkIds,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Account).options(selectinload(Account.credentials))
    if payload.account_ids:
        stmt = stmt.where(Account.id.in_(payload.account_ids))
    res = await db.execute(stmt)
    accounts = res.scalars().all()
    results = []
    for acc in accounts:
        if not acc.enabled:
            continue
        results.append(await _verify_single_account(db, acc))
    await db.commit()
    await telemetry_hub.broadcast("accounts_batch_verified", {"count": len(results)})
    return {"verified": len(results), "accounts": results}


@router.post("/import")
async def import_accounts(
    payload: AccountImportPayload,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    rows: list[dict] = []
    if payload.format == "json":
        try:
            parsed = json.loads(payload.content)
            rows = parsed if isinstance(parsed, list) else [parsed]
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=400, detail=f"Invalid JSON: {exc}") from exc
    else:
        reader = csv.DictReader(io.StringIO(payload.content))
        rows = list(reader)

    if not rows:
        raise HTTPException(status_code=400, detail="No account records found in import payload")

    imported = []
    errors = []
    for idx, row in enumerate(rows):
        provider_id = (row.get("provider_id") or row.get("provider") or "").strip().lower()
        label = (row.get("label") or f"Imported #{idx + 1}").strip()
        identity = (row.get("identity") or row.get("email") or row.get("username") or label).strip()
        secret = (row.get("secret") or row.get("api_key") or row.get("token") or "").strip()
        auth_method = (row.get("auth_method") or "api_key").strip()
        if auth_method not in ("api_key", "session_token", "oauth_token", "none"):
            auth_method = "api_key"

        prov_res = await db.execute(select(Provider).where(Provider.id == provider_id))
        if not prov_res.scalar_one_or_none():
            errors.append({"row": idx + 1, "error": f"Unknown provider '{provider_id}'"})
            continue

        acc_id = f"acc-{uuid.uuid4().hex[:8]}"
        acc = Account(
            id=acc_id,
            provider_id=provider_id,
            label=label,
            masked_identity=mask_email(identity),
            auth_method=auth_method,
            status="Ready" if secret else "Unauthorized",
            enabled=True,
        )
        db.add(acc)
        await db.flush()
        if secret:
            db.add(
                EncryptedCredential(
                    account_id=acc.id,
                    credential_type=auth_method,
                    encrypted_payload=encrypt_secret(secret),
                    masked_preview=mask_secret(secret),
                )
            )
        imported.append(acc.id)

    db.add(
        AuditLog(
            actor=user.email,
            action="account.import",
            resource_type="account",
            details=f"Imported {len(imported)} accounts ({len(errors)} skipped)",
            tone="violet",
        )
    )
    await db.commit()
    return {"imported_count": len(imported), "imported_ids": imported, "errors": errors}


@router.get("/export")
async def export_account_metadata(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Export sanitized account metadata only (never exports secrets)."""
    res = await db.execute(select(Account).options(selectinload(Account.credentials)))
    accounts = res.scalars().all()
    return [_serialize_account(a) for a in accounts]
