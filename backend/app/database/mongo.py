"""Optional MongoDB client helper for telemetry and log archiving."""
from typing import Any, Optional
from backend.app.core.config import get_settings


async def check_mongo_health() -> dict[str, Any]:
    """Verify MongoDB connectivity if MONGODB_URI is configured."""
    settings = get_settings()
    if not settings.MONGODB_URI:
        return {"configured": False, "status": "unconfigured"}
    try:
        from motor.motor_asyncio import AsyncIOMotorClient

        client: Optional[AsyncIOMotorClient] = AsyncIOMotorClient(
            settings.MONGODB_URI, serverSelectionTimeoutMS=5000
        )
        await client.admin.command("ping")
        client.close()
        return {"configured": True, "status": "connected", "database": settings.MONGODB_DB_NAME}
    except ImportError:
        return {"configured": True, "status": "missing_driver", "error": "Install motor to enable MongoDB"}
    except Exception as exc:
        return {"configured": True, "status": "error", "error": str(exc)[:200]}
