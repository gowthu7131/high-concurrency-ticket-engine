from decimal import Decimal

from django.contrib import admin
from django.db.models import Count, DecimalField, IntegerField, OuterRef, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from django.utils.html import format_html

from .models import Booking, Event, Seat

admin.site.site_header = "Aurelia Royal Reserve — Admin"
admin.site.site_title = "Aurelia Royal Reserve Admin"
admin.site.index_title = "Bookings, Guests, Seats & Revenue"


def format_inr(amount: Decimal | None) -> str:
    """Format a Decimal amount using Indian numbering notation with the ₹ symbol."""
    if amount is None:
        return "—"
    value = Decimal(amount).quantize(Decimal("0.01"))
    sign = "-" if value < 0 else ""
    whole, frac = f"{abs(value):.2f}".split(".")
    if len(whole) > 3:
        last_three = whole[-3:]
        rest = whole[:-3]
        groups = []
        while len(rest) > 2:
            groups.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.append(rest)
        whole = ",".join(reversed(groups)) + "," + last_three
    return f"{sign}₹{whole}.{frac}"


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "venue",
        "hall",
        "event_date",
        "total_seats_display",
        "booked_seats_display",
        "available_seats_display",
        "revenue_display",
    )
    list_filter = ("venue", "event_date")
    search_fields = ("title", "slug", "venue", "hall")
    prepopulated_fields = {"slug": ("title",)}
    readonly_fields = ("created_at",)
    date_hierarchy = "event_date"
    ordering = ("event_date", "id")
    list_per_page = 25

    fieldsets = (
        (
            "Event Details",
            {
                "fields": ("title", "slug", "accent_word", "subtitle"),
            },
        ),
        (
            "Venue & Schedule",
            {
                "fields": ("venue", "hall", "event_date", "gates_open", "duration", "dress_code"),
            },
        ),
        (
            "Metadata",
            {
                "fields": ("created_at",),
            },
        ),
    )

    def get_queryset(self, request):
        qs = super().get_queryset(request)
        total_seats_sq = (
            Seat.objects.filter(event=OuterRef("pk"))
            .values("event")
            .annotate(cnt=Count("id"))
            .values("cnt")
        )
        booked_seats_sq = (
            Seat.objects.filter(event=OuterRef("pk"), status=Seat.Status.BOOKED)
            .values("event")
            .annotate(cnt=Count("id"))
            .values("cnt")
        )
        revenue_sq = (
            Booking.objects.filter(event=OuterRef("pk"))
            .values("event")
            .annotate(total=Sum("amount"))
            .values("total")
        )
        return qs.annotate(
            _total_seats=Coalesce(Subquery(total_seats_sq, output_field=IntegerField()), Value(0)),
            _booked_seats=Coalesce(Subquery(booked_seats_sq, output_field=IntegerField()), Value(0)),
            _revenue=Coalesce(
                Subquery(revenue_sq, output_field=DecimalField(max_digits=12, decimal_places=2)),
                Value(Decimal("0.00")),
            ),
        )

    @admin.display(description="Total Seats", ordering="_total_seats")
    def total_seats_display(self, obj: Event) -> int:
        return obj._total_seats

    @admin.display(description="Booked", ordering="_booked_seats")
    def booked_seats_display(self, obj: Event) -> int:
        return obj._booked_seats

    @admin.display(description="Available")
    def available_seats_display(self, obj: Event) -> int:
        return obj._total_seats - obj._booked_seats

    @admin.display(description="Revenue (₹)", ordering="_revenue")
    def revenue_display(self, obj: Event) -> str:
        return format_inr(obj._revenue)


@admin.register(Seat)
class SeatAdmin(admin.ModelAdmin):
    list_display = ("event", "seat_number", "tier", "price_display", "status_badge")
    list_filter = ("event", "status", "tier")
    search_fields = ("seat_number", "row", "event__title", "event__slug")
    list_select_related = ("event",)
    ordering = ("event", "row", "number")
    list_per_page = 50

    @admin.display(description="Price (₹)", ordering="price")
    def price_display(self, obj: Seat) -> str:
        return format_inr(obj.price)

    @admin.display(description="Status", ordering="status")
    def status_badge(self, obj: Seat) -> str:
        if obj.status == Seat.Status.BOOKED:
            bg, fg = "#FCE7F3", "#9D174D"
        else:
            bg, fg = "#DCFCE7", "#166534"
        return format_html(
            '<span style="display:inline-block;padding:2px 8px;border-radius:9999px;'
            'font-size:11px;font-weight:600;letter-spacing:0.03em;'
            'background:{};color:{};">{}</span>',
            bg,
            fg,
            obj.get_status_display(),
        )


@admin.register(Booking)
class BookingAdmin(admin.ModelAdmin):
    list_display = (
        "booking_id",
        "guest_name",
        "seat_number_display",
        "event_title",
        "amount_display",
        "seat_status_badge",
        "confirmed_at",
    )
    list_filter = ("seat__status", "confirmed_at", "event", "seat__tier")
    search_fields = (
        "booking_id",
        "attendee_name",
        "attendee_email",
        "attendee_phone",
        "idempotency_key",
        "seat__seat_number",
        "user_id",
    )
    list_select_related = ("event", "seat")
    date_hierarchy = "confirmed_at"
    ordering = ("-confirmed_at",)
    list_per_page = 25
    readonly_fields = (
        "booking_id",
        "idempotency_key",
        "confirmed_at",
        "base_price",
        "convenience_fee",
        "gst_amount",
        "amount",
    )

    fieldsets = (
        (
            "Booking Reference",
            {
                "fields": ("booking_id", "event", "seat", "confirmed_at"),
            },
        ),
        (
            "Guest Details",
            {
                "fields": ("user_id", "attendee_name", "attendee_email", "attendee_phone"),
            },
        ),
        (
            "Invoice Breakdown (INR)",
            {
                "fields": ("base_price", "convenience_fee", "gst_amount", "amount"),
            },
        ),
        (
            "Idempotency",
            {
                "fields": ("idempotency_key",),
            },
        ),
    )

    @admin.display(description="Guest Name", ordering="attendee_name")
    def guest_name(self, obj: Booking) -> str:
        return obj.attendee_name

    @admin.display(description="Seat", ordering="seat__seat_number")
    def seat_number_display(self, obj: Booking) -> str:
        return obj.seat.seat_number

    @admin.display(description="Event", ordering="event__title")
    def event_title(self, obj: Booking) -> str:
        return obj.event.title

    @admin.display(description="Amount (₹)", ordering="amount")
    def amount_display(self, obj: Booking) -> str:
        return format_inr(obj.amount)

    @admin.display(description="Status", ordering="seat__status")
    def seat_status_badge(self, obj: Booking) -> str:
        if obj.seat.status == Seat.Status.BOOKED:
            bg, fg = "#DCFCE7", "#166534"
            label = "Confirmed"
        else:
            bg, fg = "#FEF3C7", "#92400E"
            label = obj.seat.get_status_display()
        return format_html(
            '<span style="display:inline-block;padding:2px 8px;border-radius:9999px;'
            'font-size:11px;font-weight:600;letter-spacing:0.03em;'
            'background:{};color:{};">{}</span>',
            bg,
            fg,
            label,
        )
