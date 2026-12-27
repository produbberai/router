"""Background Task Queue & Worker Manager (Redis-backed when available, async fallback)."""
from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import logging
import time
from typing import Optional
import uuid

from sqlalchemy import select
from backend.app.core.config import get_settings
from backend.app.database.session import AsyncSessionLocal
from backend.app.models.entities import Account, EncryptedCredential, Provider, Proxy, TaskItem, WorkerNode
from backend.app.providers.adapters import get_adapter
from backend.app.security.crypto import decrypt_secret
from backend.app.websocket.hub import telemetry_hub

logger = logging.getLogger("khs_muse.workers")


class TaskQueueManager:
    def __init__(self) -> None:
        self._queue: asyncio.PriorityQueue[tuple[int, float, str]] = asyncio.PriorityQueue()
        self._worker_task: Optional[asyncio.Task] = None
        self._running = False
        self._semaphore = asyncio.Semaphore(4)
        self._redis = None

    async def start(self) -> None:
        if self._running:
            return
        self._running = True
        settings = get_settings()
        try:
            import redis.asyncio as aioredis

            client = aioredis.from_url(settings.REDIS_URL, decode_responses=True)
            await client.ping()
            self._redis = client
            logger.info("Connected to Redis task queue at %s", settings.REDIS_URL)
        except Exception:
            self._redis = None
            logger.info("Redis unavailable; using local async priority queue.")

        self._worker_task = asyncio.create_task(self._run_loop())

    async def stop(self) -> None:
        self._running = False
        if self._worker_task:
            self._worker_task.cancel()
            try:
                await self._worker_task
            except asyncio.CancelledError:
                pass
        if self._redis:
            await self._redis.aclose()

    async def enqueue(self, task_id: str, priority: int = 5) -> None:
        if self._redis:
            try:
                await self._redis.zadd("khs_muse:task_queue", {task_id: priority})
            except Exception:
                pass
        await self._queue.put((priority, time.time(), task_id))

    async def _run_loop(self) -> None:
        while self._running:
            try:
                _, _, task_id = await asyncio.wait_for(self._queue.get(), timeout=1.0)
                asyncio.create_task(self._execute_with_limit(task_id))
            except asyncio.TimeoutError:
                continue
            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.exception("Worker loop error: %s", exc)

    async def _execute_with_limit(self, task_id: str) -> None:
        async with self._semaphore:
            await self._execute_task(task_id)

    async def _execute_task(self, task_id: str) -> None:
        async with AsyncSessionLocal() as db:
            res = await db.execute(select(TaskItem).where(TaskItem.id == task_id))
            task = res.scalar_one_or_none()
            if not task or task.status == "cancelled":
                return

            w_res = await db.execute(select(WorkerNode).where(WorkerNode.id == "worker-local-1"))
            worker = w_res.scalar_one_or_none()
            if worker:
                worker.status = "busy"
                worker.active_jobs += 1
                worker.last_heartbeat_at = datetime.now(timezone.utc)

            task.status = "running"
            task.worker_id = "worker-local-1"
            task.started_at = datetime.now(timezone.utc)
            await db.commit()

            await telemetry_hub.broadcast(
                "task_update",
                {"task_id": task.id, "status": "running", "task_type": task.task_type},
            )

            start = time.perf_counter()
            try:
                result: dict = {}
                if task.task_type == "verify_account" and task.account_id:
                    result = await self._run_verify_account(db, task.account_id)
                elif task.task_type == "chat_completion":
                    result = await self._run_chat_task(db, task)
                else:
                    result = {"message": f"Completed task {task.task_type}"}

                duration_ms = round((time.perf_counter() - start) * 1000, 2)
                task.status = "completed"
                task.result_json = result
                task.completed_at = datetime.now(timezone.utc)
                task.duration_ms = duration_ms
                if worker:
                    worker.completed_jobs += 1
            except Exception as exc:
                duration_ms = round((time.perf_counter() - start) * 1000, 2)
                task.status = "failed"
                task.error_details = str(exc)[:500]
                task.completed_at = datetime.now(timezone.utc)
                task.duration_ms = duration_ms
                if worker:
                    worker.failed_jobs += 1
            finally:
                if worker:
                    worker.active_jobs = max(0, worker.active_jobs - 1)
                    worker.status = "busy" if worker.active_jobs > 0 else "idle"
                    worker.last_heartbeat_at = datetime.now(timezone.utc)
                await db.commit()

                await telemetry_hub.broadcast(
                    "task_update",
                    {
                        "task_id": task.id,
                        "status": task.status,
                        "duration_ms": task.duration_ms,
                        "error": task.error_details,
                    },
                )

    async def _run_verify_account(self, db, account_id: str) -> dict:
        acc_res = await db.execute(select(Account).where(Account.id == account_id))
        account = acc_res.scalar_one_or_none()
        if not account:
            raise ValueError("Account not found")

        prov_res = await db.execute(select(Provider).where(Provider.id == account.provider_id))
        provider = prov_res.scalar_one_or_none()
        if not provider:
            raise ValueError("Provider not found")

        cred_res = await db.execute(
            select(EncryptedCredential).where(EncryptedCredential.account_id == account.id)
        )
        cred = cred_res.scalar_one_or_none()
        secret = decrypt_secret(cred.encrypted_payload) if cred else None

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
        v = await adapter.verify(provider.base_url, secret, proxy_url=proxy_url, timeout=provider.timeout_seconds)
        account.status = v.status
        account.avg_latency_ms = v.latency_ms
        account.last_verified_at = datetime.now(timezone.utc)
        account.last_error = v.error
        if v.models:
            account.available_models = v.models
        return {"ok": v.ok, "status": v.status, "latency_ms": v.latency_ms, "models_count": len(v.models)}

    async def _run_chat_task(self, db, task: TaskItem) -> dict:
        payload = task.payload_json or {}
        prov_id = task.provider_id or payload.get("provider_id")
        if not prov_id:
            raise ValueError("provider_id is required for chat_completion task")
        prov_res = await db.execute(select(Provider).where(Provider.id == prov_id))
        provider = prov_res.scalar_one_or_none()
        if not provider:
            raise ValueError("Provider not found")

        secret = None
        if task.account_id:
            cred_res = await db.execute(
                select(EncryptedCredential).where(EncryptedCredential.account_id == task.account_id)
            )
            cred = cred_res.scalar_one_or_none()
            secret = decrypt_secret(cred.encrypted_payload) if cred else None

        adapter = get_adapter(provider.adapter_type)
        resp = await adapter.chat_completion(provider.base_url, secret, payload, timeout=provider.timeout_seconds)
        usage = resp.get("usage", {})
        task.token_usage = usage.get("total_tokens", 0)
        return resp


def new_task_id() -> str:
    return f"task-{uuid.uuid4().hex[:10]}"


task_queue_manager = TaskQueueManager()
