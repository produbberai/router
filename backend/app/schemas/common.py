"""Pydantic schemas for KHS MUSE AI ROUTER PRO API."""
from datetime import datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    email: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict[str, Any]


class ApiKeyCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    rate_limit_rpm: int = Field(default=120, ge=1, le=10000)


class AccountCreate(BaseModel):
    provider_id: str
    label: str = Field(..., min_length=1, max_length=128)
    identity: str = Field(..., min_length=1, max_length=255)
    auth_method: Literal["api_key", "session_token", "oauth_token", "none"] = "api_key"
    secret: Optional[str] = None
    priority: int = Field(default=100, ge=1, le=1000)
    concurrency_limit: int = Field(default=5, ge=1, le=100)
    rate_limit_rpm: int = Field(default=60, ge=1, le=10000)
    usage_limit: int = Field(default=100000, ge=1)
    proxy_id: Optional[str] = None
    available_models: list[str] = Field(default_factory=list)
    enabled: bool = True


class AccountUpdate(BaseModel):
    label: Optional[str] = None
    identity: Optional[str] = None
    secret: Optional[str] = None
    priority: Optional[int] = Field(default=None, ge=1, le=1000)
    concurrency_limit: Optional[int] = Field(default=None, ge=1, le=100)
    rate_limit_rpm: Optional[int] = Field(default=None, ge=1, le=10000)
    usage_limit: Optional[int] = Field(default=None, ge=1)
    proxy_id: Optional[str] = None
    available_models: Optional[list[str]] = None
    enabled: Optional[bool] = None


class AccountBulkIds(BaseModel):
    account_ids: list[str] = Field(default_factory=list)


class AccountImportPayload(BaseModel):
    format: Literal["json", "csv"] = "json"
    content: str


class ProviderCreate(BaseModel):
    id: str = Field(..., min_length=2, max_length=64, pattern="^[a-z0-9_-]+$")
    name: str = Field(..., min_length=1, max_length=100)
    adapter_type: Literal["openai", "anthropic", "gemini", "ollama"] = "openai"
    base_url: str
    auth_scheme: str = "bearer"
    priority: int = Field(default=100, ge=1, le=1000)
    rate_limit_rpm: int = Field(default=60, ge=1, le=10000)
    timeout_seconds: int = Field(default=60, ge=5, le=300)
    enabled: bool = True


class ProviderUpdate(BaseModel):
    name: Optional[str] = None
    base_url: Optional[str] = None
    priority: Optional[int] = Field(default=None, ge=1, le=1000)
    rate_limit_rpm: Optional[int] = Field(default=None, ge=1, le=10000)
    timeout_seconds: Optional[int] = Field(default=None, ge=5, le=300)
    enabled: Optional[bool] = None


class ProviderTestRequest(BaseModel):
    api_key: Optional[str] = None
    proxy_id: Optional[str] = None


class ChatMessage(BaseModel):
    role: Literal["system", "user", "assistant", "tool"]
    content: str


class ChatCompletionRequest(BaseModel):
    model: str
    messages: list[ChatMessage] = Field(..., min_length=1)
    temperature: Optional[float] = Field(default=0.7, ge=0.0, le=2.0)
    max_tokens: Optional[int] = Field(default=None, ge=1)
    stream: bool = False
    provider: Optional[str] = None
    routing_strategy: Optional[
        Literal["round_robin", "least_used", "random", "least_latency", "priority", "health_based"]
    ] = None


class TaskCreate(BaseModel):
    task_type: Literal["verify_account", "chat_completion"] = "chat_completion"
    provider_id: Optional[str] = None
    account_id: Optional[str] = None
    model: Optional[str] = None
    priority: int = Field(default=5, ge=1, le=10)
    payload: dict[str, Any] = Field(default_factory=dict)


class ProxyCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    protocol: Literal["http", "https", "socks5"] = "http"
    host: str = Field(..., min_length=1, max_length=255)
    port: int = Field(..., ge=1, le=65535)
    username: Optional[str] = None
    password: Optional[str] = None
    enabled: bool = True


class RoutingPolicyUpdate(BaseModel):
    strategy: Literal["round_robin", "least_used", "random", "least_latency", "priority", "health_based"]
    max_retries: int = Field(default=2, ge=0, le=5)
    timeout_seconds: int = Field(default=60, ge=5, le=300)
    circuit_breaker_threshold: int = Field(default=3, ge=1, le=20)
    circuit_breaker_cooldown_sec: int = Field(default=60, ge=5, le=3600)
    failover_enabled: bool = True


class SettingUpdate(BaseModel):
    value: dict[str, Any]
    category: str = "general"
