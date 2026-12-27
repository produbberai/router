"""Real-time WebSocket telemetry hub for live network visualization and monitoring."""
import asyncio
from datetime import datetime, timezone
import json
import logging
from typing import Any
from fastapi import WebSocket

logger = logging.getLogger("khs_muse.ws")


class TelemetryHub:
    def __init__(self) -> None:
        self._connections: set[WebSocket] = set()
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections.add(websocket)

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections.discard(websocket)

    @property
    def active_connections(self) -> int:
        return len(self._connections)

    async def broadcast(self, event_type: str, data: dict[str, Any]) -> None:
        if not self._connections:
            return
        message = json.dumps(
            {
                "type": event_type,
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "data": data,
            }
        )
        dead: list[WebSocket] = []
        async with self._lock:
            targets = list(self._connections)
        for ws in targets:
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._connections.discard(ws)


telemetry_hub = TelemetryHub()
