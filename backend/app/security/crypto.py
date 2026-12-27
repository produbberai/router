"""Cryptographic helpers for credential encryption, password hashing, and masking."""
import hashlib
import hmac
import secrets
import bcrypt
from cryptography.fernet import Fernet, InvalidToken
from backend.app.core.config import get_settings


def _get_fernet() -> Fernet:
    key = get_settings().effective_encryption_key
    return Fernet(key.encode() if isinstance(key, str) else key)


def encrypt_secret(plaintext: str) -> str:
    """Encrypt a sensitive credential using Fernet symmetric encryption."""
    if not plaintext:
        return ""
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_secret(ciphertext: str) -> str:
    """Decrypt a stored credential. Raises ValueError if invalid."""
    if not ciphertext:
        return ""
    try:
        return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        raise ValueError("Unable to decrypt stored credential; encryption key mismatch.") from exc


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))


def hash_api_key(raw_key: str) -> str:
    """Hash an API gateway key with SHA-256 for lookup without storing plaintext."""
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def verify_api_key_hash(raw_key: str, expected_hash: str) -> bool:
    return hmac.compare_digest(hash_api_key(raw_key), expected_hash)


def generate_api_key(prefix: str = "khs-muse") -> tuple[str, str, str]:
    """Generate (raw_key, key_prefix, key_hash)."""
    token = secrets.token_urlsafe(32)
    raw_key = f"{prefix}-{token}"
    return raw_key, raw_key[:14], hash_api_key(raw_key)


def mask_secret(secret: str, visible_start: int = 4, visible_end: int = 4) -> str:
    if not secret:
        return ""
    if len(secret) <= visible_start + visible_end:
        return "*" * len(secret)
    return f"{secret[:visible_start]}...{secret[-visible_end:]}"


def mask_email(value: str) -> str:
    """Mask an email or username so sensitive identifiers are never exposed."""
    if not value:
        return "***"
    if "@" not in value:
        if len(value) <= 3:
            return "*" * len(value)
        return f"{value[:2]}***{value[-1]}"
    local, domain = value.split("@", 1)
    masked_local = f"{local[:2]}***" if len(local) > 2 else f"{local[0]}***"
    return f"{masked_local}@{domain}"
