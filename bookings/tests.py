import json
import uuid
from datetime import datetime, timezone as dt_timezone
from decimal import Decimal

from django.test import Client, TestCase

from bookings.models import Booking, Event, Seat
from bookings.redis_lock import seat_locks


class ConcurrencyBookingTests(TestCase):
    def setUp(self):
        seat_locks.clear_memory_store()
        self.client = Client()
        self.event = Event.objects.create(
            slug="test-gala",
            title="Test Live Concert",
            venue="Grand Arena",
            gates_open="5:00 PM IST",
            event_date=datetime(2027, 1, 2, 13, 0, tzinfo=dt_timezone.utc),
        )
        self.seat = Seat.objects.create(
            event=self.event,
            row="A",
            number=1,
            seat_number="A1",
            tier=Seat.Tier.VIP,
            price=Decimal("2500.00"),
            status=Seat.Status.AVAILABLE,
        )

    def tearDown(self):
        seat_locks.clear_memory_store()

    def test_lock_seat_atomic_and_conflict_with_ttl(self):
        # User A acquires lock
        res1 = self.client.post(
            f"/api/seats/{self.seat.id}/lock/",
            data=json.dumps({"user_id": "user-a"}),
            content_type="application/json",
        )
        self.assertEqual(res1.status_code, 200)
        body1 = res1.json()
        self.assertEqual(body1["status"], "LOCKED")
        self.assertGreater(body1["remaining_ttl"], 290)
        self.assertLessEqual(body1["remaining_ttl"], 300)
        self.assertEqual(body1["lock_key"], f"lock:seat:{self.seat.id}")

        # User B tries to lock same seat -> 409 Conflict with remaining TTL
        res2 = self.client.post(
            f"/api/seats/{self.seat.id}/lock/",
            data=json.dumps({"user_id": "user-b"}),
            content_type="application/json",
        )
        self.assertEqual(res2.status_code, 409)
        body2 = res2.json()
        self.assertGreater(body2["remaining_ttl"], 0)

        # User A re-locking keeps ownership without conflict
        res3 = self.client.post(
            f"/api/seats/{self.seat.id}/lock/",
            data=json.dumps({"user_id": "user-a"}),
            content_type="application/json",
        )
        self.assertEqual(res3.status_code, 200)
        self.assertTrue(res3.json()["already_owned"])

        # Seats listing reflects active lock
        list_res = self.client.get(f"/api/events/{self.event.id}/seats/")
        self.assertEqual(list_res.status_code, 200)
        seat_data = list_res.json()["seats"][0]
        self.assertEqual(seat_data["status"], "LOCKED")
        self.assertEqual(seat_data["locked_by"], "user-a")
        self.assertGreater(seat_data["ttl_seconds"], 0)

    def test_release_lock_only_by_owner(self):
        self.client.post(
            f"/api/seats/{self.seat.id}/lock/",
            data=json.dumps({"user_id": "user-a"}),
            content_type="application/json",
        )
        # Wrong user cannot delete lock
        wrong = self.client.delete(
            f"/api/seats/{self.seat.id}/lock/",
            data=json.dumps({"user_id": "user-b"}),
            content_type="application/json",
        )
        self.assertEqual(wrong.status_code, 200)
        self.assertFalse(wrong.json()["released"])

        # Owner can delete lock
        owner = self.client.delete(
            f"/api/seats/{self.seat.id}/lock/",
            data=json.dumps({"user_id": "user-a"}),
            content_type="application/json",
        )
        self.assertEqual(owner.status_code, 200)
        self.assertTrue(owner.json()["released"])

    def test_confirm_missing_idempotency_key_returns_400(self):
        res = self.client.post(
            "/api/bookings/confirm/",
            data=json.dumps({"seat_id": self.seat.id, "user_id": "user-a"}),
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 400)

    def test_confirm_booking_idempotent_and_clears_lock(self):
        idem_key = str(uuid.uuid4())
        # Lock seat as user-a
        lock_res = self.client.post(
            f"/api/seats/{self.seat.id}/lock/",
            data=json.dumps({"user_id": "user-a"}),
            content_type="application/json",
        )
        self.assertEqual(lock_res.status_code, 200)

        # User-b cannot confirm while user-a holds lock
        blocked = self.client.post(
            "/api/bookings/confirm/",
            data=json.dumps(
                {
                    "seat_id": self.seat.id,
                    "user_id": "user-b",
                    "attendee_name": "Guest B",
                    "attendee_email": "guestb@example.com",
                    "attendee_phone": "9876543211",
                }
            ),
            content_type="application/json",
            HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()),
        )
        self.assertEqual(blocked.status_code, 409)

        # First confirm succeeds (201) with INR invoice breakdown
        res1 = self.client.post(
            "/api/bookings/confirm/",
            data=json.dumps(
                {
                    "seat_id": self.seat.id,
                    "user_id": "user-a",
                    "attendee_name": "Karthik Subramanian",
                    "attendee_email": "karthik@example.com",
                    "attendee_phone": "9876543210",
                }
            ),
            content_type="application/json",
            HTTP_IDEMPOTENCY_KEY=idem_key,
        )
        self.assertEqual(res1.status_code, 201)
        data1 = res1.json()
        self.assertFalse(data1["replayed"])
        self.assertTrue(data1["booking_id"].startswith("BK-2026-"))
        self.assertEqual(data1["idempotency_key"], idem_key)
        self.assertEqual(data1["base_price"], 2500.0)
        self.assertEqual(data1["convenience_fee"], 50.0)
        self.assertEqual(data1["gst_amount"], 9.0)
        self.assertEqual(data1["amount"], 2559.0)
        self.assertEqual(data1["attendee_phone"], "9876543210")
        self.assertEqual(data1["gates_open"], "5:00 PM IST")

        # Seat marked BOOKED and lock key deleted
        self.seat.refresh_from_db()
        self.assertEqual(self.seat.status, Seat.Status.BOOKED)
        self.assertIsNone(seat_locks.get(self.seat.id))

        # Duplicate confirm with SAME Idempotency-Key returns 200 OK & identical booking
        res2 = self.client.post(
            "/api/bookings/confirm/",
            data=json.dumps(
                {
                    "seat_id": self.seat.id,
                    "user_id": "user-a",
                    "attendee_name": "Karthik Subramanian",
                    "attendee_email": "karthik@example.com",
                    "attendee_phone": "9876543210",
                }
            ),
            content_type="application/json",
            HTTP_IDEMPOTENCY_KEY=idem_key,
        )
        self.assertEqual(res2.status_code, 200)
        data2 = res2.json()
        self.assertTrue(data2["replayed"])
        self.assertEqual(data2["booking_id"], data1["booking_id"])
        self.assertEqual(Booking.objects.count(), 1)

        # New Idempotency-Key against already-booked seat returns 409
        res3 = self.client.post(
            "/api/bookings/confirm/",
            data=json.dumps(
                {
                    "seat_id": self.seat.id,
                    "user_id": "user-c",
                    "attendee_name": "Other Guest",
                    "attendee_email": "other@example.com",
                    "attendee_phone": "9123456789",
                }
            ),
            content_type="application/json",
            HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()),
        )
        self.assertEqual(res3.status_code, 409)

    def test_confirm_invalid_phone_returns_400(self):
        res = self.client.post(
            "/api/bookings/confirm/",
            data=json.dumps(
                {
                    "seat_id": self.seat.id,
                    "user_id": "user-a",
                    "attendee_name": "Karthik",
                    "attendee_email": "karthik@example.com",
                    "attendee_phone": "12345",
                }
            ),
            content_type="application/json",
            HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()),
        )
        self.assertEqual(res.status_code, 400)
