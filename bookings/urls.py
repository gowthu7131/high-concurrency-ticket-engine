from django.urls import path

from . import views

urlpatterns = [
    path("events/", views.list_events, name="list-events"),
    path("events/<int:event_id>/seats/", views.list_event_seats, name="list-event-seats"),
    path("seats/<int:seat_id>/lock/", views.lock_seat, name="lock-seat"),
    path("bookings/confirm/", views.confirm_booking, name="confirm-booking"),
]
