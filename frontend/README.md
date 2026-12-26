# Aurelia — Royal Reserve Frontend

Luxury React + TypeScript + Tailwind CSS frontend for the High-Concurrency Ticket Booking System.

## Quick Start

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. By default, Vite proxies `/api/*` requests to your Django backend at `http://127.0.0.1:8000`. If the backend is not running, the app seamlessly falls back to simulated real-time mock data with working 5-minute TTL seat locks and idempotent booking confirmation.

## Environment Variables

Optional `.env` inside `frontend/`:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

## API Endpoints Integrated

- `GET /api/events/`
- `GET /api/events/<id>/seats/`
- `POST /api/seats/<id>/lock/`
- `POST /api/bookings/confirm/` (sends `Idempotency-Key` header)
