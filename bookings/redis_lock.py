"""
Atomic seat lock store backed by Redis (`SET lock:seat:<seat_id> <user_id> NX EX 300`).

If the `redis` library is missing or the local Redis server is unreachable,
this module degrades gracefully to a thread-safe in-memory TTL store so local
development never crashes while keeping identical atomic NX/EX semantics.
"""
from __future__ import annotations

import logging
import math
import threading
import time
from dataclasses import dataclass
from typing import Optional
from urllib.parse import urlsplit, urlunsplit

from django.conf import settings

logger = logging.getLogger(__name__)

try:
    import redis  # type: ignore
except ImportError:  # pragma: no cover - optional dependency
    redis = None

DEFAULT_LOCK_TTL = getattr(settings, "SEAT_LOCK_TTL_SECONDS", 300)


@dataclass
class LockResult:
    acquired: bool
    owner: Optional[str]
    ttl_seconds: int
    backend: str  # "redis" | "memory"
    already_owned: bool = False


@dataclass
class LockInfo:
    owner: str
    ttl_seconds: int
    backend: str


class SeatLockManager:
    """Thread-safe seat lock coordinator with Redis primary and in-memory fallback."""

    def __init__(self) -> None:
        self._mem_lock = threading.Lock()
        self._mem_store: dict[str, tuple[str, float]] = {}
        self._client = None
        self._redis_retry_after = 0.0
        self._logged_fallback = False

    @staticmethod
    def key_for(seat_id: int | str) -> str:
        return f"lock:seat:{seat_id}"

    @staticmethod
    def _redact_url(url: str) -> str:
        """Mask Redis password in logs (important for Upstash rediss:// URLs)."""
        try:
            parts = urlsplit(url)
            if parts.password:
                user = parts.username or ""
                host = parts.hostname or ""
                port = f":{parts.port}" if parts.port else ""
                netloc = f"{user}:***@{host}{port}"
                return urlunsplit((parts.scheme, netloc, parts.path, parts.query, parts.fragment))
        except Exception:
            pass
        return url

    def _get_redis(self):
        if redis is None:
            return None
        now = time.monotonic()
        if self._client is not None:
            return self._client
        if now < self._redis_retry_after:
            return None
        try:
            url = getattr(settings, "REDIS_URL", "redis://127.0.0.1:6379/0")
            timeout = float(
                getattr(
                    settings,
                    "REDIS_SOCKET_TIMEOUT",
                    2.0 if url.startswith("rediss://") else 0.5,
                )
            )
            kwargs = {
                "decode_responses": True,
                "socket_connect_timeout": timeout,
                "socket_timeout": timeout,
                "retry_on_timeout": True,
            }
            if url.startswith("rediss://"):
                kwargs["ssl_cert_reqs"] = getattr(
                    settings, "REDIS_SSL_CERT_REQS", "required"
                )
            client = redis.Redis.from_url(url, **kwargs)
            client.ping()
            self._client = client
            self._logged_fallback = False
            logger.info("Connected to Redis lock backend at %s", self._redact_url(url))
            return self._client
        except Exception as exc:
            self._client = None
            # Retry connecting to Redis every 15 seconds without stalling every request
            self._redis_retry_after = now + 15.0
            if not self._logged_fallback:
                logger.warning(
                    "Redis unavailable (%s); falling back to in-memory TTL seat locks.",
                    exc,
                )
                self._logged_fallback = True
            return None

    def _handle_redis_failure(self, exc: Exception) -> None:
        self._client = None
        self._redis_retry_after = time.monotonic() + 15.0
        if not self._logged_fallback:
            logger.warning(
                "Redis command failed (%s); falling back to in-memory TTL seat locks.",
                exc,
            )
            self._logged_fallback = True

    def _prune_memory_key(self, key: str, now: float) -> None:
        entry = self._mem_store.get(key)
        if entry and entry[1] <= now:
            del self._mem_store[key]

    def acquire(
        self,
        seat_id: int | str,
        user_id: str,
        ttl_seconds: int = DEFAULT_LOCK_TTL,
    ) -> LockResult:
        """Atomically execute `SET lock:seat:<seat_id> <user_id> NX EX <ttl_seconds>`."""
        key = self.key_for(seat_id)
        client = self._get_redis()

        if client is not None:
            try:
                was_set = client.set(key, user_id, nx=True, ex=ttl_seconds)
                if was_set:
                    return LockResult(
                        acquired=True,
                        owner=user_id,
                        ttl_seconds=ttl_seconds,
                        backend="redis",
                    )

                existing_owner = client.get(key)
                remaining_ttl = client.ttl(key)
                ttl_val = max(0, int(remaining_ttl)) if remaining_ttl and remaining_ttl > 0 else 0

                if existing_owner == user_id:
                    return LockResult(
                        acquired=True,
                        owner=user_id,
                        ttl_seconds=ttl_val or ttl_seconds,
                        backend="redis",
                        already_owned=True,
                    )

                return LockResult(
                    acquired=False,
                    owner=existing_owner,
                    ttl_seconds=ttl_val,
                    backend="redis",
                )
            except Exception as exc:
                self._handle_redis_failure(exc)

        # Graceful in-memory atomic fallback with identical NX EX semantics
        with self._mem_lock:
            now = time.time()
            self._prune_memory_key(key, now)
            existing = self._mem_store.get(key)
            if existing is None:
                self._mem_store[key] = (user_id, now + ttl_seconds)
                return LockResult(
                    acquired=True,
                    owner=user_id,
                    ttl_seconds=ttl_seconds,
                    backend="memory",
                )

            existing_owner, expires_at = existing
            remaining_ttl = max(0, int(math.ceil(expires_at - now)))
            if existing_owner == user_id:
                return LockResult(
                    acquired=True,
                    owner=user_id,
                    ttl_seconds=remaining_ttl,
                    backend="memory",
                    already_owned=True,
                )

            return LockResult(
                acquired=False,
                owner=existing_owner,
                ttl_seconds=remaining_ttl,
                backend="memory",
            )

    def get(self, seat_id: int | str) -> Optional[LockInfo]:
        """Return active lock owner and remaining TTL for a seat, or None if unlocked."""
        key = self.key_for(seat_id)
        client = self._get_redis()
        if client is not None:
            try:
                pipe = client.pipeline()
                pipe.get(key)
                pipe.ttl(key)
                owner, ttl_raw = pipe.execute()
                if owner is None:
                    return None
                ttl_val = max(0, int(ttl_raw)) if ttl_raw and ttl_raw > 0 else 0
                if ttl_val <= 0:
                    return None
                return LockInfo(owner=owner, ttl_seconds=ttl_val, backend="redis")
            except Exception as exc:
                self._handle_redis_failure(exc)

        with self._mem_lock:
            now = time.time()
            self._prune_memory_key(key, now)
            entry = self._mem_store.get(key)
            if entry is None:
                return None
            owner, expires_at = entry
            ttl_val = max(0, int(math.ceil(expires_at - now)))
            if ttl_val <= 0:
                del self._mem_store[key]
                return None
            return LockInfo(owner=owner, ttl_seconds=ttl_val, backend="memory")

    def get_many(self, seat_ids: list[int | str]) -> dict[str, LockInfo]:
        """Batch fetch active lock info for all seats of an event."""
        result: dict[str, LockInfo] = {}
        if not seat_ids:
            return result

        client = self._get_redis()
        if client is not None:
            try:
                pipe = client.pipeline()
                for sid in seat_ids:
                    key = self.key_for(sid)
                    pipe.get(key)
                    pipe.ttl(key)
                raw = pipe.execute()
                for idx, sid in enumerate(seat_ids):
                    owner = raw[idx * 2]
                    ttl_raw = raw[idx * 2 + 1]
                    if owner is not None and ttl_raw and int(ttl_raw) > 0:
                        result[str(sid)] = LockInfo(
                            owner=owner,
                            ttl_seconds=int(ttl_raw),
                            backend="redis",
                        )
                return result
            except Exception as exc:
                self._handle_redis_failure(exc)

        with self._mem_lock:
            now = time.time()
            for sid in seat_ids:
                key = self.key_for(sid)
                self._prune_memory_key(key, now)
                entry = self._mem_store.get(key)
                if entry is not None:
                    owner, expires_at = entry
                    ttl_val = max(0, int(math.ceil(expires_at - now)))
                    if ttl_val > 0:
                        result[str(sid)] = LockInfo(
                            owner=owner,
                            ttl_seconds=ttl_val,
                            backend="memory",
                        )
        return result

    def release(self, seat_id: int | str, user_id: Optional[str] = None) -> bool:
        """
        Delete the lock key `lock:seat:<seat_id>`.
        If `user_id` is supplied, only deletes the key if held by that user.
        """
        key = self.key_for(seat_id)
        client = self._get_redis()
        if client is not None:
            try:
                if user_id is None:
                    return bool(client.delete(key))
                # Atomic check-and-delete via Lua script
                lua = """
                if redis.call('GET', KEYS[1]) == ARGV[1] then
                    return redis.call('DEL', KEYS[1])
                else
                    return 0
                end
                """
                return bool(client.eval(lua, 1, key, user_id))
            except Exception as exc:
                self._handle_redis_failure(exc)

        with self._mem_lock:
            now = time.time()
            self._prune_memory_key(key, now)
            entry = self._mem_store.get(key)
            if entry is None:
                return False
            if user_id is not None and entry[0] != user_id:
                return False
            del self._mem_store[key]
            return True

    def clear_memory_store(self) -> None:
        """Helper used by tests to reset fallback lock state."""
        with self._mem_lock:
            self._mem_store.clear()

    def backend_name(self) -> str:
        return "redis" if self._get_redis() is not None else "memory"


seat_locks = SeatLockManager()
