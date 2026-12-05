"""Small in-memory rate limiter for login / password-reset endpoints (no extra dependency).

Limits are per process: with several Uvicorn workers each worker counts separately, which still
blocks brute-force attempts effectively. Use a shared store (e.g. Redis) only if you scale out widely.
"""
import threading
import time
from collections import deque

from app.core.errors import AppError


class RateLimiter:
    def __init__(self, max_attempts: int, window_seconds: int):
        self.max_attempts = max_attempts
        self.window = window_seconds
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def hit(self, key: str, message: str = "Too many attempts. Please wait a few minutes and try again.") -> None:
        now = time.monotonic()
        with self._lock:
            q = self._hits.setdefault(key, deque())
            while q and now - q[0] > self.window:
                q.popleft()
            if len(q) >= self.max_attempts:
                retry = int(self.window - (now - q[0])) + 1
                raise AppError(message, 429, headers={"Retry-After": str(retry)})
            q.append(now)
            if len(self._hits) > 50_000:  # bound memory under abuse
                self._hits = {k: v for k, v in self._hits.items() if v and now - v[-1] <= self.window}

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


login_limiter = RateLimiter(max_attempts=10, window_seconds=15 * 60)      # per IP + email
login_ip_limiter = RateLimiter(max_attempts=50, window_seconds=15 * 60)   # per IP
reset_limiter = RateLimiter(max_attempts=5, window_seconds=60 * 60)       # forgot-password per IP
