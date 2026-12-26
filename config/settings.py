import importlib.util
import os
from pathlib import Path

try:
    import dj_database_url
except ImportError:  # pragma: no cover - optional when running locally without prod deps
    dj_database_url = None

BASE_DIR = Path(__file__).resolve().parent.parent


def _split_env_list(name: str, default: list[str]) -> list[str]:
    raw = os.environ.get(name, "")
    if not raw.strip():
        return list(default)
    return [item.strip() for item in raw.split(",") if item.strip()]


IS_RENDER = "RENDER" in os.environ
HAS_CORSHEADERS = importlib.util.find_spec("corsheaders") is not None

SECRET_KEY = (
    os.environ.get("SECRET_KEY")
    or os.environ.get("DJANGO_SECRET_KEY")
    or "dev-insecure-royal-reserve-key-change-in-production"
)

DEBUG = os.environ.get(
    "DEBUG",
    os.environ.get("DJANGO_DEBUG", "false" if IS_RENDER else "true"),
).lower() in {"1", "true", "yes"}

ALLOWED_HOSTS = _split_env_list(
    "ALLOWED_HOSTS",
    [".onrender.com", "localhost", "127.0.0.1"],
)
RENDER_EXTERNAL_HOSTNAME = os.environ.get("RENDER_EXTERNAL_HOSTNAME")
if RENDER_EXTERNAL_HOSTNAME and RENDER_EXTERNAL_HOSTNAME not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.append(RENDER_EXTERNAL_HOSTNAME)

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    *(["corsheaders"] if HAS_CORSHEADERS else []),
    "bookings",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware" if HAS_CORSHEADERS else "config.cors.SimpleCorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# Database: automatically connects to Render PostgreSQL via DATABASE_URL
# and falls back to local SQLite during development.
SQLITE_DEFAULT_URL = f"sqlite:///{(BASE_DIR / 'db.sqlite3').as_posix()}"
if dj_database_url is not None:
    DATABASES = {
        "default": dj_database_url.config(
            default=SQLITE_DEFAULT_URL,
            conn_max_age=600,
        )
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

# Redis connection URL for atomic seat locking (supports Upstash rediss:// TLS URLs;
# falls back gracefully in-process if unreachable)
REDIS_URL = os.environ.get("REDIS_URL", "redis://127.0.0.1:6379/0")
REDIS_SSL_CERT_REQS = os.environ.get("REDIS_SSL_CERT_REQS", "required")
REDIS_SOCKET_TIMEOUT = float(
    os.environ.get("REDIS_SOCKET_TIMEOUT", "2.0" if REDIS_URL.startswith("rediss://") else "0.5")
)
SEAT_LOCK_TTL_SECONDS = int(os.environ.get("SEAT_LOCK_TTL_SECONDS", "300"))

CORS_ALLOWED_ORIGINS = _split_env_list(
    "CORS_ALLOWED_ORIGINS",
    [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
)
CORS_ALLOWED_ORIGIN_REGEXES = _split_env_list(
    "CORS_ALLOWED_ORIGIN_REGEXES",
    [r"^https://([a-zA-Z0-9-]+\.)*pages\.dev$"],
)
CORS_EXPOSE_HEADERS = ["Idempotency-Key"]
if HAS_CORSHEADERS:
    from corsheaders.defaults import default_headers

    CORS_ALLOW_HEADERS = (
        *default_headers,
        "idempotency-key",
        "x-user-id",
    )

CSRF_TRUSTED_ORIGINS = _split_env_list(
    "CSRF_TRUSTED_ORIGINS",
    [
        "https://*.onrender.com",
        "https://*.pages.dev",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
)
if RENDER_EXTERNAL_HOSTNAME:
    render_origin = f"https://{RENDER_EXTERNAL_HOSTNAME}"
    if render_origin not in CSRF_TRUSTED_ORIGINS:
        CSRF_TRUSTED_ORIGINS.append(render_origin)

LANGUAGE_CODE = "en-us"
TIME_ZONE = "Asia/Kolkata"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": (
            "whitenoise.storage.CompressedStaticFilesStorage"
            if DEBUG
            else "whitenoise.storage.CompressedManifestStaticFilesStorage"
        ),
    },
}

if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_SSL_REDIRECT = os.environ.get("SECURE_SSL_REDIRECT", "false").lower() in {
        "1",
        "true",
        "yes",
    }

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
