"""Unit tests for cryptography, masking, and SmartRouter algorithms."""
from datetime import datetime, timedelta, timezone
import pytest

from backend.app.models.entities import Account, Provider
from backend.app.routing.engine import SmartRouter
from backend.app.security.crypto import (
    decrypt_secret,
    encrypt_secret,
    generate_api_key,
    mask_email,
    mask_secret,
    verify_api_key_hash,
)


def test_fernet_encryption_roundtrip():
    secret = "sk-test-super-secret-value-123456"
    cipher = encrypt_secret(secret)
    assert cipher != secret
    assert decrypt_secret(cipher) == secret


def test_masking_never_exposes_full_secret():
    secret = "sk-proj-abcdef1234567890"
    masked = mask_secret(secret)
    assert "abcdef123456" not in masked
    assert masked.startswith("sk-p")
    assert masked.endswith("7890")

    email = "operator@khsmuse.local"
    masked_em = mask_email(email)
    assert masked_em == "op***@khsmuse.local"


def test_api_key_hashing():
    raw, prefix, key_hash = generate_api_key()
    assert raw.startswith(prefix)
    assert verify_api_key_hash(raw, key_hash) is True
    assert verify_api_key_hash(raw + "x", key_hash) is False


def _make_provider(pid: str, prio: int = 10) -> Provider:
    return Provider(
        id=pid,
        name=pid.upper(),
        adapter_type="openai",
        base_url="https://api.example.com/v1",
        enabled=True,
        priority=prio,
    )


def _make_account(
    aid: str,
    pid: str = "openai",
    usage: int = 0,
    latency: float = 100.0,
    prio: int = 100,
    status: str = "Ready",
    enabled: bool = True,
) -> Account:
    return Account(
        id=aid,
        provider_id=pid,
        label=aid,
        masked_identity="te***@example.com",
        status=status,
        enabled=enabled,
        priority=prio,
        concurrency_limit=5,
        active_requests=0,
        rate_limit_rpm=60,
        usage_count=usage,
        usage_limit=1000,
        avg_latency_ms=latency,
        consecutive_failures=0,
        available_models=[],
    )


def test_smart_router_strategies():
    router = SmartRouter()
    providers = {"openai": _make_provider("openai", 10), "deepseek": _make_provider("deepseek", 20)}
    accounts = [
        _make_account("acc-a", "openai", usage=50, latency=220.0, prio=20),
        _make_account("acc-b", "openai", usage=10, latency=350.0, prio=10),
        _make_account("acc-c", "deepseek", usage=25, latency=90.0, prio=5),
        _make_account("acc-disabled", "openai", enabled=False),
        _make_account("acc-err", "openai", status="Error"),
    ]

    eligible = router.filter_eligible(accounts, providers)
    assert len(eligible) == 3

    # Round Robin cycles deterministically across sorted IDs
    rr = [router.select_account(eligible, providers, "round_robin").id for _ in range(4)]
    assert rr == ["acc-a", "acc-b", "acc-c", "acc-a"]

    # Least Used picks acc-b (usage=10)
    assert router.select_account(eligible, providers, "least_used").id == "acc-b"

    # Least Latency picks acc-c (90ms)
    assert router.select_account(eligible, providers, "least_latency").id == "acc-c"

    # Priority picks provider priority 10 first, then account priority 10 (acc-b)
    assert router.select_account(eligible, providers, "priority").id == "acc-b"

    # Random returns one of eligible
    assert router.select_account(eligible, providers, "random").id in {"acc-a", "acc-b", "acc-c"}


def test_circuit_breaker_excludes_open_accounts():
    router = SmartRouter()
    providers = {"openai": _make_provider("openai")}
    acc = _make_account("acc-1")
    router.record_failure(acc, "Upstream 502", threshold=2, cooldown_sec=60)
    assert acc.status == "Ready"  # 1 failure < threshold 2
    router.record_failure(acc, "Upstream 502", threshold=2, cooldown_sec=60)
    assert acc.status == "Error"
    assert acc.circuit_open_until is not None and acc.circuit_open_until > datetime.now(timezone.utc)
    assert router.filter_eligible([acc], providers) == []

    router.record_success(acc, 145.0)
    assert acc.status == "Ready"
    assert acc.consecutive_failures == 0
    assert len(router.filter_eligible([acc], providers)) == 1
