"""
High-Concurrency Ticket Booking System — Locust Stress Test
===========================================================

Simulates 100–500 concurrent users rushing the exact SAME seat (default: A1)
simultaneously using unique `user_id`s and unique UUID `Idempotency-Key` headers.

Usage (headless 500-user burst):
    locust -f load-tests/locustfile.py --headless -u 500 -r 500 -t 15s \
        --host http://127.0.0.1:8000

Environment variables (all optional):
    TARGET_SEAT_ID     Explicit database seat ID (skips lookup if set)
    TARGET_EVENT_ID    Event ID to inspect when resolving seat label
    TARGET_SEAT_LABEL  Seat label to target (default: "A1")
    TEST_MODE          "lock_and_confirm" (default) | "confirm_only"
    BURST_WAIT_SEC     Max seconds to wait for barrier alignment (default: 4.0)
"""
from __future__ import annotations

import logging
import os
import threading
import time
import uuid
from collections import Counter

import gevent
from gevent.event import Event as GeventEvent
from locust import HttpUser, between, events, task

logger = logging.getLogger("ticket_load_test")

TARGET_SEAT_ID = os.environ.get("TARGET_SEAT_ID", "").strip()
TARGET_EVENT_ID = os.environ.get("TARGET_EVENT_ID", "").strip()
TARGET_SEAT_LABEL = os.environ.get("TARGET_SEAT_LABEL", "A1").strip().upper()
TEST_MODE = os.environ.get("TEST_MODE", "lock_and_confirm").strip().lower()
BURST_WAIT_SEC = float(os.environ.get("BURST_WAIT_SEC", "4.0"))

# Shared run-level state protected by a lock for accurate reporting
_stats_lock = threading.Lock()
_lock_statuses: Counter[int] = Counter()
_confirm_statuses: Counter[int] = Counter()
_winning_bookings: list[dict] = []
_resolved_target: dict[str, object] = {
    "event_id": None,
    "seat_id": None,
    "seat_label": TARGET_SEAT_LABEL,
}

# Synchronization barrier so virtual users hit the same seat in one thundering herd
_barrier_event = GeventEvent()
_arrived_users = 0
_expected_users = 0
_barrier_timer_started = False

# Single-flight event so only ONE user resolves the target seat ID during setup
_resolve_started = False
_resolve_done = GeventEvent()


def _reset_state(expected_users: int) -> None:
    global _arrived_users, _expected_users, _barrier_timer_started, _resolve_started
    with _stats_lock:
        _lock_statuses.clear()
        _confirm_statuses.clear()
        _winning_bookings.clear()
        _resolved_target["event_id"] = None
        _resolved_target["seat_id"] = int(TARGET_SEAT_ID) if TARGET_SEAT_ID.isdigit() else (TARGET_SEAT_ID or None)
        _resolved_target["seat_label"] = TARGET_SEAT_LABEL
        _arrived_users = 0
        _expected_users = max(1, expected_users)
        _barrier_timer_started = False
        _resolve_started = _resolved_target["seat_id"] is not None
    _barrier_event.clear()
    if _resolve_started:
        _resolve_done.set()
    else:
        _resolve_done.clear()


def _release_barrier_after_timeout() -> None:
    gevent.sleep(BURST_WAIT_SEC)
    if not _barrier_event.is_set():
        logger.info("Burst barrier timeout (%.1fs) reached — releasing %d arrived users.", BURST_WAIT_SEC, _arrived_users)
        _barrier_event.set()


def _wait_at_barrier() -> None:
    global _arrived_users, _barrier_timer_started
    with _stats_lock:
        _arrived_users += 1
        arrived = _arrived_users
        should_start_timer = not _barrier_timer_started
        if should_start_timer:
            _barrier_timer_started = True

    if should_start_timer:
        gevent.spawn(_release_barrier_after_timeout)

    if arrived >= _expected_users:
        _barrier_event.set()
    else:
        _barrier_event.wait(timeout=BURST_WAIT_SEC + 1.0)


def _record_lock(status_code: int) -> None:
    with _stats_lock:
        _lock_statuses[status_code] += 1


def _record_confirm(status_code: int, payload: dict | None = None) -> None:
    with _stats_lock:
        _confirm_statuses[status_code] += 1
        if status_code in (200, 201) and payload:
            _winning_bookings.append(payload)


@events.test_start.add_listener
def on_test_start(environment, **kwargs):
    target_users = 0
    if environment.parsed_options and getattr(environment.parsed_options, "num_users", None):
        target_users = int(environment.parsed_options.num_users)
    _reset_state(target_users or 100)
    logger.info(
        "Starting stress test | mode=%s | target_seat=%s | expected_users=%d",
        TEST_MODE,
        TARGET_SEAT_ID or TARGET_SEAT_LABEL,
        _expected_users,
    )


class SeatRushUser(HttpUser):
    """Each virtual user executes exactly ONE rush attempt against the target seat."""

    wait_time = between(0.05, 0.1)

    def on_start(self) -> None:
        self.user_id = f"locust-user-{uuid.uuid4()}"
        self.idempotency_key = str(uuid.uuid4())
        self.completed = False
        self.seat_id = self._resolve_target_seat_id()

    def _resolve_target_seat_id(self):
        global _resolve_started
        with _stats_lock:
            cached = _resolved_target["seat_id"]
            if cached is not None:
                return cached
            is_resolver = not _resolve_started
            if is_resolver:
                _resolve_started = True

        if not is_resolver:
            _resolve_done.wait(timeout=10.0)
            with _stats_lock:
                return _resolved_target["seat_id"]

        try:
            event_id = TARGET_EVENT_ID
            if not event_id:
                with self.client.get("/api/events/", name="GET /api/events/ [setup]", catch_response=True) as res:
                    if res.status_code != 200:
                        res.failure(f"Failed to list events: HTTP {res.status_code}")
                        return None
                    data = res.json()
                    results = data.get("results", data) if isinstance(data, dict) else data
                    if not results:
                        res.failure("No events found — run `python manage.py seed_events` first.")
                        return None
                    event_id = str(results[0]["id"])
                    res.success()

            with self.client.get(
                f"/api/events/{event_id}/seats/",
                name="GET /api/events/:id/seats/ [setup]",
                catch_response=True,
            ) as res:
                if res.status_code != 200:
                    res.failure(f"Failed to list seats: HTTP {res.status_code}")
                    return None
                data = res.json()
                seats = data.get("seats", data) if isinstance(data, dict) else data
                match = next(
                    (s for s in seats if str(s.get("seat_number", "")).upper() == TARGET_SEAT_LABEL),
                    None,
                )
                if not match:
                    match = next((s for s in seats if s.get("status") == "AVAILABLE"), seats[0] if seats else None)
                if not match:
                    res.failure(f"Seat {TARGET_SEAT_LABEL} not found in event {event_id}")
                    return None

                res.success()
                with _stats_lock:
                    _resolved_target["event_id"] = event_id
                    _resolved_target["seat_id"] = match["id"]
                    _resolved_target["seat_label"] = match.get("seat_number", TARGET_SEAT_LABEL)
                return match["id"]
        finally:
            _resolve_done.set()

    @task
    def rush_same_seat(self) -> None:
        if self.completed or self.seat_id is None:
            gevent.sleep(1.0)
            return

        self.completed = True
        _wait_at_barrier()

        if TEST_MODE == "confirm_only":
            self._attempt_confirm()
            return

        # Default mode: lock first, then confirm only if this user won the lock
        lock_acquired = self._attempt_lock()
        if lock_acquired:
            self._attempt_confirm()

    def _attempt_lock(self) -> bool:
        with self.client.post(
            f"/api/seats/{self.seat_id}/lock/",
            json={"user_id": self.user_id},
            headers={"X-User-Id": self.user_id},
            name="POST /api/seats/:id/lock/",
            catch_response=True,
        ) as res:
            _record_lock(res.status_code)
            if res.status_code == 200:
                res.success()
                return True
            if res.status_code == 409:
                # Expected rejection under high concurrency — NOT a failure
                res.success()
                return False
            res.failure(f"Unexpected lock status: HTTP {res.status_code} ({res.text[:120]})")
            return False

    def _attempt_confirm(self) -> None:
        with self.client.post(
            "/api/bookings/confirm/",
            json={
                "seat_id": self.seat_id,
                "user_id": self.user_id,
                "attendee_name": f"Load Tester {self.user_id[-6:]}",
                "attendee_email": f"{self.user_id[-8:]}@loadtest.local",
            },
            headers={
                "Idempotency-Key": self.idempotency_key,
                "X-User-Id": self.user_id,
            },
            name="POST /api/bookings/confirm/",
            catch_response=True,
        ) as res:
            payload = None
            if res.status_code in (200, 201):
                try:
                    payload = res.json()
                except ValueError:
                    payload = {"booking_id": "unknown"}
                _record_confirm(res.status_code, payload)
                res.success()
            elif res.status_code == 409:
                _record_confirm(res.status_code)
                # Expected rejection under high concurrency — zero double-bookings!
                res.success()
            else:
                _record_confirm(res.status_code)
                res.failure(f"Unexpected confirm status: HTTP {res.status_code} ({res.text[:120]})")


@events.test_stop.add_listener
def on_test_stop(environment, **kwargs):
    with _stats_lock:
        seat_id = _resolved_target["seat_id"]
        seat_label = _resolved_target["seat_label"]
        lock_counts = dict(_lock_statuses)
        confirm_counts = dict(_confirm_statuses)
        winners = list(_winning_bookings)

    lock_200 = lock_counts.get(200, 0)
    lock_409 = lock_counts.get(409, 0)
    lock_other = sum(v for k, v in lock_counts.items() if k not in (200, 409))

    confirm_200 = confirm_counts.get(200, 0)
    confirm_201 = confirm_counts.get(201, 0)
    confirm_success = confirm_200 + confirm_201
    confirm_409 = confirm_counts.get(409, 0)
    confirm_other = sum(v for k, v in confirm_counts.items() if k not in (200, 201, 409))

    unique_booking_ids = {w.get("booking_id") for w in winners if w.get("booking_id")}
    zero_double_bookings = confirm_success <= 1 and len(unique_booking_ids) <= 1

    print("\n" + "=" * 68)
    print("  CONCURRENCY STRESS TEST SUMMARY  (README PROOF)")
    print("=" * 68)
    print(f"  Target Seat          : {seat_label} (seat_id={seat_id})")
    print(f"  Mode                 : {TEST_MODE}")
    if TEST_MODE != "confirm_only":
        print("-" * 68)
        print("  LOCK ENDPOINT  —  POST /api/seats/<seat_id>/lock/")
        print(f"    200 OK (won lock)  : {lock_200}")
        print(f"    409 Conflict       : {lock_409}")
        print(f"    Other status codes : {lock_other}")
    print("-" * 68)
    print("  CONFIRM ENDPOINT  —  POST /api/bookings/confirm/")
    print(f"    201 Created        : {confirm_201}  (new booking)")
    print(f"    200 OK (replayed)  : {confirm_200}")
    print(f"    Total Success      : {confirm_success}  (expected: strictly 1)")
    print(f"    409 Conflict       : {confirm_409}")
    print(f"    Other status codes : {confirm_other}")
    if unique_booking_ids:
        print(f"    Winning Booking ID : {', '.join(sorted(unique_booking_ids))}")
    print("-" * 68)
    if confirm_success == 1 and zero_double_bookings:
        print("  RESULT: PASS — Strictly 1 booking confirmed; ZERO double-bookings.")
    elif confirm_success == 0:
        print("  RESULT: WARN — 0 bookings succeeded (seat may already be BOOKED).")
    else:
        print(f"  RESULT: FAIL — {confirm_success} bookings succeeded! Double-booking detected.")
    print("=" * 68 + "\n")
    time.sleep(0.05)
