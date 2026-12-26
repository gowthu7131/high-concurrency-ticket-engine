import type {
  BookingConfirmation,
  ConfirmBookingPayload,
  EventItem,
  LockResponse,
  Seat,
  SeatStatus,
  SeatTier,
} from '../types/booking';

const rawApiUrl = (import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '').trim();
const API_BASE = rawApiUrl.replace(/\/+$/, '');
const REQUEST_TIMEOUT_MS = 6000;
const DEFAULT_LOCK_TTL_SECONDS = 300;

const DEFAULT_TIER_LABELS: Record<SeatTier, string> = {
  VIP: 'VIP Royal Boxes',
  PREMIUM: 'Premium Lounge',
  CLASSIC: 'Classic Gallery',
};

export class ApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export class SeatConflictError extends Error {
  remainingTtl?: number;
  constructor(message: string, remainingTtl?: number) {
    super(message);
    this.name = 'SeatConflictError';
    this.remainingTtl = remainingTtl;
  }
}

async function fetchWithTimeout(
  path: string,
  init?: RequestInit
): Promise<{ res: Response; latencyMs: number }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const start = performance.now();
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    return { res, latencyMs };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('The reservation service timed out. Please try again.');
    }
    throw new ApiError('Unable to reach the reservation service. Please check your connection and retry.');
  } finally {
    window.clearTimeout(timer);
  }
}

function normalizeTier(rawRow: string, rawTier?: string): SeatTier {
  const upper = (rawTier || '').toUpperCase();
  if (upper.includes('VIP') || upper.includes('ROYAL') || rawRow.toUpperCase() === 'A') return 'VIP';
  if (upper.includes('PREM') || upper.includes('LOUNGE') || ['B', 'C'].includes(rawRow.toUpperCase())) {
    return 'PREMIUM';
  }
  return 'CLASSIC';
}

function normalizeEvent(raw: Record<string, unknown>, idx: number): EventItem {
  const id = raw.id as string | number | undefined;
  if (id === undefined || id === null) {
    throw new ApiError('Received an invalid event record from the server.');
  }

  const title = String(raw.title ?? raw.name ?? `Event ${idx + 1}`);
  const iso = String(raw.event_date ?? raw.date ?? raw.start_time ?? '');
  const parsedDate = iso ? new Date(iso) : null;
  const validDate = parsedDate !== null && !Number.isNaN(parsedDate.getTime());

  const dateDisplay = validDate
    ? parsedDate.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : String(raw.date_display ?? 'Date TBA');

  const timeDisplay = validDate
    ? `${parsedDate.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      })} IST`
    : String(raw.time_display ?? 'Time TBA');

  return {
    id,
    title,
    accentWord: raw.accent_word ? String(raw.accent_word) : undefined,
    subtitle: String(raw.subtitle ?? raw.description ?? ''),
    venue: String(raw.venue ?? ''),
    hall: String(raw.hall ?? 'Main Auditorium'),
    dateTimeIso: iso,
    dateDisplay,
    timeDisplay,
    gatesOpen: raw.gates_open ? String(raw.gates_open) : undefined,
    dressCode: raw.dress_code ? String(raw.dress_code) : undefined,
    duration: raw.duration ? String(raw.duration) : undefined,
    totalSeats: Number(raw.total_seats ?? 0),
    availableSeats: Number(raw.available_seats ?? 0),
    convenienceFee: raw.convenience_fee !== undefined ? Number(raw.convenience_fee) : 50,
    gstRate: raw.gst_rate !== undefined ? Number(raw.gst_rate) : 0.18,
  };
}

function normalizeSeat(
  raw: Record<string, unknown>,
  eventId: string | number,
  currentSessionId: string
): Seat {
  const seatNumberStr = String(raw.seat_number ?? raw.label ?? '');
  const inferredRow = String(raw.row ?? seatNumberStr.replace(/[0-9]/g, '') ?? 'A').toUpperCase();
  const inferredNum = Number(
    raw.number ?? raw.col ?? (seatNumberStr.replace(/[^0-9]/g, '') || 1)
  );
  const label = seatNumberStr || `${inferredRow}${inferredNum}`;
  const tier = normalizeTier(inferredRow, raw.tier ? String(raw.tier) : undefined);

  const rawStatus = String(raw.status ?? '').toUpperCase();
  const lockedUntil = (raw.lock_expires_at ?? raw.locked_until ?? raw.expires_at ?? null) as
    | string
    | null;
  const lockedBy = (raw.locked_by ?? raw.locked_by_session ?? raw.session_id ?? null) as
    | string
    | null;

  let status: SeatStatus = 'AVAILABLE';
  if (rawStatus === 'BOOKED' || rawStatus === 'RESERVED' || rawStatus === 'SOLD' || raw.is_booked === true) {
    status = 'BOOKED';
  } else if (rawStatus === 'LOCKED' || raw.is_locked === true) {
    const expired = lockedUntil ? new Date(lockedUntil).getTime() <= Date.now() : false;
    if (!expired) {
      status = lockedBy && lockedBy === currentSessionId ? 'SELECTED' : 'LOCKED';
    }
  }

  return {
    id: String(raw.id),
    eventId,
    row: inferredRow,
    number: inferredNum,
    label,
    tier,
    tierLabel: raw.tier_label ? String(raw.tier_label) : DEFAULT_TIER_LABELS[tier],
    price: Number(raw.price),
    status,
    lockExpiresAt: lockedUntil,
    lockedBySession: lockedBy,
  };
}

async function readErrorDetail(res: Response, fallback: string): Promise<Record<string, unknown>> {
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!body.detail && !body.message) {
    body.detail = fallback;
  }
  return body;
}

export async function fetchEvents(): Promise<{
  events: EventItem[];
  latencyMs: number;
}> {
  const { res, latencyMs } = await fetchWithTimeout('/api/events/', { method: 'GET' });
  if (!res.ok) {
    const body = await readErrorDetail(res, `Failed to load events (HTTP ${res.status}).`);
    throw new ApiError(String(body.detail ?? body.message), res.status);
  }
  const data = (await res.json()) as unknown;
  const list = Array.isArray(data)
    ? data
    : Array.isArray((data as Record<string, unknown>)?.results)
      ? ((data as Record<string, unknown>).results as unknown[])
      : null;
  if (!list) {
    throw new ApiError('Received an unexpected response format while loading events.');
  }
  return {
    events: list.map((item, idx) => normalizeEvent(item as Record<string, unknown>, idx)),
    latencyMs,
  };
}

export async function fetchEventSeats(
  eventId: string | number,
  currentSessionId: string
): Promise<{
  seats: Seat[];
  latencyMs: number;
}> {
  const { res, latencyMs } = await fetchWithTimeout(`/api/events/${eventId}/seats/`, {
    method: 'GET',
  });
  if (!res.ok) {
    const body = await readErrorDetail(res, `Failed to load seating chart (HTTP ${res.status}).`);
    throw new ApiError(String(body.detail ?? body.message), res.status);
  }
  const data = (await res.json()) as unknown;
  const rawList = Array.isArray(data)
    ? data
    : Array.isArray((data as Record<string, unknown>)?.seats)
      ? ((data as Record<string, unknown>).seats as unknown[])
      : Array.isArray((data as Record<string, unknown>)?.results)
        ? ((data as Record<string, unknown>).results as unknown[])
        : null;
  if (!rawList) {
    throw new ApiError('Received an unexpected response format while loading seats.');
  }
  return {
    seats: rawList.map((s) => normalizeSeat(s as Record<string, unknown>, eventId, currentSessionId)),
    latencyMs,
  };
}

export async function lockSeat(
  seat: Seat,
  sessionId: string
): Promise<LockResponse> {
  const { res } = await fetchWithTimeout(`/api/seats/${seat.id}/lock/`, {
    method: 'POST',
    headers: {
      'X-User-Id': sessionId,
    },
    body: JSON.stringify({
      user_id: sessionId,
      session_id: sessionId,
      ttl_seconds: DEFAULT_LOCK_TTL_SECONDS,
    }),
  });

  if (res.status === 409 || res.status === 423) {
    const body = await readErrorDetail(res, `Seat ${seat.label} was just claimed by another guest.`);
    const rem = Number(body.remaining_ttl ?? body.ttl_seconds ?? 0);
    const detail = String(body.detail ?? body.message);
    throw new SeatConflictError(
      rem > 0 ? `${detail} (${rem}s remaining on hold)` : detail,
      rem > 0 ? rem : undefined
    );
  }
  if (!res.ok) {
    const body = await readErrorDetail(res, `Unable to reserve Seat ${seat.label} (HTTP ${res.status}).`);
    throw new ApiError(String(body.detail ?? body.message), res.status);
  }

  const data = (await res.json()) as Record<string, unknown>;
  const ttlSeconds = Number(data.remaining_ttl ?? data.ttl_seconds ?? DEFAULT_LOCK_TTL_SECONDS);
  const lockExpiresAt = data.lock_expires_at
    ? String(data.lock_expires_at)
    : new Date(Date.now() + ttlSeconds * 1000).toISOString();

  return {
    seatId: String(data.seat_id ?? seat.id),
    status: 'LOCKED',
    ttlSeconds,
    lockExpiresAt,
    lockToken: data.lock_key ? String(data.lock_key) : data.lock_token ? String(data.lock_token) : undefined,
  };
}

export async function releaseSeatLock(
  seatId: string,
  sessionId: string
): Promise<void> {
  const { res } = await fetchWithTimeout(`/api/seats/${seatId}/lock/`, {
    method: 'DELETE',
    headers: {
      'X-User-Id': sessionId,
    },
    body: JSON.stringify({
      user_id: sessionId,
      session_id: sessionId,
    }),
  });
  if (!res.ok) {
    const body = await readErrorDetail(res, `Failed to release seat (HTTP ${res.status}).`);
    throw new ApiError(String(body.detail ?? body.message), res.status);
  }
}

export async function confirmBooking(
  payload: ConfirmBookingPayload,
  event: EventItem,
  tierLabel: string
): Promise<BookingConfirmation> {
  const { res } = await fetchWithTimeout('/api/bookings/confirm/', {
    method: 'POST',
    headers: {
      'Idempotency-Key': payload.idempotencyKey,
      'X-User-Id': payload.sessionId,
    },
    body: JSON.stringify({
      event_id: payload.eventId,
      seat_id: payload.seatId,
      user_id: payload.sessionId,
      session_id: payload.sessionId,
      attendee_name: payload.attendeeName,
      attendee_email: payload.attendeeEmail,
      attendee_phone: payload.attendeePhone,
      idempotency_key: payload.idempotencyKey,
      lock_token: payload.lockToken,
    }),
  });

  if (res.status === 409) {
    const body = await readErrorDetail(
      res,
      'Your hold has expired or this seat has already been reserved.'
    );
    const rem = Number(body.remaining_ttl ?? body.ttl_seconds ?? 0);
    const detail = String(body.detail ?? body.message);
    throw new SeatConflictError(rem > 0 ? `${detail} (${rem}s remaining)` : detail, rem > 0 ? rem : undefined);
  }
  if (!res.ok) {
    const body = await readErrorDetail(res, `Confirmation failed (HTTP ${res.status}).`);
    throw new ApiError(String(body.detail ?? body.message), res.status);
  }

  const data = (await res.json()) as Record<string, unknown>;
  if (!data.booking_id) {
    throw new ApiError('Server response did not include a booking reference.');
  }

  return {
    bookingId: String(data.booking_id),
    eventId: event.id,
    eventTitle: String(data.event_title ?? event.title),
    venue: String(data.venue ?? event.venue),
    dateDisplay: event.dateDisplay,
    timeDisplay: event.timeDisplay,
    gatesOpen: String(data.gates_open ?? event.gatesOpen ?? ''),
    seatId: String(data.seat_id ?? payload.seatId),
    seatLabel: String(data.seat_number ?? payload.seatLabel),
    tierLabel: String(data.tier_label ?? tierLabel),
    basePrice: Number(data.base_price ?? payload.price),
    convenienceFee: Number(data.convenience_fee ?? event.convenienceFee ?? 50),
    gstAmount: Number(data.gst_amount ?? Math.round((event.convenienceFee ?? 50) * (event.gstRate ?? 0.18))),
    price: Number(data.total_amount ?? data.amount ?? data.price ?? payload.price),
    attendeeName: String(data.attendee_name ?? payload.attendeeName),
    attendeeEmail: String(data.attendee_email ?? payload.attendeeEmail),
    attendeePhone: String(data.attendee_phone ?? payload.attendeePhone),
    idempotencyKey: String(data.idempotency_key ?? payload.idempotencyKey),
    confirmedAt: String(data.confirmed_at ?? new Date().toISOString()),
    replayed: Boolean(data.replayed ?? data.idempotent_replay ?? res.status === 200),
    replayCount: Number(data.replay_count ?? (data.replayed || res.status === 200 ? 1 : 0)),
  };
}
