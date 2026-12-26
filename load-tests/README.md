# High-Concurrency Load Tests (Locust)

Stress-test the booking system with **100–500 simultaneous users** racing to lock and confirm the exact same seat (`A1` by default) with unique `Idempotency-Key` UUID headers.

## Setup

```bash
pip install locust
```

Make sure Django is running on `http://127.0.0.1:8000` with a freshly seeded `AVAILABLE` seat `A1`:

```bash
python manage.py seed_events
python manage.py runserver
```

> **Note:** On **200 OK vs 201 Created**: `POST /api/seats/<id>/lock/` returns `200 OK` on winning the lock. `POST /api/bookings/confirm/` returns `201 Created` on initial booking creation (`200 OK` on idempotent replay) and `409 Conflict` for losing contenders. The summary table reports both `201 Created`, `200 OK`, total successes (expected: strictly `1`), and `409 Conflict` count.

## Run Headless Burst Tests

### 1. Lock + Confirm contention (300 concurrent users)

```bash
locust -f load-tests/locustfile.py --headless -u 300 -r 300 -t 15s \
    --host http://127.0.0.1:8000
```

### 2. Confirm-only DB row-lock stress test (500 concurrent users)

Every user skips `/lock/` and hammers `POST /api/bookings/confirm/` simultaneously with a unique `Idempotency-Key`:

```bash
# PowerShell
$env:TEST_MODE="confirm_only"
locust -f load-tests/locustfile.py --headless -u 500 -r 500 -t 15s --host http://127.0.0.1:8000

# macOS / Linux
TEST_MODE=confirm_only locust -f load-tests/locustfile.py --headless -u 500 -r 500 -t 15s --host http://127.0.0.1:8000
```

### 3. Target a specific seat

Set `TARGET_SEAT_LABEL` (e.g. `A3`) or `TARGET_SEAT_ID` (e.g. `1`) before running Locust.

## Web UI Mode

```bash
locust -f load-tests/locustfile.py --host http://127.0.0.1:8000
```

Open `http://localhost:8089`, set **Users** to `100`–`500` and **Ramp up** to match, and click **Start**.

> **Tip for testing repeatedly:** Reset seat `A1` back to `AVAILABLE` (and delete its `Booking`) between runs, or target a different seat with `TARGET_SEAT_LABEL=A3`. For full PostgreSQL/MySQL `SELECT ... FOR UPDATE` row-level locking under multi-worker WSGI/ASGI, run against PostgreSQL or MySQL with Redis active.
