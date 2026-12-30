"""TaskNest API – FastAPI application entry point.

Run locally:  uvicorn app.main:app --reload   (from the backend/ folder)
Docs:         http://localhost:8000/docs
"""
import logging
import ssl

from fastapi import FastAPI
from fastapi import Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy import text

from app.api.routes import activities, ai, auth, notifications, progress, projects, reports, reviews, suggestions, tasks, teams, users
from app.core.config import get_settings
from app.core.errors import register_error_handlers
from app.db.session import engine
from app.services.files import VercelHeadersMiddleware

def db_error_code(exc: BaseException) -> str:
    """A short, secret-free reason for a failed database connection.

    The MySQL error number when there is one (1045 access denied, 1049 unknown database,
    2003 server unreachable), "ssl" for TLS/certificate problems, else the error type.
    Never includes the message, which can contain the user name or host.
    """
    seen: set[int] = set()
    current: BaseException | None = exc
    while current is not None and id(current) not in seen:
        seen.add(id(current))
        if isinstance(current, ssl.SSLError):
            return "ssl"
        current = getattr(current, "orig", None) or current.__cause__ or current.__context__
    orig = getattr(exc, "orig", None) or exc
    args = getattr(orig, "args", ())
    if args and isinstance(args[0], int):
        text_ = str(args[1]) if len(args) > 1 else ""
        if "SSL" in text_ or "CERTIFICATE" in text_.upper():
            return f"{args[0]}-ssl"
        return str(args[0])
    return type(orig).__name__


logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


def create_app() -> FastAPI:
    settings = get_settings()
    settings.check_production_safety()
    app = FastAPI(
        title="TaskNest API",
        version="1.0.0",
        description="Student Project Collaboration & Progress Management Platform – REST API.",
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None if settings.is_production else "/redoc",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Accept"],
        expose_headers=["Content-Disposition"],
    )
    # Compress larger JSON responses (task and activity lists) – typically 70-85% smaller.
    app.add_middleware(GZipMiddleware, minimum_size=1024)

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        if settings.is_production:
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response

    # Vercel sends each function request a short-lived OIDC token in the x-vercel-oidc-token header.
    # The Blob SDK reads it from the vercel.headers context; this exposes it there (no-op otherwise).
    app.add_middleware(VercelHeadersMiddleware)

    register_error_handlers(app)
    for module in (auth, users, teams, projects, tasks, notifications, activities, progress, reports, reviews, suggestions, ai):
        app.include_router(module.router, prefix="/api")

    @app.get("/api/health", tags=["health"])
    def health():
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
        except Exception as exc:  # noqa: BLE001 - report any connection failure
            code = db_error_code(exc)
            logging.getLogger("tasknest").warning("Database health check failed (%s): %s", code, exc)
            return {"status": "degraded", "database": "down", "error": code}
        return {"status": "ok", "database": "up"}

    return app


app = create_app()
