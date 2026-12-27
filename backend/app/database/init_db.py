"""Database initialization and idempotent seed data."""
import logging
import secrets
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import get_settings
from backend.app.database.session import AsyncSessionLocal, Base, engine
from backend.app.models.entities import (
    AIModel,
    ApiKey,
    Provider,
    Role,
    RoutingPolicy,
    SystemSetting,
    User,
    WorkerNode,
)
from backend.app.security.crypto import generate_api_key, hash_password

logger = logging.getLogger("khs_muse.init_db")

DEFAULT_PROVIDERS = [
    {
        "id": "openai",
        "name": "OpenAI",
        "adapter_type": "openai",
        "base_url": "https://api.openai.com/v1",
        "auth_scheme": "bearer",
        "priority": 10,
        "models": [
            ("gpt-4o", "GPT-4o", 128000, 0.0025, 0.01),
            ("gpt-4o-mini", "GPT-4o Mini", 128000, 0.00015, 0.0006),
            ("o3-mini", "o3-mini", 200000, 0.0011, 0.0044),
        ],
    },
    {
        "id": "anthropic",
        "name": "Anthropic Claude",
        "adapter_type": "anthropic",
        "base_url": "https://api.anthropic.com/v1",
        "auth_scheme": "x-api-key",
        "priority": 20,
        "models": [
            ("claude-3-7-sonnet-latest", "Claude 3.7 Sonnet", 200000, 0.003, 0.015),
            ("claude-3-5-haiku-latest", "Claude 3.5 Haiku", 200000, 0.0008, 0.004),
        ],
    },
    {
        "id": "gemini",
        "name": "Google Gemini",
        "adapter_type": "gemini",
        "base_url": "https://generativelanguage.googleapis.com/v1beta",
        "auth_scheme": "x-goog-api-key",
        "priority": 15,
        "models": [
            ("gemini-2.5-flash", "Gemini 2.5 Flash", 1048576, 0.00015, 0.0006),
            ("gemini-2.5-pro", "Gemini 2.5 Pro", 1048576, 0.00125, 0.01),
        ],
    },
    {
        "id": "deepseek",
        "name": "DeepSeek",
        "adapter_type": "openai",
        "base_url": "https://api.deepseek.com/v1",
        "auth_scheme": "bearer",
        "priority": 30,
        "models": [
            ("deepseek-chat", "DeepSeek V3", 65536, 0.00027, 0.0011),
            ("deepseek-reasoner", "DeepSeek R1", 65536, 0.00055, 0.00219),
        ],
    },
    {
        "id": "qwen",
        "name": "Qwen (DashScope)",
        "adapter_type": "openai",
        "base_url": "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
        "auth_scheme": "bearer",
        "priority": 40,
        "models": [
            ("qwen-plus", "Qwen Plus", 131072, 0.0004, 0.0012),
            ("qwen-max", "Qwen Max", 32768, 0.0016, 0.0064),
        ],
    },
    {
        "id": "ollama",
        "name": "Ollama (Local)",
        "adapter_type": "ollama",
        "base_url": "http://localhost:11434",
        "auth_scheme": "none",
        "priority": 50,
        "models": [
            ("llama3.2", "Llama 3.2", 128000, 0.0, 0.0),
            ("qwen2.5-coder", "Qwen 2.5 Coder", 32768, 0.0, 0.0),
        ],
    },
    {
        "id": "openrouter",
        "name": "OpenRouter",
        "adapter_type": "openai",
        "base_url": "https://openrouter.ai/api/v1",
        "auth_scheme": "bearer",
        "priority": 25,
        "models": [
            ("openai/gpt-4o-mini", "OR: GPT-4o Mini", 128000, 0.00015, 0.0006),
            ("anthropic/claude-3.5-sonnet", "OR: Claude 3.5 Sonnet", 200000, 0.003, 0.015),
        ],
    },
    {
        "id": "nvidia",
        "name": "NVIDIA NIM",
        "adapter_type": "openai",
        "base_url": "https://integrate.api.nvidia.com/v1",
        "auth_scheme": "bearer",
        "priority": 35,
        "models": [
            ("meta/llama-3.1-70b-instruct", "Llama 3.1 70B Instruct", 128000, 0.0, 0.0),
        ],
    },
    {
        "id": "cerebras",
        "name": "Cerebras",
        "adapter_type": "openai",
        "base_url": "https://api.cerebras.ai/v1",
        "auth_scheme": "bearer",
        "priority": 28,
        "models": [
            ("llama3.1-8b", "Cerebras Llama 3.1 8B", 8192, 0.0001, 0.0001),
            ("llama-3.3-70b", "Cerebras Llama 3.3 70B", 128000, 0.00085, 0.0012),
        ],
    },
]


async def create_tables() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def seed_defaults(db: AsyncSession) -> None:
    settings = get_settings()

    # 1. Roles
    roles_data = [
        ("admin", "Full system administrator", {"*": True}),
        ("operator", "Manage accounts, providers, tasks, and routing", {"read": True, "write": True}),
        ("viewer", "Read-only dashboard and analytics access", {"read": True}),
    ]
    role_map: dict[str, Role] = {}
    for name, desc, perms in roles_data:
        res = await db.execute(select(Role).where(Role.name == name))
        role = res.scalar_one_or_none()
        if not role:
            role = Role(name=name, description=desc, permissions=perms)
            db.add(role)
            await db.flush()
        role_map[name] = role

    # 2. Default Admin User
    res = await db.execute(select(User).where(User.email == settings.DEFAULT_ADMIN_EMAIL))
    admin_user = res.scalar_one_or_none()
    if not admin_user:
        initial_pw = settings.DEFAULT_ADMIN_PASSWORD
        if not initial_pw or initial_pw.startswith("CHANGE_ME"):
            initial_pw = secrets.token_urlsafe(14)
            logger.warning(
                "DEFAULT_ADMIN_PASSWORD not set. Generated one-time bootstrap password for %s: %s",
                settings.DEFAULT_ADMIN_EMAIL,
                initial_pw,
            )
        admin_user = User(
            email=settings.DEFAULT_ADMIN_EMAIL,
            username="admin",
            password_hash=hash_password(initial_pw),
            role_id=role_map["admin"].id,
            is_active=True,
        )
        db.add(admin_user)
        await db.flush()

        # Create initial gateway API key for local testing
        raw_key, prefix, key_hash = generate_api_key()
        db.add(
            ApiKey(
                id="key-default",
                user_id=admin_user.id,
                name="Default Gateway Key",
                key_prefix=prefix,
                key_hash=key_hash,
                rate_limit_rpm=settings.GATEWAY_DEFAULT_RATE_LIMIT_RPM,
                enabled=True,
            )
        )
        logger.info("Created default gateway API key with prefix %s...", prefix)

    # 3. Providers & Models
    for pdata in DEFAULT_PROVIDERS:
        res = await db.execute(select(Provider).where(Provider.id == pdata["id"]))
        provider = res.scalar_one_or_none()
        if not provider:
            base_url = settings.OLLAMA_BASE_URL if pdata["id"] == "ollama" else pdata["base_url"]
            provider = Provider(
                id=pdata["id"],
                name=pdata["name"],
                adapter_type=pdata["adapter_type"],
                base_url=base_url,
                auth_scheme=pdata["auth_scheme"],
                enabled=True,
                priority=pdata["priority"],
                health_status="unconfigured" if pdata["id"] != "ollama" else "ready",
            )
            db.add(provider)
            await db.flush()

            for model_id, display_name, ctx, in_cost, out_cost in pdata["models"]:
                db.add(
                    AIModel(
                        provider_id=provider.id,
                        model_id=model_id,
                        display_name=display_name,
                        context_window=ctx,
                        supports_streaming=True,
                        input_cost_per_1k=in_cost,
                        output_cost_per_1k=out_cost,
                        enabled=True,
                    )
                )

    # 4. Default Routing Policy
    res = await db.execute(select(RoutingPolicy).where(RoutingPolicy.id == "default"))
    if not res.scalar_one_or_none():
        db.add(
            RoutingPolicy(
                id="default",
                name="Health-Based Smart Routing",
                strategy="health_based",
                max_retries=2,
                timeout_seconds=settings.GATEWAY_DEFAULT_TIMEOUT_SECONDS,
                circuit_breaker_threshold=3,
                circuit_breaker_cooldown_sec=60,
                failover_enabled=True,
                is_active=True,
            )
        )

    # 5. Default Worker Node
    res = await db.execute(select(WorkerNode).where(WorkerNode.id == "worker-local-1"))
    if not res.scalar_one_or_none():
        db.add(
            WorkerNode(
                id="worker-local-1",
                name="Local Async Worker #1",
                status="idle",
                concurrency=4,
            )
        )

    # 6. Default System Settings
    defaults = [
        ("general", "general", {"app_name": "KHS MUSE AI ROUTER PRO", "language": "en", "theme": "dark"}),
        ("gateway", "gateway", {"rate_limit_rpm": 120, "timeout_seconds": 60, "stream_enabled": True}),
        ("license", "license", {"tier": "PRO", "status": "active", "edition": "Unified Desktop + Web"}),
    ]
    for key, cat, val in defaults:
        res = await db.execute(select(SystemSetting).where(SystemSetting.key == key))
        if not res.scalar_one_or_none():
            db.add(SystemSetting(key=key, category=cat, value_json=val))

    await db.commit()


async def init_database() -> None:
    await create_tables()
    async with AsyncSessionLocal() as session:
        await seed_defaults(session)
