"""Smart Routing Engine with 6 routing strategies, circuit breaker, and failover."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import random
import threading
from typing import Optional

from backend.app.models.entities import Account, Provider


ROUTING_STRATEGIES = (
    "round_robin",
    "least_used",
    "random",
    "least_latency",
    "priority",
    "health_based",
)


class SmartRouter:
    """Thread-safe account selection engine supporting 6 routing algorithms."""

    def __init__(self) -> None:
        self._rr_lock = threading.Lock()
        self._rr_index = 0

    def filter_eligible(
        self,
        accounts: list[Account],
        providers_by_id: dict[str, Provider],
        model: Optional[str] = None,
        provider_id: Optional[str] = None,
        exclude_ids: Optional[set[str]] = None,
    ) -> list[Account]:
        now = datetime.now(timezone.utc)
        eligible: list[Account] = []
        excluded = exclude_ids or set()

        for acc in accounts:
            if acc.id in excluded:
                continue
            if not acc.enabled:
                continue
            if acc.status not in ("Ready", "Working"):
                continue
            if acc.active_requests >= acc.concurrency_limit:
                continue
            if acc.usage_count >= acc.usage_limit:
                continue
            if acc.circuit_open_until:
                open_until = acc.circuit_open_until
                if open_until.tzinfo is None:
                    open_until = open_until.replace(tzinfo=timezone.utc)
                if open_until > now:
                    continue
            if provider_id and acc.provider_id != provider_id:
                continue

            prov = providers_by_id.get(acc.provider_id)
            if not prov or not prov.enabled:
                continue

            if model and acc.available_models:
                if model not in acc.available_models:
                    continue

            eligible.append(acc)
        return eligible

    def select_account(
        self,
        eligible: list[Account],
        providers_by_id: dict[str, Provider],
        strategy: str = "health_based",
    ) -> Optional[Account]:
        if not eligible:
            return None

        if strategy == "round_robin":
            ordered = sorted(eligible, key=lambda a: a.id)
            with self._rr_lock:
                idx = self._rr_index % len(ordered)
                self._rr_index += 1
            return ordered[idx]

        if strategy == "least_used":
            return min(eligible, key=lambda a: (a.usage_count, a.active_requests, a.avg_latency_ms))

        if strategy == "random":
            return random.choice(eligible)

        if strategy == "least_latency":
            return min(
                eligible,
                key=lambda a: (a.avg_latency_ms if a.avg_latency_ms > 0 else 999999.0, a.active_requests),
            )

        if strategy == "priority":
            return min(
                eligible,
                key=lambda a: (
                    providers_by_id[a.provider_id].priority if a.provider_id in providers_by_id else 100,
                    a.priority,
                    a.active_requests,
                ),
            )

        # Default: health_based
        def health_score(acc: Account) -> tuple:
            prov_prio = providers_by_id[acc.provider_id].priority if acc.provider_id in providers_by_id else 100
            latency = acc.avg_latency_ms if acc.avg_latency_ms > 0 else 250.0
            load_ratio = acc.active_requests / max(1, acc.concurrency_limit)
            return (acc.consecutive_failures, load_ratio, latency, prov_prio)

        return min(eligible, key=health_score)

    @staticmethod
    def record_success(account: Account, latency_ms: float) -> None:
        account.consecutive_failures = 0
        account.circuit_open_until = None
        account.status = "Ready"
        account.last_error = None
        account.usage_count += 1
        if account.avg_latency_ms <= 0:
            account.avg_latency_ms = round(latency_ms, 2)
        else:
            account.avg_latency_ms = round(account.avg_latency_ms * 0.7 + latency_ms * 0.3, 2)

    @staticmethod
    def record_failure(
        account: Account,
        error_message: str,
        threshold: int = 3,
        cooldown_sec: int = 60,
        status_override: Optional[str] = None,
    ) -> None:
        account.consecutive_failures += 1
        account.last_error = error_message[:500]
        if status_override:
            account.status = status_override
        elif account.consecutive_failures >= threshold:
            account.status = "Error"
            account.circuit_open_until = datetime.now(timezone.utc) + timedelta(seconds=cooldown_sec)


smart_router = SmartRouter()
