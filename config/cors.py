"""Lightweight CORS middleware fallback when django-cors-headers is not installed locally."""
import re

from django.conf import settings
from django.http import HttpResponse


def _is_origin_allowed(origin: str | None) -> bool:
    if not origin:
        return False
    allowed = getattr(settings, "CORS_ALLOWED_ORIGINS", [])
    if origin in allowed:
        return True
    regexes = getattr(settings, "CORS_ALLOWED_ORIGIN_REGEXES", [])
    return any(re.match(pattern, origin) for pattern in regexes)


class SimpleCorsMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        origin = request.headers.get("Origin")
        origin_allowed = _is_origin_allowed(origin)

        if request.method == "OPTIONS" and origin_allowed:
            response = HttpResponse(status=204)
        else:
            response = self.get_response(request)

        if origin_allowed and origin:
            response["Access-Control-Allow-Origin"] = origin
            response["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
            response["Access-Control-Allow-Headers"] = (
                "Content-Type, Authorization, Idempotency-Key, X-User-Id"
            )
            response["Access-Control-Expose-Headers"] = "Idempotency-Key"
            response["Vary"] = "Origin"

        return response
