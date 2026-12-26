"""Lightweight CORS middleware so the Vite dev server can call /api directly without extra packages."""
from django.conf import settings
from django.http import HttpResponse


class SimpleCorsMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        origin = request.headers.get("Origin")
        allowed = getattr(settings, "CORS_ALLOWED_ORIGINS", [])

        if request.method == "OPTIONS" and origin in allowed:
            response = HttpResponse(status=204)
        else:
            response = self.get_response(request)

        if origin in allowed:
            response["Access-Control-Allow-Origin"] = origin
            response["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
            response["Access-Control-Allow-Headers"] = (
                "Content-Type, Authorization, Idempotency-Key, X-User-Id"
            )
            response["Access-Control-Expose-Headers"] = "Idempotency-Key"
            response["Vary"] = "Origin"

        return response
