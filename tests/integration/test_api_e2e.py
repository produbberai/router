"""End-to-end integration tests for FastAPI backend endpoints."""
import os
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

# Ensure isolated test DB and explicit bootstrap password before importing app
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///./test_khs_muse.db"
os.environ["DEFAULT_ADMIN_PASSWORD"] = "TestAdminPass123!"

from sqlalchemy import select  # noqa: E402
from backend.app.database.init_db import init_database  # noqa: E402
from backend.app.database.session import AsyncSessionLocal  # noqa: E402
from backend.app.main import app  # noqa: E402
from backend.app.models.entities import User  # noqa: E402
from backend.app.security.crypto import hash_password  # noqa: E402
from backend.app.workers.queue_manager import task_queue_manager  # noqa: E402


@pytest_asyncio.fixture
async def client():
    await init_database()
    async with AsyncSessionLocal() as db:
        res = await db.execute(select(User).where(User.email == "admin@khsmuse.local"))
        admin = res.scalar_one()
        admin.password_hash = hash_password("TestAdminPass123!")
        await db.commit()
    await task_queue_manager.start()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    await task_queue_manager.stop()


@pytest.mark.asyncio
async def test_full_api_lifecycle(client: AsyncClient):
    # 1. Health
    r = await client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    # 2. Login
    login_res = await client.post(
        "/api/auth/login",
        json={"email": "admin@khsmuse.local", "password": "TestAdminPass123!"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 3. Providers & /v1/models
    prov_res = await client.get("/api/providers", headers=headers)
    assert prov_res.status_code == 200
    assert len(prov_res.json()) >= 9

    models_res = await client.get("/v1/models")
    assert models_res.status_code == 200
    assert len(models_res.json()["data"]) > 0

    # 4. Account CRUD + Secret Masking
    create_acc = await client.post(
        "/api/accounts",
        headers=headers,
        json={
            "provider_id": "openai",
            "label": "Test OpenAI Account",
            "identity": "ops@company.com",
            "auth_method": "api_key",
            "secret": "sk-test-secret-999999",
        },
    )
    assert create_acc.status_code == 201
    acc_data = create_acc.json()
    assert acc_data["masked_identity"] == "op***@company.com"
    assert "sk-test-secret-999999" not in str(acc_data)

    # 5. Export Metadata (no secrets)
    export_res = await client.get("/api/accounts/export", headers=headers)
    assert export_res.status_code == 200
    assert "sk-test-secret-999999" not in export_res.text

    # 6. Import JSON
    import_res = await client.post(
        "/api/accounts/import",
        headers=headers,
        json={
            "format": "json",
            "content": '[{"provider_id":"gemini","label":"Imported Gemini","identity":"dev@test.io","secret":"AIza-secret-12345"}]',
        },
    )
    assert import_res.status_code == 200
    assert import_res.json()["imported_count"] == 1

    # 7. Gateway API key + /v1/chat/completions auth guard
    unauth_gw = await client.post(
        "/v1/chat/completions",
        json={"model": "gpt-4o-mini", "messages": [{"role": "user", "content": "hi"}]},
    )
    assert unauth_gw.status_code == 401

    key_res = await client.post("/api/auth/api-keys", headers=headers, json={"name": "CI Test Key"})
    assert key_res.status_code == 201
    gw_key = key_res.json()["raw_key"]
    assert gw_key.startswith("khs-muse-")

    # 8. Routing Policy Update
    pol_res = await client.put(
        "/api/gateway/routing-policy",
        headers=headers,
        json={
            "strategy": "least_latency",
            "max_retries": 1,
            "timeout_seconds": 30,
            "circuit_breaker_threshold": 3,
            "circuit_breaker_cooldown_sec": 60,
            "failover_enabled": True,
        },
    )
    assert pol_res.status_code == 200
    assert pol_res.json()["strategy"] == "least_latency"

    # 9. Analytics, Topology, Workers, Logs, Settings
    for ep in ("/api/analytics", "/api/network/topology", "/api/workers", "/api/logs", "/api/settings"):
        res = await client.get(ep, headers=headers)
        assert res.status_code == 200
