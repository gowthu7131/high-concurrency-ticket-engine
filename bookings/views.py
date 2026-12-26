import json
import re
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from .models import Booking, Event, Seat
from .redis_lock import seat_locks

LOCK_TTL_SECONDS = int(getattr(settings, "SEAT_LOCK_TTL_SECONDS", 300))
CONVENIENCE_FEE = Decimal("50.00")
GST_RATE = Decimal("0.18")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE_DIGITS_RE = re.compile(r"^\d{10}$")


def _compute_invoice(base_price: Decimal) -> tuple[Decimal, Decimal, Decimal]:
    """Return (convenience_fee, gst_amount, total_payable) in INR."""
    fee = CONVENIENCE_FEE
    gst = (fee * GST_RATE).quantize(Decimal("0.01"))
    total = (base_price + fee + gst).quantize(Decimal("0.01"))
    return fee, gst, total


def _parse_json(request) -> dict:
    if not request.body:
        return {}
    try:
        data = json.loads(request.body.decode("utf-8"))
        return data if isinstance(data, dict) else {}
    except (json.JSONDecodeError, UnicodeDecodeError):
        return {}


def _extract_user_id(request, payload: dict) -> str:
    return str(
        payload.get("user_id")
        or payload.get("session_id")
        or request.headers.get("X-User-Id")
        or (f"user:{request.user.id}" if getattr(request, "user", None) and request.user.is_authenticated else "")
        or "anonymous-guest"
    ).strip()


def _serialize_booking(booking: Booking, *, replayed: bool, backend: str) -> dict:
    base_val = booking.base_price if booking.base_price > 0 else booking.seat.price
    return {
        "booking_id": booking.booking_id,
        "event_id": booking.event_id,
        "event_title": booking.event.title,
        "venue": booking.event.venue,
        "event_date": booking.event.event_date.isoformat(),
        "gates_open": booking.event.gates_open,
        "seat_id": booking.seat_id,
        "seat_number": booking.seat.seat_number,
        "tier": booking.seat.tier,
        "tier_label": booking.seat.get_tier_display(),
        "base_price": float(base_val),
        "convenience_fee": float(booking.convenience_fee),
        "gst_amount": float(booking.gst_amount),
        "amount": float(booking.amount),
        "price": float(booking.amount),
        "total_amount": float(booking.amount),
        "user_id": booking.user_id,
        "attendee_name": booking.attendee_name,
        "attendee_email": booking.attendee_email,
        "attendee_phone": booking.attendee_phone,
        "idempotency_key": booking.idempotency_key,
        "confirmed_at": booking.confirmed_at.isoformat(),
        "replayed": replayed,
        "lock_backend": backend,
    }


@require_GET
def list_events(request):
    events = Event.objects.prefetch_related("seats").all()
    payload = []
    for event in events:
        seats = list(event.seats.all())
        locks = seat_locks.get_many([s.id for s in seats if s.status == Seat.Status.AVAILABLE])
        available_count = sum(
            1
            for s in seats
            if s.status == Seat.Status.AVAILABLE and str(s.id) not in locks
        )
        payload.append(
            {
                "id": event.id,
                "slug": event.slug,
                "title": event.title,
                "accent_word": event.accent_word,
                "subtitle": event.subtitle,
                "venue": event.venue,
                "hall": event.hall,
                "event_date": event.event_date.isoformat(),
                "gates_open": event.gates_open,
                "dress_code": event.dress_code,
                "duration": event.duration,
                "total_seats": len(seats),
                "available_seats": available_count,
                "convenience_fee": float(CONVENIENCE_FEE),
                "gst_rate": float(GST_RATE),
                "lock_backend": seat_locks.backend_name(),
            }
        )
    return JsonResponse({"results": payload, "lock_backend": seat_locks.backend_name()})


@require_GET
def list_event_seats(request, event_id: int):
    try:
        event = Event.objects.get(id=event_id)
    except Event.DoesNotExist:
        return JsonResponse({"detail": "Event not found."}, status=404)

    seats = list(event.seats.all())
    available_ids = [s.id for s in seats if s.status == Seat.Status.AVAILABLE]
    active_locks = seat_locks.get_many(available_ids)
    now = timezone.now()

    serialized = []
    for seat in seats:
        lock_info = active_locks.get(str(seat.id))
        if seat.status == Seat.Status.BOOKED:
            effective_status = "BOOKED"
            ttl_seconds = None
            lock_expires_at = None
            locked_by = None
        elif lock_info is not None:
            effective_status = "LOCKED"
            ttl_seconds = lock_info.ttl_seconds
            lock_expires_at = (now + timedelta(seconds=lock_info.ttl_seconds)).isoformat()
            locked_by = lock_info.owner
        else:
            effective_status = "AVAILABLE"
            ttl_seconds = None
            lock_expires_at = None
            locked_by = None

        serialized.append(
            {
                "id": seat.id,
                "event_id": event.id,
                "row": seat.row,
                "number": seat.number,
                "seat_number": seat.seat_number,
                "tier": seat.tier,
                "tier_label": seat.get_tier_display(),
                "price": float(seat.price),
                "status": effective_status,
                "ttl_seconds": ttl_seconds,
                "lock_expires_at": lock_expires_at,
                "locked_by": locked_by,
            }
        )

    return JsonResponse(
        {
            "event_id": event.id,
            "seats": serialized,
            "lock_backend": seat_locks.backend_name(),
        }
    )


@csrf_exempt
@require_http_methods(["POST", "DELETE"])
def lock_seat(request, seat_id: int):
    """
    POST /api/seats/<seat_id>/lock/
    Atomic distributed lock: `SET lock:seat:<seat_id> <user_id> NX EX 300`.
    Returns 409 Conflict with remaining TTL seconds if locked by another user.

    DELETE /api/seats/<seat_id>/lock/
    Releases the lock key if held by the requesting user.
    """
    payload = _parse_json(request)
    user_id = _extract_user_id(request, payload)

    try:
        seat = Seat.objects.get(id=seat_id)
    except Seat.DoesNotExist:
        return JsonResponse({"detail": "Seat not found."}, status=404)

    if request.method == "DELETE":
        released = seat_locks.release(seat.id, user_id=user_id)
        return JsonResponse(
            {
                "seat_id": seat.id,
                "released": released,
                "lock_backend": seat_locks.backend_name(),
            },
            status=200,
        )

    if seat.status == Seat.Status.BOOKED:
        return JsonResponse(
            {
                "detail": f"Seat {seat.seat_number} is already booked.",
                "seat_id": seat.id,
                "status": "BOOKED",
                "remaining_ttl": 0,
            },
            status=409,
        )

    result = seat_locks.acquire(
        seat_id=seat.id,
        user_id=user_id,
        ttl_seconds=LOCK_TTL_SECONDS,
    )

    if not result.acquired:
        return JsonResponse(
            {
                "detail": f"Seat {seat.seat_number} is currently held by another guest.",
                "seat_id": seat.id,
                "status": "LOCKED",
                "remaining_ttl": result.ttl_seconds,
                "ttl_seconds": result.ttl_seconds,
                "lock_backend": result.backend,
            },
            status=409,
        )

    expires_at = (timezone.now() + timedelta(seconds=result.ttl_seconds)).isoformat()
    return JsonResponse(
        {
            "seat_id": seat.id,
            "seat_number": seat.seat_number,
            "status": "LOCKED",
            "locked_by": user_id,
            "remaining_ttl": result.ttl_seconds,
            "ttl_seconds": result.ttl_seconds,
            "lock_expires_at": expires_at,
            "lock_key": seat_locks.key_for(seat.id),
            "already_owned": result.already_owned,
            "lock_backend": result.backend,
        },
        status=200,
    )


@csrf_exempt
@require_POST
def confirm_booking(request):
    """
    POST /api/bookings/confirm/
    - Requires `Idempotency-Key` header (400 Bad Request if missing).
    - Runs inside `transaction.atomic()`.
    - Returns existing Booking (200 OK) if `idempotency_key` already exists.
    - Acquires row lock with `Seat.objects.select_for_update().get(id=seat_id)`.
    - Verifies seat is AVAILABLE and not locked by another user, marks BOOKED,
      creates Booking record, and deletes Redis lock key.
    """
    idempotency_key = (request.headers.get("Idempotency-Key") or "").strip()
    if not idempotency_key:
        return JsonResponse(
            {"detail": "Missing required Idempotency-Key header."},
            status=400,
        )

    payload = _parse_json(request)
    seat_id = payload.get("seat_id")
    user_id = _extract_user_id(request, payload)
    attendee_name = str(payload.get("attendee_name") or "").strip()[:150]
    attendee_email = str(payload.get("attendee_email") or "").strip()[:254]
    raw_phone = str(payload.get("attendee_phone") or "").strip()
    phone_digits = re.sub(r"\D", "", raw_phone)
    if phone_digits.startswith("91") and len(phone_digits) == 12:
        phone_digits = phone_digits[2:]
    backend = seat_locks.backend_name()

    try:
        with transaction.atomic():
            # 1. Idempotency check BEFORE attempting any seat mutation
            existing = (
                Booking.objects.select_related("event", "seat")
                .filter(idempotency_key=idempotency_key)
                .first()
            )
            if existing is not None:
                return JsonResponse(
                    _serialize_booking(existing, replayed=True, backend=backend),
                    status=200,
                )

            if seat_id is None:
                return JsonResponse(
                    {"detail": "seat_id is required."},
                    status=400,
                )

            if len(attendee_name) < 2:
                return JsonResponse(
                    {"detail": "Please provide a valid guest full name."},
                    status=400,
                )
            if not EMAIL_RE.match(attendee_email):
                return JsonResponse(
                    {"detail": "Please provide a valid email address."},
                    status=400,
                )
            if not PHONE_DIGITS_RE.match(phone_digits):
                return JsonResponse(
                    {"detail": "Please provide a valid 10-digit mobile number."},
                    status=400,
                )

            # 2. Row-level database lock to prevent double-booking race conditions
            try:
                seat = (
                    Seat.objects.select_for_update()
                    .select_related("event")
                    .get(id=seat_id)
                )
            except (Seat.DoesNotExist, ValueError, TypeError):
                return JsonResponse({"detail": "Seat not found."}, status=404)

            # 3. Verify seat is still AVAILABLE
            if seat.status != Seat.Status.AVAILABLE:
                return JsonResponse(
                    {
                        "detail": f"Seat {seat.seat_number} is no longer available.",
                        "status": seat.status,
                    },
                    status=409,
                )

            # 4. Ensure another user doesn't currently hold the active Redis TTL lock
            lock_info = seat_locks.get(seat.id)
            if lock_info is not None and lock_info.owner != user_id:
                return JsonResponse(
                    {
                        "detail": f"Seat {seat.seat_number} is currently locked by another guest.",
                        "remaining_ttl": lock_info.ttl_seconds,
                        "ttl_seconds": lock_info.ttl_seconds,
                    },
                    status=409,
                )

            # 5. Compute authoritative invoice server-side & persist Booking
            convenience_fee, gst_amount, total_amount = _compute_invoice(seat.price)

            seat.status = Seat.Status.BOOKED
            seat.save(update_fields=["status"])

            booking = Booking.objects.create(
                event=seat.event,
                seat=seat,
                user_id=user_id,
                attendee_name=attendee_name,
                attendee_email=attendee_email,
                attendee_phone=phone_digits,
                base_price=seat.price,
                convenience_fee=convenience_fee,
                gst_amount=gst_amount,
                amount=total_amount,
                idempotency_key=idempotency_key,
            )

    except IntegrityError:
        # Handle ultra-tight concurrent duplicate request race on unique idempotency_key
        existing = (
            Booking.objects.select_related("event", "seat")
            .filter(idempotency_key=idempotency_key)
            .first()
        )
        if existing is not None:
            return JsonResponse(
                _serialize_booking(existing, replayed=True, backend=backend),
                status=200,
            )
        return JsonResponse(
            {"detail": "This seat was just booked by another request."},
            status=409,
        )

    # 6. Delete the Redis lock key after successful transaction commit
    seat_locks.release(seat.id)

    return JsonResponse(
        _serialize_booking(booking, replayed=False, backend=backend),
        status=201,
    )
