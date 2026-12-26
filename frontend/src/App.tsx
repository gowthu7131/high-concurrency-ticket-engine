import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { AuditoriumSeatMap } from './components/AuditoriumSeatMap';
import { CheckoutModal } from './components/CheckoutModal';
import { FloatingCheckoutBar } from './components/FloatingCheckoutBar';
import { HeroHeader } from './components/HeroHeader';
import { Navbar } from './components/Navbar';
import { SystemFooter } from './components/SystemFooter';
import { ToastStack } from './components/ToastStack';
import {
  confirmBooking,
  fetchEvents,
  fetchEventSeats,
  lockSeat,
  releaseSeatLock,
  SeatConflictError,
} from './services/api';
import type {
  BookingConfirmation,
  ConcurrencyMetrics,
  EventItem,
  Seat,
  SyncConnectionMode,
  ToastNotice,
} from './types/booking';
import { formatCountdown, generateIdempotencyKey, getOrCreateSessionId } from './utils/format';

const LOCK_DURATION_SECONDS = 300; // 5 minutes
const POLL_INTERVAL_MS = 6000;

export default function App() {
  const sessionIdRef = useRef<string>(getOrCreateSessionId());

  const [events, setEvents] = useState<EventItem[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | number | null>(null);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [syncMode, setSyncMode] = useState<SyncConnectionMode>('checking');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [isSeatsLoading, setIsSeatsLoading] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Selected seat & lock TTL state
  const [selectedSeatId, setSelectedSeatId] = useState<string | null>(null);
  const [lockingSeatId, setLockingSeatId] = useState<string | null>(null);
  const [lockExpiresAt, setLockExpiresAt] = useState<number | null>(null);
  const [lockTotalTtl, setLockTotalTtl] = useState<number>(LOCK_DURATION_SECONDS);
  const [lockToken, setLockToken] = useState<string | undefined>(undefined);
  const [tickNow, setTickNow] = useState<number>(() => Date.now());

  // Checkout modal & idempotency state
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);

  // Toast feedback
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const pushToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { ...notice, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const activeEvent = useMemo(
    () =>
      selectedEventId === null
        ? null
        : events.find((e) => String(e.id) === String(selectedEventId)) ?? null,
    [events, selectedEventId]
  );

  const selectedSeat = useMemo(
    () => seats.find((s) => s.id === selectedSeatId) ?? null,
    [seats, selectedSeatId]
  );

  const remainingSeconds = useMemo(() => {
    if (!lockExpiresAt) return 0;
    return Math.max(0, Math.ceil((lockExpiresAt - tickNow) / 1000));
  }, [lockExpiresAt, tickNow]);

  // Load seats from real API
  const loadSeats = useCallback(
    async (eventId: string | number, silent = false) => {
      if (!silent) setIsSyncing(true);
      try {
        const result = await fetchEventSeats(eventId, sessionIdRef.current);
        setSyncMode('live');
        setLatencyMs(result.latencyMs);
        setLastSyncedAt(new Date());
        setLoadError(null);
        setSeats(result.seats);

        // Keep selectedSeatId/expiry synced with the real server/Redis state
        const owned = result.seats.find((s) => s.status === 'SELECTED');
        if (owned && owned.lockExpiresAt) {
          setSelectedSeatId(owned.id);
          setLockExpiresAt(new Date(owned.lockExpiresAt).getTime());
        } else if (selectedSeatId) {
          const matching = result.seats.find((s) => s.id === selectedSeatId);
          if (!matching || matching.status !== 'SELECTED') {
            setSelectedSeatId(null);
            setLockExpiresAt(null);
            setLockToken(undefined);
            setIsCheckoutOpen(false);
          }
        }
      } catch (err) {
        setSyncMode('error');
        if (!silent) {
          pushToast({
            tone: 'rose',
            title: 'Unable to refresh seating',
            detail: err instanceof Error ? err.message : 'Please try again shortly.',
          });
        }
      } finally {
        if (!silent) setIsSyncing(false);
      }
    },
    [selectedSeatId, pushToast]
  );

  // Initial load of events and seats from Django backend
  const loadInitialData = useCallback(async () => {
    setIsInitialLoading(true);
    setLoadError(null);
    setSyncMode('checking');
    try {
      const res = await fetchEvents();
      setEvents(res.events);
      setLatencyMs(res.latencyMs);
      setLastSyncedAt(new Date());

      if (res.events.length === 0) {
        setSelectedEventId(null);
        setSeats([]);
        setSyncMode('live');
        return;
      }

      const firstId = res.events[0].id;
      setSelectedEventId(firstId);
      const seatRes = await fetchEventSeats(firstId, sessionIdRef.current);
      setSeats(seatRes.seats);
      setLatencyMs(seatRes.latencyMs);
      setLastSyncedAt(new Date());
      setSyncMode('live');

      const owned = seatRes.seats.find((s) => s.status === 'SELECTED');
      if (owned && owned.lockExpiresAt) {
        setSelectedSeatId(owned.id);
        setLockExpiresAt(new Date(owned.lockExpiresAt).getTime());
      }
    } catch (err) {
      setEvents([]);
      setSelectedEventId(null);
      setSeats([]);
      setSyncMode('error');
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to reach the reservation service. Please try again.'
      );
    } finally {
      setIsInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  // Poll seats periodically to reflect real-time Redis & DB updates
  useEffect(() => {
    if (selectedEventId === null) return;
    const interval = window.setInterval(() => {
      void loadSeats(selectedEventId, true);
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [selectedEventId, loadSeats]);

  // 1-second timer tick for live countdowns
  useEffect(() => {
    const timer = window.setInterval(() => {
      setTickNow(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Handle hold expiry
  useEffect(() => {
    if (
      selectedSeatId &&
      selectedEventId !== null &&
      lockExpiresAt &&
      tickNow >= lockExpiresAt &&
      !confirmation
    ) {
      const expiredLabel = seats.find((s) => s.id === selectedSeatId)?.label ?? '';
      void releaseSeatLock(selectedSeatId, sessionIdRef.current).catch(() => {
        // Server lock naturally expires at TTL
      });
      setSelectedSeatId(null);
      setLockExpiresAt(null);
      setLockToken(undefined);
      setIsCheckoutOpen(false);
      pushToast({
        tone: 'amber',
        title: 'Reservation hold expired',
        detail: expiredLabel
          ? `Seat ${expiredLabel} has been released back to the auditorium.`
          : 'Your 5-minute priority hold has ended.',
      });
      void loadSeats(selectedEventId, true);
    }
  }, [tickNow, selectedSeatId, lockExpiresAt, confirmation, seats, selectedEventId, pushToast, loadSeats]);

  // Switch event cleanly
  const handleSelectEvent = useCallback(
    async (eventId: string | number) => {
      if (String(eventId) === String(selectedEventId)) return;
      if (selectedSeatId) {
        void releaseSeatLock(selectedSeatId, sessionIdRef.current).catch(() => {
          // Ignore release failure during navigation; TTL will clean up
        });
      }
      setSelectedSeatId(null);
      setLockExpiresAt(null);
      setLockToken(undefined);
      setConfirmation(null);
      setIsCheckoutOpen(false);
      setSelectedEventId(eventId);
      setSeats([]);
      setIsSeatsLoading(true);
      setIsSyncing(true);
      try {
        const res = await fetchEventSeats(eventId, sessionIdRef.current);
        setSeats(res.seats);
        setSyncMode('live');
        setLatencyMs(res.latencyMs);
        setLastSyncedAt(new Date());
      } catch (err) {
        setSyncMode('error');
        pushToast({
          tone: 'rose',
          title: 'Unable to load seating chart',
          detail: err instanceof Error ? err.message : 'Please try again.',
        });
      } finally {
        setIsSeatsLoading(false);
        setIsSyncing(false);
      }
    },
    [selectedEventId, selectedSeatId, pushToast]
  );

  // Release currently selected seat on the backend
  const handleReleaseSeat = useCallback(async () => {
    if (!selectedSeatId) return;
    const targetId = selectedSeatId;
    const label = seats.find((s) => s.id === targetId)?.label;
    try {
      await releaseSeatLock(targetId, sessionIdRef.current);
      setSelectedSeatId(null);
      setLockExpiresAt(null);
      setLockToken(undefined);
      setSeats((prev) =>
        prev.map((s) =>
          s.id === targetId && s.status === 'SELECTED'
            ? { ...s, status: 'AVAILABLE', lockExpiresAt: null, lockedBySession: null }
            : s
        )
      );
      if (label) {
        pushToast({
          tone: 'gold',
          title: `Released Seat ${label}`,
          detail: 'Seat released and is now available for booking.',
        });
      }
    } catch (err) {
      pushToast({
        tone: 'rose',
        title: 'Could not release seat',
        detail: err instanceof Error ? err.message : 'Please try again.',
      });
      if (selectedEventId !== null) {
        void loadSeats(selectedEventId, true);
      }
    }
  }, [selectedSeatId, selectedEventId, seats, pushToast, loadSeats]);

  // Acquire real atomic seat hold on backend
  const handleSelectSeat = useCallback(
    async (seat: Seat) => {
      if (selectedEventId === null) return;
      if (seat.status === 'BOOKED' || seat.status === 'LOCKED') return;
      if (seat.id === selectedSeatId) {
        await handleReleaseSeat();
        return;
      }

      const previousSeatId = selectedSeatId;
      setLockingSeatId(seat.id);
      try {
        const res = await lockSeat(seat, sessionIdRef.current);

        // Release previous seat hold on the server if user switched seats
        if (previousSeatId && previousSeatId !== seat.id) {
          void releaseSeatLock(previousSeatId, sessionIdRef.current).catch(() => {
            // TTL will release previous seat automatically if needed
          });
        }

        const expiryMs = new Date(res.lockExpiresAt).getTime();
        setSyncMode('live');
        setSelectedSeatId(res.seatId);
        setLockExpiresAt(expiryMs);
        setLockTotalTtl(Math.max(LOCK_DURATION_SECONDS, res.ttlSeconds));
        setLockToken(res.lockToken);
        setIdempotencyKey(generateIdempotencyKey());
        setConfirmation(null);

        setSeats((prev) =>
          prev.map((s) => {
            if (s.id === res.seatId) {
              return {
                ...s,
                status: 'SELECTED',
                lockExpiresAt: res.lockExpiresAt,
                lockedBySession: sessionIdRef.current,
              };
            }
            if (s.id === previousSeatId && s.status === 'SELECTED') {
              return {
                ...s,
                status: 'AVAILABLE',
                lockExpiresAt: null,
                lockedBySession: null,
              };
            }
            return s;
          })
        );

        pushToast({
          tone: 'gold',
          title: `Seat ${seat.label} reserved for ${formatCountdown(res.ttlSeconds)}`,
          detail: `${seat.tierLabel} · Priority hold active.`,
        });
      } catch (err) {
        const msg =
          err instanceof SeatConflictError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Unable to reserve this seat right now. Please try another seat.';
        pushToast({
          tone: 'rose',
          title: 'Seat Unavailable',
          detail: msg,
        });
        void loadSeats(selectedEventId, true);
      } finally {
        setLockingSeatId(null);
      }
    },
    [selectedEventId, selectedSeatId, handleReleaseSeat, pushToast, loadSeats]
  );

  // Confirm reservation with real backend API + Idempotency-Key
  const handleConfirmPayment = useCallback(
    async (attendeeName: string, attendeeEmail: string, attendeePhone: string) => {
      if (!selectedSeat || !activeEvent) return;
      setIsSubmitting(true);
      try {
        const result = await confirmBooking(
          {
            eventId: activeEvent.id,
            seatId: selectedSeat.id,
            seatLabel: selectedSeat.label,
            price: selectedSeat.price,
            attendeeName,
            attendeeEmail,
            attendeePhone,
            idempotencyKey,
            lockToken,
            sessionId: sessionIdRef.current,
          },
          activeEvent,
          selectedSeat.tierLabel
        );

        setConfirmation(result);
        setSeats((prev) =>
          prev.map((s) =>
            s.id === selectedSeat.id
              ? { ...s, status: 'BOOKED', lockExpiresAt: null, lockedBySession: null }
              : s
          )
        );
        setSelectedSeatId(null);
        setLockExpiresAt(null);
        setLockToken(undefined);

        pushToast({
          tone: 'emerald',
          title: `Pass Issued · ${result.bookingId}`,
          detail: `Seat ${result.seatLabel} confirmed and your pass is ready.`,
        });
      } catch (err) {
        pushToast({
          tone: 'rose',
          title: 'Confirmation failed',
          detail: err instanceof Error ? err.message : 'Please try again.',
        });
        if (err instanceof SeatConflictError && selectedEventId !== null) {
          void loadSeats(selectedEventId, true);
        }
      } finally {
        setIsSubmitting(false);
      }
    },
    [selectedSeat, activeEvent, selectedEventId, idempotencyKey, lockToken, pushToast, loadSeats]
  );

  const metrics: ConcurrencyMetrics = useMemo(() => {
    const availableCount = seats.filter((s) => s.status === 'AVAILABLE').length;
    const totalLocksHeld = seats.filter(
      (s) => s.status === 'LOCKED' || s.status === 'SELECTED'
    ).length;
    const bookedCount = seats.filter((s) => s.status === 'BOOKED').length;
    const activeViewers = Math.max(1, totalLocksHeld + (selectedSeatId ? 0 : 1));

    return {
      mode: syncMode,
      lastSyncedAt,
      latencyMs,
      activeViewers,
      totalLocksHeld,
      availableCount,
      bookedCount,
      lastEventMessage: null,
    };
  }, [seats, syncMode, lastSyncedAt, latencyMs, selectedSeatId]);

  const handleCloseModal = () => {
    setIsCheckoutOpen(false);
    if (confirmation) {
      setConfirmation(null);
      setIdempotencyKey(generateIdempotencyKey());
    }
  };

  return (
    <div className="royal-grain relative min-h-screen overflow-x-clip text-[#2D1622]">
      <Navbar
        events={events}
        selectedEventId={selectedEventId}
        onSelectEvent={(id) => void handleSelectEvent(id)}
        metrics={metrics}
        isSyncing={isSyncing || isInitialLoading}
        onRefresh={() => {
          if (selectedEventId !== null) {
            void loadSeats(selectedEventId);
          } else {
            void loadInitialData();
          }
        }}
      />

      <main>
        {isInitialLoading ? (
          <section className="mx-auto flex min-h-[68vh] max-w-2xl flex-col items-center justify-center px-4 text-center">
            <div className="glass-royal flex flex-col items-center gap-4 rounded-3xl px-10 py-12">
              <Loader2 className="h-9 w-9 animate-spin text-[#E94E89]" />
              <div>
                <h1 className="font-serif text-2xl font-medium text-[#881337]">
                  Preparing Your Experience
                </h1>
                <p className="mt-1.5 text-sm text-[#7A5466]">
                  Loading live events and auditorium seating availability…
                </p>
              </div>
            </div>
          </section>
        ) : loadError ? (
          <section className="mx-auto flex min-h-[68vh] max-w-xl flex-col items-center justify-center px-4 text-center">
            <div className="glass-royal flex w-full flex-col items-center gap-4 rounded-3xl px-8 py-12">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-200 bg-[#FFF0F5] text-[#AD1457]">
                <AlertCircle className="h-6 w-6" />
              </span>
              <div>
                <h1 className="font-serif text-2xl font-medium text-[#881337]">
                  Unable to Load Events
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-[#7A5466]">
                  {loadError}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadInitialData()}
                className="btn-gold-shimmer mt-2 inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" />
                Retry
              </button>
            </div>
          </section>
        ) : !activeEvent ? (
          <section className="mx-auto flex min-h-[68vh] max-w-xl flex-col items-center justify-center px-4 text-center">
            <div className="glass-royal flex w-full flex-col items-center gap-4 rounded-3xl px-8 py-12">
              <h1 className="font-serif text-2xl font-medium text-[#881337]">
                No Upcoming Events
              </h1>
              <p className="text-sm text-[#7A5466]">
                There are currently no events open for reservation. Please check back shortly.
              </p>
              <button
                type="button"
                onClick={() => void loadInitialData()}
                className="btn-gold-shimmer mt-2 inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" />
                Refresh
              </button>
            </div>
          </section>
        ) : (
          <>
            <HeroHeader event={activeEvent} metrics={metrics} />

            <AuditoriumSeatMap
              seats={seats}
              selectedSeatId={selectedSeatId}
              lockingSeatId={lockingSeatId}
              isLoading={isSeatsLoading}
              onSelectSeat={(seat) => void handleSelectSeat(seat)}
              tickNow={tickNow}
            />
          </>
        )}
      </main>

      <SystemFooter />

      <FloatingCheckoutBar
        seat={selectedSeat}
        remainingSeconds={remainingSeconds}
        totalTtlSeconds={lockTotalTtl}
        convenienceFee={activeEvent?.convenienceFee ?? 50}
        gstRate={activeEvent?.gstRate ?? 0.18}
        onConfirm={() => {
          setConfirmation(null);
          setIsCheckoutOpen(true);
        }}
        onRelease={() => void handleReleaseSeat()}
      />

      {activeEvent && (
        <CheckoutModal
          isOpen={isCheckoutOpen}
          event={activeEvent}
          seat={selectedSeat}
          remainingSeconds={remainingSeconds}
          confirmation={confirmation}
          isSubmitting={isSubmitting}
          onClose={handleCloseModal}
          onSubmitPayment={(name, email, phone) => void handleConfirmPayment(name, email, phone)}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
