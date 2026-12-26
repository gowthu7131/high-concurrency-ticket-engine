import secrets
import string
from decimal import Decimal
from django.db import models


def generate_booking_id() -> str:
    alphabet = string.ascii_uppercase.replace("I", "").replace("O", "") + "23456789"
    suffix = "".join(secrets.choice(alphabet) for _ in range(4))
    return f"BK-2026-{suffix}"


class Event(models.Model):
    slug = models.SlugField(max_length=120, unique=True)
    title = models.CharField(max_length=200)
    accent_word = models.CharField(max_length=80, blank=True, default="")
    subtitle = models.TextField(blank=True, default="")
    venue = models.CharField(max_length=200)
    hall = models.CharField(max_length=150, blank=True, default="Main Auditorium")
    event_date = models.DateTimeField()
    gates_open = models.CharField(max_length=80, blank=True, default="")
    dress_code = models.CharField(max_length=100, blank=True, default="Smart Casual / Festive")
    duration = models.CharField(max_length=100, blank=True, default="2h 45m")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["event_date", "id"]

    def __str__(self) -> str:
        return self.title


class Seat(models.Model):
    class Tier(models.TextChoices):
        VIP = "VIP", "VIP Royal Boxes"
        PREMIUM = "PREMIUM", "Premium Lounge"
        CLASSIC = "CLASSIC", "Classic Gallery"

    class Status(models.TextChoices):
        AVAILABLE = "AVAILABLE", "Available"
        BOOKED = "BOOKED", "Booked"

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="seats")
    row = models.CharField(max_length=4)
    number = models.PositiveSmallIntegerField()
    seat_number = models.CharField(max_length=12)
    tier = models.CharField(max_length=16, choices=Tier.choices, default=Tier.CLASSIC)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.AVAILABLE,
        db_index=True,
    )

    class Meta:
        unique_together = [("event", "seat_number")]
        ordering = ["row", "number"]

    def __str__(self) -> str:
        return f"{self.event.slug}:{self.seat_number} ({self.status})"


class Booking(models.Model):
    booking_id = models.CharField(
        max_length=32,
        unique=True,
        default=generate_booking_id,
        editable=False,
    )
    event = models.ForeignKey(Event, on_delete=models.PROTECT, related_name="bookings")
    seat = models.OneToOneField(Seat, on_delete=models.PROTECT, related_name="booking")
    user_id = models.CharField(max_length=128)
    attendee_name = models.CharField(max_length=150)
    attendee_email = models.EmailField()
    attendee_phone = models.CharField(max_length=20, blank=True, default="")
    base_price = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    convenience_fee = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("50.00"))
    gst_amount = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("9.00"))
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    idempotency_key = models.CharField(max_length=128, unique=True, db_index=True)
    confirmed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-confirmed_at"]

    def __str__(self) -> str:
        return f"{self.booking_id} — {self.seat.seat_number}"
