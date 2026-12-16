import os
import ssl
from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings

# CA bundle locations on common Linux images, used if Python's default CA store is empty.
_CA_BUNDLES = ("/etc/pki/tls/certs/ca-bundle.crt", "/etc/ssl/certs/ca-certificates.crt", "/etc/ssl/cert.pem")


def _ssl_context(ca_file: str) -> ssl.SSLContext:
    """A verifying TLS context (certificate + hostname) for the MySQL connection."""
    if ca_file:
        return ssl.create_default_context(cafile=ca_file)
    ctx = ssl.create_default_context()
    if ctx.cert_store_stats().get("x509_ca", 0) == 0:
        for path in _CA_BUNDLES:
            if os.path.isfile(path):
                ctx.load_verify_locations(cafile=path)
                break
    return ctx


def connect_args() -> dict:
    """Driver options shared by the app and Alembic (TLS when DATABASE_SSL=true)."""
    settings = get_settings()
    return {"ssl": _ssl_context(settings.database_ssl_ca)} if settings.database_ssl else {}


def _engine_kwargs() -> dict:
    settings = get_settings()
    kwargs: dict = {"pool_pre_ping": True, "pool_recycle": 1800}
    if args := connect_args():
        kwargs["connect_args"] = args
    if settings.on_vercel:
        # Serverless: each function instance keeps only a couple of connections, recycled
        # before the database's idle timeout, so the free database tier isn't exhausted.
        kwargs.update(pool_size=2, max_overflow=2, pool_recycle=300)
    return kwargs


engine = create_engine(get_settings().database_url, **_engine_kwargs())
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
