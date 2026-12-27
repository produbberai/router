"""Main FastAPI application entry point for KHS MUSE AI ROUTER PRO."""
from contextlib import asynccontextmanager
import logging
import os
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware

from backend.app.api.account_routes import router as account_router
from backend.app.api.auth_routes import router as auth_router
from backend.app.api.gateway_routes import router as gateway_router
from backend.app.api.ops_routes import router as ops_router
from backend.app.api.provider_routes import router as provider_router
from backend.app.core.config import get_settings
from backend.app.database.init_db import init_database
from backend.app.security.auth import decode_access_token
from backend.app.websocket.hub import telemetry_hub
from backend.app.workers.queue_manager import task_queue_manager

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_database()
    await task_queue_manager.start()
    yield
    await task_queue_manager.stop()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description="Unified AI API Gateway, Smart Routing Engine, and GodMode Account Pool Platform.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(auth_router)
    app.include_router(account_router)
    app.include_router(provider_router)
    app.include_router(gateway_router)
    app.include_router(ops_router)

    @app.get("/health", tags=["System"])
    async def health():
        return {
            "status": "ok",
            "service": settings.APP_NAME,
            "version": settings.APP_VERSION,
            "ws_clients": telemetry_hub.active_connections,
        }

    @app.get("/api/health", tags=["System"])
    async def api_health():
        return {
            "status": "ok",
            "service": settings.APP_NAME,
            "version": settings.APP_VERSION,
            "key_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
        }

    @app.websocket("/ws/telemetry")
    async def telemetry_ws(websocket: WebSocket, token: str = ""):
        if not token:
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return
        try:
            decode_access_token(token)
        except Exception:
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return

        await telemetry_hub.connect(websocket)
        try:
            await telemetry_hub.broadcast("session_connected", {"clients": telemetry_hub.active_connections})
            while True:
                msg = await websocket.receive_text()
                if msg == "ping":
                    await websocket.send_text('{"type":"pong"}')
        except WebSocketDisconnect:
            await telemetry_hub.disconnect(websocket)
        except Exception:
            await telemetry_hub.disconnect(websocket)

    return app


app = create_app()
