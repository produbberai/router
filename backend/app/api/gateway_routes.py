"""OpenAI-compatible AI Gateway (/v1/chat/completions, /v1/models) and Routing Policy API."""
import asyncio
import json
import time
from typing import Any, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.app.database.session import AsyncSessionLocal, get_db
from backend.app.models.entities import (
    AIModel,
    Account,
    ApiKey,
    GatewayRequest,
    Provider,
    Proxy,
    RequestAttempt,
    RoutingPolicy,
    UsageRecord,
    User,
)
from backend.app.providers.adapters import get_adapter
from backend.app.routing.engine import smart_router
from backend.app.schemas.common import ChatCompletionRequest, RoutingPolicyUpdate
from backend.app.security.auth import authenticate_gateway_key, get_current_user, require_role
from backend.app.security.crypto import decrypt_secret
from backend.app.websocket.hub import telemetry_hub

router = APIRouter(tags=["AI Gateway"])


async def _resolve_proxy_url(db: AsyncSession, proxy_id: Optional[str]) -> Optional[str]:
    if not proxy_id:
        return None
    res = await db.execute(select(Proxy).where(Proxy.id == proxy_id, Proxy.enabled.is_(True)))
    px = res.scalar_one_or_none()
    if not px:
        return None
    auth = ""
    if px.username and px.encrypted_password:
        auth = f"{px.username}:{decrypt_secret(px.encrypted_password)}@"
    return f"{px.protocol}://{auth}{px.host}:{px.port}"


async def _execute_gateway_chat(
    payload: ChatCompletionRequest,
    api_key_id: Optional[str],
    db: AsyncSession,
):
    request_id = f"req-{uuid.uuid4().hex[:12]}"

    pol_res = await db.execute(select(RoutingPolicy).where(RoutingPolicy.is_active.is_(True)))
    policy = pol_res.scalar_one_or_none()
    strategy = payload.routing_strategy or (policy.strategy if policy else "health_based")
    max_retries = policy.max_retries if (policy and policy.failover_enabled) else 0
    timeout_sec = policy.timeout_seconds if policy else 60
    cb_threshold = policy.circuit_breaker_threshold if policy else 3
    cb_cooldown = policy.circuit_breaker_cooldown_sec if policy else 60

    prov_res = await db.execute(select(Provider).options(selectinload(Provider.models)))
    providers = prov_res.scalars().all()
    providers_by_id = {p.id: p for p in providers}

    acc_res = await db.execute(select(Account).options(selectinload(Account.credentials)))
    accounts = acc_res.scalars().all()

    gw_req = GatewayRequest(
        id=request_id,
        api_key_id=api_key_id,
        model=payload.model,
        strategy_used=strategy,
        status="pending",
        streamed=payload.stream,
    )
    db.add(gw_req)
    await db.flush()

    excluded: set[str] = set()
    attempts = 0
    last_error = "No eligible provider account configured for this model."

    raw_payload = {
        "model": payload.model,
        "messages": [m.model_dump() for m in payload.messages],
        "temperature": payload.temperature,
        "max_tokens": payload.max_tokens,
    }

    while attempts <= max_retries:
        eligible = smart_router.filter_eligible(
            accounts,
            providers_by_id,
            model=payload.model,
            provider_id=payload.provider,
            exclude_ids=excluded,
        )
        # Fallback if model-specific filter matched nothing because available_models wasn't populated
        if not eligible and not payload.provider:
            eligible = smart_router.filter_eligible(
                accounts,
                providers_by_id,
                model=None,
                provider_id=None,
                exclude_ids=excluded,
            )

        selected = smart_router.select_account(eligible, providers_by_id, strategy=strategy)
        if not selected:
            break

        excluded.add(selected.id)
        attempts += 1
        provider = providers_by_id[selected.provider_id]
        secret = decrypt_secret(selected.credentials[0].encrypted_payload) if selected.credentials else None
        proxy_url = await _resolve_proxy_url(db, selected.proxy_id)

        selected.active_requests += 1
        gw_req.provider_id = provider.id
        gw_req.account_id = selected.id
        await db.flush()

        await telemetry_hub.broadcast(
            "request_routed",
            {
                "request_id": request_id,
                "provider_id": provider.id,
                "account_id": selected.id,
                "model": payload.model,
                "strategy": strategy,
            },
        )

        adapter = get_adapter(provider.adapter_type)
        start = time.perf_counter()

        if payload.stream:
            # For streaming, once we yield chunks we cannot retry mid-stream (idempotency guard).
            async def sse_generator():
                nonlocal last_error
                stream_ok = False
                try:
                    async for chunk in adapter.stream_chat_completion(
                        provider.base_url,
                        secret,
                        raw_payload,
                        proxy_url=proxy_url,
                        timeout=min(timeout_sec, provider.timeout_seconds),
                    ):
                        stream_ok = True
                        yield chunk
                    latency_ms = round((time.perf_counter() - start) * 1000, 2)
                    async with AsyncSessionLocal() as sdb:
                        acc_r = await sdb.execute(select(Account).where(Account.id == selected.id))
                        acc_obj = acc_r.scalar_one_or_none()
                        if acc_obj:
                            acc_obj.active_requests = max(0, acc_obj.active_requests - 1)
                            smart_router.record_success(acc_obj, latency_ms)
                        req_r = await sdb.execute(select(GatewayRequest).where(GatewayRequest.id == request_id))
                        req_obj = req_r.scalar_one_or_none()
                        if req_obj:
                            req_obj.status = "completed"
                            req_obj.latency_ms = latency_ms
                        sdb.add(
                            UsageRecord(
                                provider_id=provider.id,
                                account_id=selected.id,
                                model=payload.model,
                                latency_ms=latency_ms,
                                success=True,
                            )
                        )
                        await sdb.commit()
                    await telemetry_hub.broadcast(
                        "request_completed",
                        {"request_id": request_id, "provider_id": provider.id, "latency_ms": latency_ms},
                    )
                except Exception as exc:
                    latency_ms = round((time.perf_counter() - start) * 1000, 2)
                    async with AsyncSessionLocal() as sdb:
                        acc_r = await sdb.execute(select(Account).where(Account.id == selected.id))
                        acc_obj = acc_r.scalar_one_or_none()
                        if acc_obj:
                            acc_obj.active_requests = max(0, acc_obj.active_requests - 1)
                            smart_router.record_failure(acc_obj, str(exc), cb_threshold, cb_cooldown)
                        req_r = await sdb.execute(select(GatewayRequest).where(GatewayRequest.id == request_id))
                        req_obj = req_r.scalar_one_or_none()
                        if req_obj:
                            req_obj.status = "failed"
                            req_obj.error_message = str(exc)[:500]
                        await sdb.commit()
                    await telemetry_hub.broadcast(
                        "request_failed",
                        {"request_id": request_id, "provider_id": provider.id, "error": str(exc)[:200]},
                    )
                    if not stream_ok:
                        yield f"data: {json.dumps({'error': {'message': str(exc), 'request_id': request_id}})}\n\n"
                        yield "data: [DONE]\n\n"

            await db.commit()
            return StreamingResponse(
                sse_generator(),
                media_type="text/event-stream",
                headers={"X-Request-ID": request_id},
            )

        # Non-streaming execution with retry + backoff
        try:
            result = await adapter.chat_completion(
                provider.base_url,
                secret,
                raw_payload,
                proxy_url=proxy_url,
                timeout=min(timeout_sec, provider.timeout_seconds),
            )
            latency_ms = round((time.perf_counter() - start) * 1000, 2)
            selected.active_requests = max(0, selected.active_requests - 1)
            smart_router.record_success(selected, latency_ms)

            usage = result.get("usage", {})
            in_tok = int(usage.get("prompt_tokens", 0) or 0)
            out_tok = int(usage.get("completion_tokens", 0) or 0)
            tot_tok = int(usage.get("total_tokens", in_tok + out_tok) or (in_tok + out_tok))

            # Estimate cost from model pricing if configured
            cost = 0.0
            for m in provider.models:
                if m.model_id == payload.model:
                    cost = round((in_tok / 1000.0) * m.input_cost_per_1k + (out_tok / 1000.0) * m.output_cost_per_1k, 6)
                    break

            gw_req.status = "completed"
            gw_req.prompt_tokens = in_tok
            gw_req.completion_tokens = out_tok
            gw_req.total_tokens = tot_tok
            gw_req.estimated_cost_usd = cost
            gw_req.latency_ms = latency_ms

            db.add(
                RequestAttempt(
                    request_id=request_id,
                    attempt_number=attempts,
                    provider_id=provider.id,
                    account_id=selected.id,
                    status="completed",
                    latency_ms=latency_ms,
                )
            )
            db.add(
                UsageRecord(
                    provider_id=provider.id,
                    account_id=selected.id,
                    model=payload.model,
                    prompt_tokens=in_tok,
                    completion_tokens=out_tok,
                    total_tokens=tot_tok,
                    cost_usd=cost,
                    latency_ms=latency_ms,
                    success=True,
                )
            )
            await db.commit()
            await telemetry_hub.broadcast(
                "request_completed",
                {
                    "request_id": request_id,
                    "provider_id": provider.id,
                    "account_id": selected.id,
                    "tokens": tot_tok,
                    "latency_ms": latency_ms,
                },
            )
            return JSONResponse(content=result, headers={"X-Request-ID": request_id})
        except Exception as exc:
            latency_ms = round((time.perf_counter() - start) * 1000, 2)
            selected.active_requests = max(0, selected.active_requests - 1)
            last_error = str(exc)
            smart_router.record_failure(selected, last_error, cb_threshold, cb_cooldown)
            db.add(
                RequestAttempt(
                    request_id=request_id,
                    attempt_number=attempts,
                    provider_id=provider.id,
                    account_id=selected.id,
                    status="failed",
                    latency_ms=latency_ms,
                    error_message=last_error[:500],
                )
            )
            await telemetry_hub.broadcast(
                "request_failed",
                {
                    "request_id": request_id,
                    "provider_id": provider.id,
                    "account_id": selected.id,
                    "error": last_error[:200],
                },
            )
            if attempts <= max_retries:
                await asyncio.sleep(min(2.0, 0.25 * (2 ** (attempts - 1))))

    gw_req.status = "failed"
    gw_req.error_message = last_error[:500]
    await db.commit()
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE if attempts == 0 else status.HTTP_502_BAD_GATEWAY
    raise HTTPException(
        status_code=status_code,
        detail={"error": {"message": last_error, "request_id": request_id, "attempts": attempts}},
    )


@router.post("/v1/chat/completions")
async def openai_chat_completions(
    payload: ChatCompletionRequest,
    api_key: ApiKey = Depends(authenticate_gateway_key),
    db: AsyncSession = Depends(get_db),
):
    return await _execute_gateway_chat(payload, api_key.id, db)


@router.post("/api/gateway/playground")
async def gateway_playground(
    payload: ChatCompletionRequest,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    """Authenticated dashboard endpoint to test gateway routing with real provider calls."""
    return await _execute_gateway_chat(payload, None, db)


@router.get("/v1/models")
async def list_gateway_models(
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(AIModel, Provider)
        .join(Provider, AIModel.provider_id == Provider.id)
        .where(AIModel.enabled.is_(True), Provider.enabled.is_(True))
    )
    rows = res.all()
    return {
        "object": "list",
        "data": [
            {
                "id": model.model_id,
                "object": "model",
                "owned_by": provider.id,
                "display_name": model.display_name,
                "context_window": model.context_window,
            }
            for model, provider in rows
        ],
    }


@router.get("/api/gateway/routing-policy")
async def get_routing_policy(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(RoutingPolicy).where(RoutingPolicy.is_active.is_(True)))
    policy = res.scalar_one_or_none()
    if not policy:
        raise HTTPException(status_code=404, detail="No active routing policy")
    return {
        "id": policy.id,
        "name": policy.name,
        "strategy": policy.strategy,
        "max_retries": policy.max_retries,
        "timeout_seconds": policy.timeout_seconds,
        "circuit_breaker_threshold": policy.circuit_breaker_threshold,
        "circuit_breaker_cooldown_sec": policy.circuit_breaker_cooldown_sec,
        "failover_enabled": policy.failover_enabled,
    }


@router.put("/api/gateway/routing-policy")
async def update_routing_policy(
    payload: RoutingPolicyUpdate,
    user: User = Depends(require_role("admin", "operator")),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(RoutingPolicy).where(RoutingPolicy.is_active.is_(True)))
    policy = res.scalar_one_or_none()
    if not policy:
        raise HTTPException(status_code=404, detail="No active routing policy")
    for k, v in payload.model_dump().items():
        setattr(policy, k, v)
    await db.commit()
    await telemetry_hub.broadcast("routing_policy_updated", payload.model_dump())
    return {"updated": True, **payload.model_dump()}
