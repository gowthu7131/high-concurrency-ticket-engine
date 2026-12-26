from datetime import datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from bookings.models import Booking, Event, Seat

IST = ZoneInfo("Asia/Kolkata")

ROW_BLUEPRINTS = [
    ("A", 6, Seat.Tier.VIP, Decimal("2500.00")),
    ("B", 8, Seat.Tier.PREMIUM, Decimal("1200.00")),
    ("C", 10, Seat.Tier.PREMIUM, Decimal("1200.00")),
    ("D", 10, Seat.Tier.CLASSIC, Decimal("600.00")),
    ("E", 10, Seat.Tier.CLASSIC, Decimal("600.00")),
]


def _build_events_data():
    today = timezone.localdate(timezone=IST)
    # Upcoming Saturday (if today is Saturday, schedule next Saturday)
    days_to_saturday = (5 - today.weekday()) % 7 or 7
    upcoming_saturday = today + timedelta(days=days_to_saturday)
    next_sunday = upcoming_saturday + timedelta(days=1)

    return [
        {
            "slug": "ar-rahman-live-in-concert",
            "title": "A.R. Rahman Live in Concert",
            "accent_word": "A.R. Rahman",
            "subtitle": (
                "An unforgettable evening of timeless symphonic melodies and iconic anthems "
                "performed live with a full orchestral ensemble."
            ),
            "venue": "Codissia Trade Fair Complex, Coimbatore",
            "hall": "Main Arena · Royal Enclosure",
            "event_date": datetime.combine(upcoming_saturday, time(18, 30), tzinfo=IST),
            "gates_open": "5:00 PM IST",
            "dress_code": "Smart Casual / Festive",
            "duration": "3h 00m · Live Orchestra",
            "booked": {"A2", "B4", "B5", "C2", "C8", "D1", "D6", "D7", "E3", "E10"},
        },
        {
            "slug": "ilayaraja-golden-symphony",
            "title": "Ilayaraja Golden Symphony",
            "accent_word": "Golden Symphony",
            "subtitle": (
                "A grand celebration of Maestro Ilayaraja's celebrated compositions "
                "arranged for a sweeping live orchestral showcase."
            ),
            "venue": "Nehru Indoor Stadium, Chennai",
            "hall": "Grand Indoor Arena",
            "event_date": datetime.combine(next_sunday, time(19, 0), tzinfo=IST),
            "gates_open": "5:30 PM IST",
            "dress_code": "Evening Formal / Ethnic",
            "duration": "2h 45m · One Intermission",
            "booked": {"A5", "B1", "C5", "C6", "D4", "D9", "E2", "E8"},
        },
    ]


class Command(BaseCommand):
    help = "Seed live Indian concert events and auditorium seats (Rows A-E) with INR pricing."

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset",
            action="store_true",
            help="Delete existing bookings, seats, and events before seeding.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        if options["reset"]:
            Booking.objects.all().delete()
            Seat.objects.all().delete()
            Event.objects.all().delete()
            self.stdout.write(self.style.WARNING("Cleared existing bookings, seats, and events."))

        events_data = _build_events_data()
        created_events = 0
        updated_events = 0
        created_seats = 0
        updated_seats = 0

        for data in events_data:
            booked_labels = data["booked"]
            event, ev_created = Event.objects.update_or_create(
                slug=data["slug"],
                defaults={
                    "title": data["title"],
                    "accent_word": data["accent_word"],
                    "subtitle": data["subtitle"],
                    "venue": data["venue"],
                    "hall": data["hall"],
                    "event_date": data["event_date"],
                    "gates_open": data["gates_open"],
                    "dress_code": data["dress_code"],
                    "duration": data["duration"],
                },
            )
            if ev_created:
                created_events += 1
            else:
                updated_events += 1

            for row, count, tier, price in ROW_BLUEPRINTS:
                for num in range(1, count + 1):
                    label = f"{row}{num}"
                    default_status = (
                        Seat.Status.BOOKED if label in booked_labels else Seat.Status.AVAILABLE
                    )

                    seat, s_created = Seat.objects.get_or_create(
                        event=event,
                        seat_number=label,
                        defaults={
                            "row": row,
                            "number": num,
                            "tier": tier,
                            "price": price,
                            "status": default_status,
                        },
                    )
                    if s_created:
                        created_seats += 1
                    elif seat.row != row or seat.number != num or seat.tier != tier or seat.price != price:
                        seat.row = row
                        seat.number = num
                        seat.tier = tier
                        seat.price = price
                        seat.save(update_fields=["row", "number", "tier", "price"])
                        updated_seats += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Seed complete: {created_events} event(s) created, {updated_events} updated; "
                f"{created_seats} seat(s) created, {updated_seats} updated."
            )
        )
