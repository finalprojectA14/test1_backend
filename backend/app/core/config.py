"""Application settings, loaded from environment variables / backend/.env."""
import os
from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
PLACEHOLDER_SECRET = "CHANGE_ME_TO_A_LONG_RANDOM_STRING"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore")

    environment: str = "development"
    database_url: str = "mysql+pymysql://tasknest:CHANGE_ME@localhost:3306/tasknest?charset=utf8mb4"  # set DATABASE_URL in backend/.env
    secret_key: str = PLACEHOLDER_SECRET
    access_token_expire_minutes: int = 480
    jwt_algorithm: str = "HS256"
    cors_origins: str = "http://localhost:5173,http://localhost:4173"
    upload_dir: str = "uploads"
    max_upload_mb: int = 10
    # TLS to the database. Required by TiDB Cloud and most hosted MySQL services.
    # DATABASE_SSL_CA: optional path to a CA bundle; empty = the system's trusted CAs.
    database_ssl: bool = False
    database_ssl_ca: str = ""
    # File storage: "local" (UPLOAD_DIR on disk), "r2" (Cloudflare R2 bucket) or "blob" (Vercel Blob).
    # Empty = "r2" when R2 is configured, else "blob" when a Blob store is connected, otherwise "local".
    # Vercel sets these when a Blob store is connected to the project: BLOB_STORE_ID (OIDC, the default)
    # and/or BLOB_READ_WRITE_TOKEN (when the read-write token option is chosen).
    storage_backend: str = ""
    blob_store_id: str = ""
    blob_read_write_token: str = ""
    blob_prefix: str = "tasknest"
    # Cloudflare R2 (S3-compatible API). Create an R2 API token with "Object Read & Write" on the bucket.
    # R2_ENDPOINT is optional: by default https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com.
    r2_account_id: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_bucket: str = ""
    r2_endpoint: str = ""
    r2_prefix: str = "tasknest"
    # Writing help (Claude API). Off unless ANTHROPIC_API_KEY is set. The key stays on the server.
    anthropic_api_key: str = ""
    writing_model: str = "claude-opus-5-6"
    writing_daily_limit: int = 20  # successful drafts per user per day (UTC)
    frontend_url: str = "http://localhost:5173"
    bcrypt_rounds: int = 12
    # Optional SMTP for password-reset emails (Python's built-in smtplib; no extra dependency).
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_starttls: bool = True

    @field_validator("secret_key")
    @classmethod
    def _secret_long_enough(cls, v: str) -> str:
        if len(v) < 32:  # HS256 keys should be at least 32 bytes
            raise ValueError("SECRET_KEY must be at least 32 characters")
        return v

    @property
    def is_production(self) -> bool:
        return self.environment.lower() == "production"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def on_vercel(self) -> bool:
        return bool(os.environ.get("VERCEL"))

    @property
    def storage(self) -> str:
        choice = self.storage_backend.strip().lower()
        if choice:
            return choice
        if self.r2_connected:
            return "r2"
        return "blob" if self.blob_connected else "local"

    @property
    def r2_connected(self) -> bool:
        return all(v.strip() for v in (self.r2_access_key_id, self.r2_secret_access_key, self.r2_bucket)) and bool(
            self.r2_account_id.strip() or self.r2_endpoint.strip())

    @property
    def r2_endpoint_url(self) -> str:
        return self.r2_endpoint.strip() or f"https://{self.r2_account_id.strip()}.r2.cloudflarestorage.com"

    @property
    def blob_connected(self) -> bool:
        return bool(self.blob_store_id.strip() or self.blob_read_write_token.strip())

    @property
    def writing_enabled(self) -> bool:
        return bool(self.anthropic_api_key.strip())

    @property
    def upload_path(self) -> Path:
        p = Path(self.upload_dir)
        return p if p.is_absolute() else BACKEND_DIR / p

    def check_production_safety(self) -> None:
        if self.is_production and self.secret_key == PLACEHOLDER_SECRET:
            raise RuntimeError("Refusing to start in production with the placeholder SECRET_KEY. Set SECRET_KEY in the environment.")
        if self.storage not in ("local", "blob", "r2"):
            raise RuntimeError("STORAGE_BACKEND must be 'local', 'r2' or 'blob'.")
        if self.storage == "r2" and not self.r2_connected:
            raise RuntimeError("STORAGE_BACKEND=r2 needs R2_ACCOUNT_ID (or R2_ENDPOINT), R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET.")
        if self.storage == "blob" and not self.blob_connected:
            raise RuntimeError("STORAGE_BACKEND=blob needs a connected Blob store (BLOB_STORE_ID or BLOB_READ_WRITE_TOKEN).")


@lru_cache
def get_settings() -> Settings:
    return Settings()
