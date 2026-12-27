"""Real AI Provider protocol adapters (OpenAI-compatible, Anthropic, Gemini, Ollama)."""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
import json
import time
from typing import Any, AsyncGenerator, Optional
import httpx


@dataclass
class VerificationResult:
    ok: bool
    status: str  # Ready | Unauthorized | Rate Limited | Error
    latency_ms: float
    models: list[str]
    error: Optional[str] = None


def _build_client(timeout: int = 60, proxy_url: Optional[str] = None) -> httpx.AsyncClient:
    if proxy_url and proxy_url.startswith("socks"):
        from httpx_socks import AsyncProxyTransport

        transport = AsyncProxyTransport.from_url(proxy_url)
        return httpx.AsyncClient(transport=transport, timeout=timeout)
    if proxy_url:
        return httpx.AsyncClient(proxy=proxy_url, timeout=timeout)
    return httpx.AsyncClient(timeout=timeout)


def _classify_http_status(status_code: int, detail: str) -> str:
    if status_code in (401, 403):
        return "Unauthorized"
    if status_code == 429:
        return "Rate Limited"
    return "Error"


class BaseProviderAdapter(ABC):
    @abstractmethod
    async def verify(
        self,
        base_url: str,
        api_key: Optional[str],
        proxy_url: Optional[str] = None,
        timeout: int = 15,
    ) -> VerificationResult:
        ...

    @abstractmethod
    async def chat_completion(
        self,
        base_url: str,
        api_key: Optional[str],
        payload: dict[str, Any],
        proxy_url: Optional[str] = None,
        timeout: int = 60,
    ) -> dict[str, Any]:
        ...

    @abstractmethod
    async def stream_chat_completion(
        self,
        base_url: str,
        api_key: Optional[str],
        payload: dict[str, Any],
        proxy_url: Optional[str] = None,
        timeout: int = 60,
    ) -> AsyncGenerator[str, None]:
        ...


class OpenAICompatibleAdapter(BaseProviderAdapter):
    """Covers OpenAI, DeepSeek, Qwen, OpenRouter, NVIDIA NIM, Cerebras."""

    def _headers(self, api_key: Optional[str]) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        return headers

    async def verify(
        self,
        base_url: str,
        api_key: Optional[str],
        proxy_url: Optional[str] = None,
        timeout: int = 15,
    ) -> VerificationResult:
        if not api_key:
            return VerificationResult(
                ok=False,
                status="Unauthorized",
                latency_ms=0.0,
                models=[],
                error="Missing API key credential.",
            )
        url = f"{base_url.rstrip('/')}/models"
        start = time.perf_counter()
        try:
            async with _build_client(timeout=timeout, proxy_url=proxy_url) as client:
                resp = await client.get(url, headers=self._headers(api_key))
            latency = round((time.perf_counter() - start) * 1000, 2)
            if resp.status_code == 200:
                data = resp.json()
                models = [m["id"] for m in data.get("data", []) if isinstance(m, dict) and "id" in m]
                return VerificationResult(ok=True, status="Ready", latency_ms=latency, models=models[:50])
            return VerificationResult(
                ok=False,
                status=_classify_http_status(resp.status_code, resp.text),
                latency_ms=latency,
                models=[],
                error=f"HTTP {resp.status_code}: {resp.text[:300]}",
            )
        except Exception as exc:
            latency = round((time.perf_counter() - start) * 1000, 2)
            return VerificationResult(ok=False, status="Error", latency_ms=latency, models=[], error=str(exc))

    async def chat_completion(
        self,
        base_url: str,
        api_key: Optional[str],
        payload: dict[str, Any],
        proxy_url: Optional[str] = None,
        timeout: int = 60,
    ) -> dict[str, Any]:
        if not api_key:
            raise ValueError("Missing API key credential for OpenAI-compatible provider.")
        url = f"{base_url.rstrip('/')}/chat/completions"
        req_payload = {**payload, "stream": False}
        async with _build_client(timeout=timeout, proxy_url=proxy_url) as client:
            resp = await client.post(url, headers=self._headers(api_key), json=req_payload)
            if resp.status_code >= 400:
                raise httpx.HTTPStatusError(
                    f"Provider returned HTTP {resp.status_code}: {resp.text[:400]}",
                    request=resp.request,
                    response=resp,
                )
            return resp.json()

    async def stream_chat_completion(
        self,
        base_url: str,
        api_key: Optional[str],
        payload: dict[str, Any],
        proxy_url: Optional[str] = None,
        timeout: int = 60,
    ) -> AsyncGenerator[str, None]:
        if not api_key:
            raise ValueError("Missing API key credential for OpenAI-compatible provider.")
        url = f"{base_url.rstrip('/')}/chat/completions"
        req_payload = {**payload, "stream": True}
        async with _build_client(timeout=timeout, proxy_url=proxy_url) as client:
            async with client.stream("POST", url, headers=self._headers(api_key), json=req_payload) as resp:
                if resp.status_code >= 400:
                    body = await resp.aread()
                    raise httpx.HTTPStatusError(
                        f"Provider stream returned HTTP {resp.status_code}: {body.decode(errors='ignore')[:400]}",
                        request=resp.request,
                        response=resp,
                    )
                async for line in resp.aiter_lines():
                    if line:
                        yield f"{line}\n\n" if not line.endswith("\n\n") else line


class AnthropicAdapter(BaseProviderAdapter):
    """Anthropic Messages API adapter with OpenAI response normalization."""

    def _headers(self, api_key: str) -> dict[str, str]:
        return {
            "Content-Type": "application/json",
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
        }

    async def verify(
        self,
        base_url: str,
        api_key: Optional[str],
        proxy_url: Optional[str] = None,
        timeout: int = 15,
    ) -> VerificationResult:
        if not api_key:
            return VerificationResult(
                ok=False, status="Unauthorized", latency_ms=0.0, models=[], error="Missing Anthropic API key."
            )
        url = f"{base_url.rstrip('/')}/models"
        start = time.perf_counter()
        try:
            async with _build_client(timeout=timeout, proxy_url=proxy_url) as client:
                resp = await client.get(url, headers=self._headers(api_key))
            latency = round((time.perf_counter() - start) * 1000, 2)
            if resp.status_code == 200:
                data = resp.json()
                models = [m["id"] for m in data.get("data", []) if isinstance(m, dict) and "id" in m]
                return VerificationResult(ok=True, status="Ready", latency_ms=latency, models=models)
            return VerificationResult(
                ok=False,
                status=_classify_http_status(resp.status_code, resp.text),
                latency_ms=latency,
                models=[],
                error=f"HTTP {resp.status_code}: {resp.text[:300]}",
            )
        except Exception as exc:
            latency = round((time.perf_counter() - start) * 1000, 2)
            return VerificationResult(ok=False, status="Error", latency_ms=latency, models=[], error=str(exc))

    def _convert_payload(self, payload: dict[str, Any], stream: bool) -> dict[str, Any]:
        system_parts = []
        messages = []
        for m in payload.get("messages", []):
            if m.get("role") == "system":
                system_parts.append(m.get("content", ""))
            else:
                messages.append({"role": m.get("role", "user"), "content": m.get("content", "")})
        body: dict[str, Any] = {
            "model": payload["model"],
            "messages": messages,
            "max_tokens": payload.get("max_tokens") or 1024,
            "stream": stream,
        }
        if system_parts:
            body["system"] = "\n".join(system_parts)
        if "temperature" in payload and payload["temperature"] is not None:
            body["temperature"] = payload["temperature"]
        return body

    async def chat_completion(
        self,
        base_url: str,
        api_key: Optional[str],
        payload: dict[str, Any],
        proxy_url: Optional[str] = None,
        timeout: int = 60,
    ) -> dict[str, Any]:
        if not api_key:
            raise ValueError("Missing Anthropic API key.")
        url = f"{base_url.rstrip('/')}/messages"
        body = self._convert_payload(payload, stream=False)
        async with _build_client(timeout=timeout, proxy_url=proxy_url) as client:
            resp = await client.post(url, headers=self._headers(api_key), json=body)
            if resp.status_code >= 400:
                raise httpx.HTTPStatusError(
                    f"Anthropic HTTP {resp.status_code}: {resp.text[:400]}",
                    request=resp.request,
                    response=resp,
                )
            data = resp.json()
        text = "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")
        usage = data.get("usage", {})
        in_tok = usage.get("input_tokens", 0)
        out_tok = usage.get("output_tokens", 0)
        return {
            "id": data.get("id", f"chatcmpl-{int(time.time())}"),
            "object": "chat.completion",
            "created": int(time.time()),
            "model": data.get("model", payload["model"]),
            "choices": [
                {
                    "index": 0,
                    "message": {"role": "assistant", "content": text},
                    "finish_reason": "stop",
                }
            ],
            "usage": {
                "prompt_tokens": in_tok,
                "completion_tokens": out_tok,
                "total_tokens": in_tok + out_tok,
            },
        }

    async def stream_chat_completion(
        self,
        base_url: str,
        api_key: Optional[str],
        payload: dict[str, Any],
        proxy_url: Optional[str] = None,
        timeout: int = 60,
    ) -> AsyncGenerator[str, None]:
        if not api_key:
            raise ValueError("Missing Anthropic API key.")
        url = f"{base_url.rstrip('/')}/messages"
        body = self._convert_payload(payload, stream=True)
        async with _build_client(timeout=timeout, proxy_url=proxy_url) as client:
            async with client.stream("POST", url, headers=self._headers(api_key), json=body) as resp:
                if resp.status_code >= 400:
                    err = await resp.aread()
                    raise httpx.HTTPStatusError(
                        f"Anthropic stream HTTP {resp.status_code}: {err.decode(errors='ignore')[:400]}",
                        request=resp.request,
                        response=resp,
                    )
                async for line in resp.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    raw = line[5:].strip()
                    if not raw:
                        continue
                    evt = json.loads(raw)
                    if evt.get("type") == "content_block_delta":
                        delta_text = evt.get("delta", {}).get("text", "")
                        chunk = {
                            "id": f"chatcmpl-{int(time.time())}",
                            "object": "chat.completion.chunk",
                            "created": int(time.time()),
                            "model": payload["model"],
                            "choices": [{"index": 0, "delta": {"content": delta_text}, "finish_reason": None}],
                        }
                        yield f"data: {json.dumps(chunk)}\n\n"
                    elif evt.get("type") == "message_stop":
                        yield "data: [DONE]\n\n"


class GeminiAdapter(BaseProviderAdapter):
    """Google Gemini REST API adapter."""

    def _headers(self, api_key: str) -> dict[str, str]:
        return {"Content-Type": "application/json", "x-goog-api-key": api_key}

    async def verify(
        self,
        base_url: str,
        api_key: Optional[str],
        proxy_url: Optional[str] = None,
        timeout: int = 15,
    ) -> VerificationResult:
        if not api_key:
            return VerificationResult(
                ok=False, status="Unauthorized", latency_ms=0.0, models=[], error="Missing Gemini API key."
            )
        url = f"{base_url.rstrip('/')}/models"
        start = time.perf_counter()
        try:
            async with _build_client(timeout=timeout, proxy_url=proxy_url) as client:
                resp = await client.get(url, headers=self._headers(api_key))
            latency = round((time.perf_counter() - start) * 1000, 2)
            if resp.status_code == 200:
                data = resp.json()
                models = [
                    m["name"].replace("models/", "")
                    for m in data.get("models", [])
                    if isinstance(m, dict) and "name" in m
                ]
                return VerificationResult(ok=True, status="Ready", latency_ms=latency, models=models[:50])
            return VerificationResult(
                ok=False,
                status=_classify_http_status(resp.status_code, resp.text),
                latency_ms=latency,
                models=[],
                error=f"HTTP {resp.status_code}: {resp.text[:300]}",
            )
        except Exception as exc:
            latency = round((time.perf_counter() - start) * 1000, 2)
            return VerificationResult(ok=False, status="Error", latency_ms=latency, models=[], error=str(exc))

    def _convert_payload(self, payload: dict[str, Any]) -> dict[str, Any]:
        contents = []
        for m in payload.get("messages", []):
            role = "model" if m.get("role") == "assistant" else "user"
            contents.append({"role": role, "parts": [{"text": m.get("content", "")}]})
        body: dict[str, Any] = {"contents": contents}
        gen_cfg: dict[str, Any] = {}
        if payload.get("temperature") is not None:
            gen_cfg["temperature"] = payload["temperature"]
        if payload.get("max_tokens") is not None:
            gen_cfg["maxOutputTokens"] = payload["max_tokens"]
        if gen_cfg:
            body["generationConfig"] = gen_cfg
        return body

    async def chat_completion(
        self,
        base_url: str,
        api_key: Optional[str],
        payload: dict[str, Any],
        proxy_url: Optional[str] = None,
        timeout: int = 60,
    ) -> dict[str, Any]:
        if not api_key:
            raise ValueError("Missing Gemini API key.")
        model = payload["model"]
        url = f"{base_url.rstrip('/')}/models/{model}:generateContent"
        async with _build_client(timeout=timeout, proxy_url=proxy_url) as client:
            resp = await client.post(url, headers=self._headers(api_key), json=self._convert_payload(payload))
            if resp.status_code >= 400:
                raise httpx.HTTPStatusError(
                    f"Gemini HTTP {resp.status_code}: {resp.text[:400]}",
                    request=resp.request,
                    response=resp,
                )
            data = resp.json()
        candidates = data.get("candidates", [])
        text = ""
        if candidates:
            parts = candidates[0].get("content", {}).get("parts", [])
            text = "".join(p.get("text", "") for p in parts)
        usage_meta = data.get("usageMetadata", {})
        in_tok = usage_meta.get("promptTokenCount", 0)
        out_tok = usage_meta.get("candidatesTokenCount", 0)
        return {
            "id": f"chatcmpl-{int(time.time())}",
            "object": "chat.completion",
            "created": int(time.time()),
            "model": model,
            "choices": [{"index": 0, "message": {"role": "assistant", "content": text}, "finish_reason": "stop"}],
            "usage": {
                "prompt_tokens": in_tok,
                "completion_tokens": out_tok,
                "total_tokens": usage_meta.get("totalTokenCount", in_tok + out_tok),
            },
        }

    async def stream_chat_completion(
        self,
        base_url: str,
        api_key: Optional[str],
        payload: dict[str, Any],
        proxy_url: Optional[str] = None,
        timeout: int = 60,
    ) -> AsyncGenerator[str, None]:
        if not api_key:
            raise ValueError("Missing Gemini API key.")
        model = payload["model"]
        url = f"{base_url.rstrip('/')}/models/{model}:streamGenerateContent?alt=sse"
        async with _build_client(timeout=timeout, proxy_url=proxy_url) as client:
            async with client.stream("POST", url, headers=self._headers(api_key), json=self._convert_payload(payload)) as resp:
                if resp.status_code >= 400:
                    err = await resp.aread()
                    raise httpx.HTTPStatusError(
                        f"Gemini stream HTTP {resp.status_code}: {err.decode(errors='ignore')[:400]}",
                        request=resp.request,
                        response=resp,
                    )
                async for line in resp.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    raw = line[5:].strip()
                    if not raw:
                        continue
                    evt = json.loads(raw)
                    candidates = evt.get("candidates", [])
                    if candidates:
                        parts = candidates[0].get("content", {}).get("parts", [])
                        text = "".join(p.get("text", "") for p in parts)
                        if text:
                            chunk = {
                                "id": f"chatcmpl-{int(time.time())}",
                                "object": "chat.completion.chunk",
                                "created": int(time.time()),
                                "model": model,
                                "choices": [{"index": 0, "delta": {"content": text}, "finish_reason": None}],
                            }
                            yield f"data: {json.dumps(chunk)}\n\n"
        yield "data: [DONE]\n\n"


class OllamaAdapter(BaseProviderAdapter):
    """Local Ollama server adapter."""

    async def verify(
        self,
        base_url: str,
        api_key: Optional[str] = None,
        proxy_url: Optional[str] = None,
        timeout: int = 10,
    ) -> VerificationResult:
        url = f"{base_url.rstrip('/')}/api/tags"
        start = time.perf_counter()
        try:
            async with _build_client(timeout=timeout, proxy_url=proxy_url) as client:
                resp = await client.get(url)
            latency = round((time.perf_counter() - start) * 1000, 2)
            if resp.status_code == 200:
                data = resp.json()
                models = [m["name"] for m in data.get("models", []) if isinstance(m, dict) and "name" in m]
                return VerificationResult(ok=True, status="Ready", latency_ms=latency, models=models)
            return VerificationResult(
                ok=False, status="Error", latency_ms=latency, models=[], error=f"HTTP {resp.status_code}"
            )
        except Exception as exc:
            latency = round((time.perf_counter() - start) * 1000, 2)
            return VerificationResult(ok=False, status="Error", latency_ms=latency, models=[], error=str(exc))

    async def chat_completion(
        self,
        base_url: str,
        api_key: Optional[str],
        payload: dict[str, Any],
        proxy_url: Optional[str] = None,
        timeout: int = 60,
    ) -> dict[str, Any]:
        url = f"{base_url.rstrip('/')}/v1/chat/completions"
        req_payload = {**payload, "stream": False}
        async with _build_client(timeout=timeout, proxy_url=proxy_url) as client:
            resp = await client.post(url, json=req_payload)
            resp.raise_for_status()
            return resp.json()

    async def stream_chat_completion(
        self,
        base_url: str,
        api_key: Optional[str],
        payload: dict[str, Any],
        proxy_url: Optional[str] = None,
        timeout: int = 60,
    ) -> AsyncGenerator[str, None]:
        url = f"{base_url.rstrip('/')}/v1/chat/completions"
        req_payload = {**payload, "stream": True}
        async with _build_client(timeout=timeout, proxy_url=proxy_url) as client:
            async with client.stream("POST", url, json=req_payload) as resp:
                resp.raise_for_status()
                async for line in resp.aiter_lines():
                    if line:
                        yield f"{line}\n\n" if not line.endswith("\n\n") else line


ADAPTER_REGISTRY: dict[str, BaseProviderAdapter] = {
    "openai": OpenAICompatibleAdapter(),
    "anthropic": AnthropicAdapter(),
    "gemini": GeminiAdapter(),
    "ollama": OllamaAdapter(),
}


def get_adapter(adapter_type: str) -> BaseProviderAdapter:
    return ADAPTER_REGISTRY.get(adapter_type, ADAPTER_REGISTRY["openai"])
