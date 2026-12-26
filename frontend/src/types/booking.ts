export type SeatTier = 'VIP' | 'PREMIUM' | 'CLASSIC';

export type SeatStatus = 'AVAILABLE' | 'LOCKED' | 'SELECTED' | 'BOOKED';

export interface EventItem {
  id: string | number;
  title: string;
  accentWord?: string;
  subtitle: string;
  venue: string;
  hall: string;
  dateTimeIso: string;
  dateDisplay: string;
  timeDisplay: string;
  gatesOpen?: string;
  dressCode?: string;
  duration?: string;
  totalSeats: number;
  availableSeats: number;
  convenienceFee: number;
  gstRate: number;
}

export interface Seat {
  id: string;
  eventId: string | number;
  row: string; // A, B, C, D, E
  number: number; // 1..N
  label: string; // e.g., A1, B4
  tier: SeatTier;
  tierLabel: string;
  price: number;
  status: SeatStatus;
  lockExpiresAt?: string | null; // ISO timestamp
  lockedBySession?: string | null;
}

export interface LockResponse {
  seatId: string;
  status: 'LOCKED';
  lockExpiresAt: string;
  ttlSeconds: number;
  lockToken?: string;
}

export interface ConfirmBookingPayload {
  eventId: string | number;
  seatId: string;
  seatLabel: string;
  price: number;
  attendeeName: string;
  attendeeEmail: string;
  attendeePhone: string;
  idempotencyKey: string;
  lockToken?: string;
  sessionId: string;
}

export interface BookingConfirmation {
  bookingId: string;
  eventId: string | number;
  eventTitle: string;
  venue: string;
  dateDisplay: string;
  timeDisplay: string;
  gatesOpen: string;
  seatId: string;
  seatLabel: string;
  tierLabel: string;
  basePrice: number;
  convenienceFee: number;
  gstAmount: number;
  price: number; // total payable amount
  attendeeName: string;
  attendeeEmail: string;
  attendeePhone: string;
  idempotencyKey: string;
  confirmedAt: string;
  replayed: boolean;
  replayCount: number;
}

export type SyncConnectionMode = 'checking' | 'live' | 'error';

export interface ConcurrencyMetrics {
  mode: SyncConnectionMode;
  lastSyncedAt: Date | null;
  latencyMs: number | null;
  activeViewers: number;
  totalLocksHeld: number;
  availableCount: number;
  bookedCount: number;
  lastEventMessage: string | null;
}

export interface ToastNotice {
  id: string;
  tone: 'gold' | 'emerald' | 'amber' | 'rose';
  title: string;
  detail?: string;
}
