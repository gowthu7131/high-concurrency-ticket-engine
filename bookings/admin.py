from django.contrib import admin

from .models import Booking, Event, Seat


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ("title", "venue", "event_date")
    prepopulated_fields = {"slug": ("title",)}


@admin.register(Seat)
class SeatAdmin(admin.ModelAdmin):
    list_display = ("seat_number", "event", "tier", "price", "status")
    list_filter = ("event", "tier", "status")


@admin.register(Booking)
class BookingAdmin(admin.ModelAdmin):
    list_display = ("booking_id", "event", "seat", "attendee_name", "amount", "confirmed_at")
    search_fields = ("booking_id", "idempotency_key", "attendee_email")
