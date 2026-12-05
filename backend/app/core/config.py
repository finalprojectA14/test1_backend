"""Application settings, loaded from environment variables / backend/.env."""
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
    def upload_path(self) -> Path:
        p = Path(self.upload_dir)
        return p if p.is_absolute() else BACKEND_DIR / p

    def check_production_safety(self) -> None:
        if self.is_production and self.secret_key == PLACEHOLDER_SECRET:
            raise RuntimeError("Refusing to start in production with the placeholder SECRET_KEY. Set SECRET_KEY in the environment.")


@lru_cache
def get_settings() -> Settings:
    return Settings()
