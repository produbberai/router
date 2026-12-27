"""Application configuration loaded from environment variables."""
from functools import lru_cache
import logging
import secrets
from typing import List
from cryptography.fernet import Fernet
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger("khs_muse.config")

_EPHEMERAL_SECRET_KEY = secrets.token_urlsafe(32)
_EPHEMERAL_FERNET_KEY = Fernet.generate_key().decode()


class Settings(BaseSettings):
    APP_NAME: str = "KHS MUSE AI ROUTER PRO"
    APP_VERSION: str = "1.1.0"
    APP_ENV: str = "development"
    DEBUG: bool = False

    SECRET_KEY: str = ""
    ENCRYPTION_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720

    DEFAULT_ADMIN_EMAIL: str = "admin@khsmuse.local"
    DEFAULT_ADMIN_PASSWORD: str = ""

    DATABASE_URL: str = "sqlite+aiosqlite:///./khs_muse.db"
    MONGODB_URI: str = ""
    MONGODB_DB_NAME: str = "khs_muse"
    REDIS_URL: str = "redis://localhost:6379/0"

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"
    GATEWAY_DEFAULT_RATE_LIMIT_RPM: int = 120
    GATEWAY_DEFAULT_TIMEOUT_SECONDS: int = 60

    OPENAI_API_KEY: str = ""
    ANTHROPIC_API_KEY: str = ""
    GEMINI_API_KEY: str = ""
    DEEPSEEK_API_KEY: str = ""
    QWEN_API_KEY: str = ""
    OPENROUTER_API_KEY: str = ""
    NVIDIA_NIM_API_KEY: str = ""
    CEREBRAS_API_KEY: str = ""
    OLLAMA_BASE_URL: str = "http://localhost:11434"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def effective_secret_key(self) -> str:
        if not self.SECRET_KEY or self.SECRET_KEY.startswith("CHANGE_ME"):
            logger.warning("SECRET_KEY is not configured; using ephemeral runtime key.")
            return _EPHEMERAL_SECRET_KEY
        return self.SECRET_KEY

    @property
    def effective_encryption_key(self) -> str:
        if not self.ENCRYPTION_KEY or self.ENCRYPTION_KEY.startswith("CHANGE_ME"):
            logger.warning("ENCRYPTION_KEY is not configured; using ephemeral runtime Fernet key.")
            return _EPHEMERAL_FERNET_KEY
        return self.ENCRYPTION_KEY


@lru_cache()
def get_settings() -> Settings:
    return Settings()
