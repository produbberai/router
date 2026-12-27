"""Tasks, Workers, Proxies, Analytics, Logs, Settings, and Live Network Topology routes."""
from datetime import datetime, timezone
import time
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.database.session import get_db
from backend.app.models.entities import (
    Account,
    AuditLog,
    GatewayRequest,
    Provider,
    Proxy,
    SystemSetting,
    TaskItem,
    UsageRecord,
    User,
    WorkerNode,
)
from backend.app.schemas.common import ProxyCreate, SettingUpdate, TaskCreate
from backend.app.security.auth import get_current_user, require_role
from backend.app.security.crypto import decrypt_secret, encrypt_secret
from backend.app.websocket.hub import telemetry_hub
from backend.app.workers.queue_manager import new_task_id, task_queue_manager

router = APIRouter(tags=["Operations & Telemetry"])


# ---------------------------------------------------------------------------
# Tasks & Workers
# ---------------------------------------------------------------------------
@router.get("/api/tasks")
async def list_tasks(
    status_filter: str | None = Query(default=None, alias="status"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(TaskItem).order_by(TaskItem.created_at.desc()).limit(100)
    if status_filter and status_filter != "All":
        stmt = stmt.where(TaskItem.status == status_filter.lower())
    res = await db.execute(stmt)
    tasks = res.scalars().all()
    return [
        {
            "id": t.id,
            "task_type": t.task_type,
            "provider_id": t.provider_id,
            "account_id": t.account_id,
            "model": t.model,
            "worker_id": t.worker_id,
            "priority": t.priority,
            "status": t.status,
            "token_usage": t.token_usage,
            "error_details": t.error_details,
            "started_at": t.started_at,
            "completed_at": t.completed_at,
            "duration_ms": t.duration_ms,
            "created_at": t.created_at,
        }
        for t in tasks
    ]


@router.post("/api/tasks", status_code=status.HTTP_201_CREATED)
async def create_task(
    payload: TaskCreate,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    task_id = new_task_id()
    task = TaskItem(
        id=task_id,
        task_type=payload.task_type,
        provider_id=payload.provider_id,
        account_id=payload.account_id,
        model=payload.model,
        priority=payload.priority,
        status="pending",
        payload_json=payload.payload,
    )
    db.add(task)
    await db.commit()
    await task_queue_manager.enqueue(task_id, priority=payload.priority)
    await telemetry_hub.broadcast("task_update", {"task_id": task_id, "status": "pending"})
    return {"id": task_id, "status": "pending"}


@router.post("/api/tasks/{task_id}/retry")
async def retry_task(
    task_id: str,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(TaskItem).where(TaskItem.id == task_id))
    task = res.scalar_one_or_none()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    task.status = "pending"
    task.error_details = None
    await db.commit()
    await task_queue_manager.enqueue(task_id, priority=task.priority)
    return {"id": task_id, "status": "pending"}


@router.post("/api/tasks/{task_id}/cancel")
async def cancel_task(
    task_id: str,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(TaskItem).where(TaskItem.id == task_id))
    task = res.scalar_one_or_none()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    if task.status in ("completed", "failed"):
        raise HTTPException(status_code=400, detail="Cannot cancel finished task")
    task.status = "cancelled"
    await db.commit()
    return {"id": task_id, "status": "cancelled"}


@router.get("/api/workers")
async def list_workers(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(WorkerNode))
    return [
        {
            "id": w.id,
            "name": w.name,
            "status": w.status,
            "concurrency": w.concurrency,
            "active_jobs": w.active_jobs,
            "completed_jobs": w.completed_jobs,
            "failed_jobs": w.failed_jobs,
            "last_heartbeat_at": w.last_heartbeat_at,
        }
        for w in res.scalars().all()
    ]


# ---------------------------------------------------------------------------
# Proxy & Network
# ---------------------------------------------------------------------------
@router.get("/api/proxies")
async def list_proxies(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Proxy).order_by(Proxy.created_at.desc()))
    return [
        {
            "id": p.id,
            "name": p.name,
            "protocol": p.protocol,
            "host": p.host,
            "port": p.port,
            "username": p.username,
            "enabled": p.enabled,
            "health_status": p.health_status,
            "latency_ms": p.latency_ms,
            "last_tested_at": p.last_tested_at,
            "last_error": p.last_error,
        }
        for p in res.scalars().all()
    ]


@router.post("/api/proxies", status_code=status.HTTP_201_CREATED)
async def create_proxy(
    payload: ProxyCreate,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    px = Proxy(
        id=f"px-{uuid.uuid4().hex[:8]}",
        name=payload.name,
        protocol=payload.protocol,
        host=payload.host,
        port=payload.port,
        username=payload.username,
        encrypted_password=encrypt_secret(payload.password) if payload.password else None,
        enabled=payload.enabled,
        health_status="untested",
    )
    db.add(px)
    await db.commit()
    return {"id": px.id, "name": px.name, "health_status": px.health_status}


@router.post("/api/proxies/{proxy_id}/toggle")
async def toggle_proxy(
    proxy_id: str,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Proxy).where(Proxy.id == proxy_id))
    px = res.scalar_one_or_none()
    if not px:
        raise HTTPException(status_code=404, detail="Proxy not found")
    px.enabled = not px.enabled
    await db.commit()
    return {"id": px.id, "enabled": px.enabled}


@router.delete("/api/proxies/{proxy_id}")
async def delete_proxy(
    proxy_id: str,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Proxy).where(Proxy.id == proxy_id))
    px = res.scalar_one_or_none()
    if not px:
        raise HTTPException(status_code=404, detail="Proxy not found")
    await db.delete(px)
    return {"deleted": True, "id": proxy_id}


@router.post("/api/proxies/{proxy_id}/test")
async def test_proxy(
    proxy_id: str,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    """Perform a real connection test through the configured proxy."""
    res = await db.execute(select(Proxy).where(Proxy.id == proxy_id))
    px = res.scalar_one_or_none()
    if not px:
        raise HTTPException(status_code=404, detail="Proxy not found")

    auth = ""
    if px.username and px.encrypted_password:
        auth = f"{px.username}:{decrypt_secret(px.encrypted_password)}@"
    proxy_url = f"{px.protocol}://{auth}{px.host}:{px.port}"

    start = time.perf_counter()
    try:
        if px.protocol == "socks5":
            from httpx_socks import AsyncProxyTransport

            transport = AsyncProxyTransport.from_url(proxy_url)
            async with httpx.AsyncClient(transport=transport, timeout=10) as client:
                r = await client.get("https://httpbin.org/ip")
        else:
            async with httpx.AsyncClient(proxy=proxy_url, timeout=10) as client:
                r = await client.get("https://httpbin.org/ip")
        latency = round((time.perf_counter() - start) * 1000, 2)
        px.health_status = "healthy" if r.status_code < 400 else "unhealthy"
        px.latency_ms = latency
        px.last_tested_at = datetime.now(timezone.utc)
        px.last_error = None if r.status_code < 400 else f"HTTP {r.status_code}"
    except Exception as exc:
        latency = round((time.perf_counter() - start) * 1000, 2)
        px.health_status = "unhealthy"
        px.latency_ms = latency
        px.last_tested_at = datetime.now(timezone.utc)
        px.last_error = str(exc)[:300]

    await db.commit()
    return {
        "id": px.id,
        "health_status": px.health_status,
        "latency_ms": px.latency_ms,
        "error": px.last_error,
    }


# ---------------------------------------------------------------------------
# Analytics & Logs
# ---------------------------------------------------------------------------
@router.get("/api/analytics")
async def get_analytics(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    acc_res = await db.execute(select(Account))
    accounts = acc_res.scalars().all()

    total_accounts = len(accounts)
    ready_accounts = sum(1 for a in accounts if a.enabled and a.status == "Ready")
    working_accounts = sum(1 for a in accounts if a.enabled and a.status == "Working")
    failed_accounts = sum(1 for a in accounts if a.status in ("Error", "Unauthorized", "Expired"))
    active_requests = sum(a.active_requests for a in accounts)

    req_res = await db.execute(select(GatewayRequest).order_by(GatewayRequest.created_at.desc()).limit(500))
    reqs = req_res.scalars().all()

    total_requests = len(reqs)
    successful_requests = sum(1 for r in reqs if r.status == "completed")
    failed_requests = sum(1 for r in reqs if r.status == "failed")
    total_tokens = sum(r.total_tokens for r in reqs)
    total_cost = round(sum(r.estimated_cost_usd for r in reqs), 4)
    latencies = [r.latency_ms for r in reqs if r.latency_ms > 0]
    avg_latency = round(sum(latencies) / len(latencies), 2) if latencies else 0.0

    # Provider usage breakdown from real stored records
    provider_counts: dict[str, dict] = {}
    for r in reqs:
        pid = r.provider_id or "unassigned"
        if pid not in provider_counts:
            provider_counts[pid] = {"provider": pid, "requests": 0, "tokens": 0, "failures": 0}
        provider_counts[pid]["requests"] += 1
        provider_counts[pid]["tokens"] += r.total_tokens
        if r.status == "failed":
            provider_counts[pid]["failures"] += 1

    # Recent request series
    timeline = [
        {
            "time": r.created_at.strftime("%H:%M:%S") if r.created_at else "",
            "latency_ms": r.latency_ms,
            "tokens": r.total_tokens,
            "success": 1 if r.status == "completed" else 0,
            "failed": 1 if r.status == "failed" else 0,
        }
        for r in reversed(reqs[:30])
    ]

    return {
        "summary": {
            "total_accounts": total_accounts,
            "ready_accounts": ready_accounts,
            "working_accounts": working_accounts,
            "failed_accounts": failed_accounts,
            "total_requests": total_requests,
            "active_requests": active_requests,
            "successful_requests": successful_requests,
            "failed_requests": failed_requests,
            "total_tokens": total_tokens,
            "estimated_cost_usd": total_cost,
            "avg_latency_ms": avg_latency,
        },
        "provider_breakdown": list(provider_counts.values()),
        "timeline": timeline,
        "account_performance": [
            {
                "id": a.id,
                "label": a.label,
                "provider_id": a.provider_id,
                "usage": a.usage_count,
                "latency_ms": a.avg_latency_ms,
                "status": a.status,
            }
            for a in accounts[:15]
        ],
    }


@router.get("/api/logs")
async def get_logs(
    limit: int = Query(default=50, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit))
    logs = res.scalars().all()
    return [
        {
            "id": l.id,
            "actor": l.actor,
            "action": l.action,
            "resource_type": l.resource_type,
            "resource_id": l.resource_id,
            "details": l.details,
            "tone": l.tone,
            "created_at": l.created_at,
        }
        for l in logs
    ]


# ---------------------------------------------------------------------------
# Live Network Visualization Topology
# ---------------------------------------------------------------------------
@router.get("/api/network/topology")
async def get_network_topology(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    prov_count = (await db.execute(select(func.count(Provider.id)))).scalar() or 0
    acc_res = await db.execute(select(Account))
    accounts = acc_res.scalars().all()
    worker_res = await db.execute(select(WorkerNode))
    workers = worker_res.scalars().all()
    req_count = (await db.execute(select(func.count(GatewayRequest.id)))).scalar() or 0
    fail_count = (
        await db.execute(select(func.count(GatewayRequest.id)).where(GatewayRequest.status == "failed"))
    ).scalar() or 0

    ready_acc = sum(1 for a in accounts if a.enabled and a.status in ("Ready", "Working"))
    active_reqs = sum(a.active_requests for a in accounts)

    return {
        "core": {
            "id": "muse-core",
            "label": "MUSE CORE",
            "status": "online",
            "active_sessions": telemetry_hub.active_connections,
            "total_requests": req_count,
            "failed_requests": fail_count,
        },
        "nodes": [
            {
                "id": "node-gateway",
                "label": "API Gateway",
                "category": "gateway",
                "status": "online",
                "metric": f"{req_count} reqs",
                "active": active_reqs,
            },
            {
                "id": "node-providers",
                "label": "AI Providers",
                "category": "providers",
                "status": "online" if prov_count > 0 else "warning",
                "metric": f"{prov_count} adapters",
                "active": prov_count,
            },
            {
                "id": "node-accounts",
                "label": "Provider Accounts",
                "category": "accounts",
                "status": "online" if ready_acc > 0 else "warning",
                "metric": f"{ready_acc}/{len(accounts)} ready",
                "active": ready_acc,
            },
            {
                "id": "node-workers",
                "label": "Workers",
                "category": "workers",
                "status": "online" if workers else "offline",
                "metric": f"{sum(w.active_jobs for w in workers)} active jobs",
                "active": len(workers),
            },
            {
                "id": "node-sessions",
                "label": "Active Sessions",
                "category": "sessions",
                "status": "online",
                "metric": f"{telemetry_hub.active_connections} WS clients",
                "active": telemetry_hub.active_connections,
            },
        ],
    }


# ---------------------------------------------------------------------------
# System Settings
# ---------------------------------------------------------------------------
@router.get("/api/settings")
async def get_settings_all(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(SystemSetting))
    return {s.key: {"category": s.category, "value": s.value_json, "updated_at": s.updated_at} for s in res.scalars()}


@router.put("/api/settings/{key}")
async def update_setting(
    key: str,
    payload: SettingUpdate,
    user: User = Depends(require_role("admin")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(SystemSetting).where(SystemSetting.key == key))
    setting = res.scalar_one_or_none()
    if setting:
        setting.value_json = payload.value
        setting.category = payload.category
    else:
        db.add(SystemSetting(key=key, category=payload.category, value_json=payload.value))
    await db.commit()
    return {"key": key, "value": payload.value}
