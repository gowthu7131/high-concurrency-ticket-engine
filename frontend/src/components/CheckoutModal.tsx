import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Crown,
  Download,
  Lock,
  Printer,
  RefreshCw,
  ShieldCheck,
  Ticket,
  X,
} from 'lucide-react';
import type { BookingConfirmation, EventItem, Seat } from '../types/booking';
import { formatCountdown, formatCurrency } from '../utils/format';

interface CheckoutModalProps {
  isOpen: boolean;
  event: EventItem;
  seat: Seat | null;
  remainingSeconds: number;
  confirmation: BookingConfirmation | null;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmitPayment: (attendeeName: string, attendeeEmail: string, attendeePhone: string) => void;
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Minimalist deterministic geometric ticket pass code (visual QR emblem). */
function TicketCodeEmblem({ seed }: { seed: string }) {
  const size = 9;
  const cells: boolean[] = [];
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inCorner =
        (r < 2 && c < 2) || (r < 2 && c >= size - 2) || (r >= size - 2 && c < 2);
      if (inCorner) {
        cells.push(true);
      } else {
        hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
        cells.push((Math.abs(hash) % 10) > 4);
      }
    }
  }
  return (
    <div className="grid h-[76px] w-[76px] shrink-0 grid-cols-9 gap-[2px] rounded-lg border border-[#F4C2D7] bg-white p-2 shadow-sm shadow-rose-100">
      {cells.map((filled, idx) => (
        <span
          key={idx}
          className={`rounded-[1px] ${filled ? 'bg-[#881337]' : 'bg-[#FCE4EC]/70'}`}
        />
      ))}
    </div>
  );
}

/** Draw and download a crisp PNG digital ticket pass using HTML5 Canvas. */
function downloadTicketPassPng(confirmation: BookingConfirmation) {
  const width = 1040;
  const height = 560;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#FFFFFF');
  bg.addColorStop(0.65, '#FFFDFE');
  bg.addColorStop(1, '#FFF0F5');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Outer rose border
  ctx.strokeStyle = '#F4C2D7';
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, width - 40, height - 40);

  // Top vibrant rose accent bar
  const barGrad = ctx.createLinearGradient(20, 20, width - 20, 20);
  barGrad.addColorStop(0, '#FCE4EC');
  barGrad.addColorStop(0.5, '#E94E89');
  barGrad.addColorStop(1, '#FCE4EC');
  ctx.fillStyle = barGrad;
  ctx.fillRect(20, 20, width - 40, 10);

  // Header label
  ctx.fillStyle = '#AD1457';
  ctx.font = '700 18px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('AURELIA ROYAL RESERVE  •  DIGITAL ADMITTANCE PASS', 64, 82);

  // Event title
  ctx.fillStyle = '#2D1622';
  ctx.font = '700 40px "Playfair Display", Georgia, serif';
  ctx.fillText(confirmation.eventTitle.slice(0, 40), 64, 146);

  // Venue
  ctx.fillStyle = '#7A5466';
  ctx.font = '500 22px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(confirmation.venue, 64, 184);

  // Seat badge
  const badgeGrad = ctx.createLinearGradient(width - 210, 82, width - 64, 184);
  badgeGrad.addColorStop(0, '#E94E89');
  badgeGrad.addColorStop(1, '#D81B60');
  ctx.fillStyle = badgeGrad;
  ctx.fillRect(width - 210, 86, 146, 102);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '700 14px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SEAT', width - 137, 118);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 44px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(confirmation.seatLabel, width - 137, 166);
  ctx.textAlign = 'left';

  // Metadata row
  const metaY = 250;
  ctx.fillStyle = '#7A5466';
  ctx.font = '600 14px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('DATE & SHOW TIME', 64, metaY);
  ctx.fillText('GATES OPEN', 360, metaY);
  ctx.fillText('GUEST NAME', 590, metaY);
  ctx.fillText('TIER', 830, metaY);

  ctx.fillStyle = '#2D1622';
  ctx.font = '600 20px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(`${confirmation.dateDisplay}`, 64, metaY + 30);
  ctx.fillText(`${confirmation.timeDisplay}`, 64, metaY + 56);
  ctx.fillText(confirmation.gatesOpen || 'See venue schedule', 360, metaY + 30);
  ctx.fillText(confirmation.attendeeName.slice(0, 20), 590, metaY + 30);
  ctx.fillText(confirmation.tierLabel, 830, metaY + 30);

  // Dashed divider
  ctx.setLineDash([10, 8]);
  ctx.strokeStyle = '#F48FB1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(48, 360);
  ctx.lineTo(width - 48, 360);
  ctx.stroke();
  ctx.setLineDash([]);

  // Lower stub
  ctx.fillStyle = 'rgba(255, 240, 245, 0.85)';
  ctx.fillRect(22, 362, width - 44, 176);

  ctx.fillStyle = '#7A5466';
  ctx.font = '600 14px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('BOOKING REFERENCE ID', 64, 412);
  ctx.fillText('TOTAL PAID (INCL. FEES & GST)', 440, 412);

  ctx.fillStyle = '#881337';
  ctx.font = '700 32px monospace';
  ctx.fillText(confirmation.bookingId, 64, 456);

  ctx.fillStyle = '#2D1622';
  ctx.font = '700 32px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(formatCurrency(confirmation.price), 440, 456);

  ctx.fillStyle = '#059669';
  ctx.font = '600 16px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('CONFIRMED  •  PRESENT THIS PASS AT ENTRY GATE', 64, 504);

  // Deterministic QR emblem on right
  const qrSize = 9;
  const cell = 11;
  const qrX = width - 178;
  const qrY = 398;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(qrX - 10, qrY - 10, qrSize * cell + 20, qrSize * cell + 20);
  ctx.strokeStyle = '#F4C2D7';
  ctx.lineWidth = 2;
  ctx.strokeRect(qrX - 10, qrY - 10, qrSize * cell + 20, qrSize * cell + 20);

  const seed = `${confirmation.bookingId}-${confirmation.seatLabel}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < qrSize; r++) {
    for (let c = 0; c < qrSize; c++) {
      const inCorner =
        (r < 2 && c < 2) || (r < 2 && c >= qrSize - 2) || (r >= qrSize - 2 && c < 2);
      const filled = inCorner
        ? true
        : ((hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619)), Math.abs(hash) % 10 > 4);
      ctx.fillStyle = filled ? '#881337' : '#FCE4EC';
      ctx.fillRect(qrX + c * cell, qrY + r * cell, cell - 2, cell - 2);
    }
  }

  const link = document.createElement('a');
  link.download = `${confirmation.bookingId}-${confirmation.seatLabel}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export function CheckoutModal({
  isOpen,
  event,
  seat,
  remainingSeconds,
  confirmation,
  isSubmitting,
  onClose,
  onSubmitPayment,
}: CheckoutModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    email?: string;
    phone?: string;
  }>({});
  const [copiedBooking, setCopiedBooking] = useState(false);

  if (!isOpen) return null;

  const basePrice = seat?.price ?? 0;
  const convenienceFee = event.convenienceFee ?? 50;
  const gstAmount = Math.round(convenienceFee * (event.gstRate ?? 0.18) * 100) / 100;
  const totalPayable = basePrice + convenienceFee + gstAmount;

  const copyBookingId = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Clipboard may be restricted in non-HTTPS contexts
    }
    setCopiedBooking(true);
    window.setTimeout(() => setCopiedBooking(false), 1800);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const digitsOnly = phone.replace(/\D/g, '');

    const errors: { name?: string; email?: string; phone?: string } = {};
    if (trimmedName.length < 2) {
      errors.name = 'Please enter your full name (at least 2 characters).';
    }
    if (!EMAIL_RE.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }
    if (!/^\d{10}$/.test(digitsOnly)) {
      errors.phone = 'Please enter a valid 10-digit mobile number.';
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    onSubmitPayment(trimmedName, trimmedEmail, digitsOnly);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2D1622]/35 p-3 backdrop-blur-md sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
    >
      {/* Backdrop click close */}
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="animate-modal-rise relative z-10 w-full max-w-xl overflow-hidden rounded-3xl border border-[#F4C2D7] bg-white shadow-2xl shadow-rose-200/70">
        {/* Top rose hairline glow */}
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-r from-[#FCE4EC] via-[#E94E89] to-[#FCE4EC]"
        />

        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close reservation dialog"
          className="absolute top-4 right-4 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-[#F4C2D7] bg-white text-[#7A5466] transition-colors hover:border-[#E94E89] hover:bg-[#FFF0F5] hover:text-[#881337] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        {!confirmation ? (
          /* ---------------- PHASE 1: GUEST DETAILS & INR INVOICE ---------------- */
          <form onSubmit={handleSubmit} noValidate className="max-h-[90vh] overflow-y-auto p-6 sm:p-8">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#AD1457]">
              <Lock className="h-3.5 w-3.5" />
              <span>Priority Hold Secured · {formatCountdown(remainingSeconds)}</span>
            </div>

            <h3
              id="checkout-modal-title"
              className="mt-2 font-serif text-2xl font-medium text-[#2D1622] sm:text-3xl"
            >
              Complete Your Reservation
            </h3>
            <p className="mt-1.5 text-xs text-[#7A5466]">
              Enter your guest details to confirm your seat and receive your instant digital pass.
            </p>

            {/* Seat Summary Strip */}
            {seat && (
              <div className="mt-5 flex items-center justify-between gap-4 rounded-2xl border border-[#F4C2D7] bg-[#FFF0F5]/80 px-4 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#E94E89] to-[#D81B60] font-sans text-sm font-bold tabular-nums text-white shadow-sm shadow-rose-200">
                    {seat.label}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 truncate text-sm font-medium text-[#2D1622]">
                      {seat.tier === 'VIP' && <Crown className="h-3.5 w-3.5 shrink-0 text-[#AD1457]" />}
                      <span className="truncate">{event.title}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-[#7A5466]">
                      {seat.tierLabel} · {event.dateDisplay}
                      {event.gatesOpen ? ` · Gates ${event.gatesOpen}` : ''}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-[#7A5466]">
                    Base Fare
                  </div>
                  <div className="text-base font-semibold tabular-nums text-[#881337]">
                    {formatCurrency(basePrice)}
                  </div>
                </div>
              </div>
            )}

            {/* Guest Fields */}
            <div className="mt-5 grid gap-3.5 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.16em] text-[#7A5466]">
                  Full Name
                </span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined }));
                  }}
                  className={`w-full rounded-xl border bg-[#FFFDFE] px-3.5 py-2.5 text-sm text-[#2D1622] placeholder-[#B8A1AC] transition-colors focus:outline-none focus:ring-2 focus:ring-[#FCE4EC] ${
                    fieldErrors.name ? 'border-rose-400' : 'border-[#F4C2D7] focus:border-[#E94E89]'
                  }`}
                  placeholder="Enter your full name"
                />
                {fieldErrors.name && (
                  <p className="mt-1 text-[11px] font-medium text-[#AD1457]">{fieldErrors.name}</p>
                )}
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.16em] text-[#7A5466]">
                  Email Address
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                  }}
                  className={`w-full rounded-xl border bg-[#FFFDFE] px-3.5 py-2.5 text-sm text-[#2D1622] placeholder-[#B8A1AC] transition-colors focus:outline-none focus:ring-2 focus:ring-[#FCE4EC] ${
                    fieldErrors.email ? 'border-rose-400' : 'border-[#F4C2D7] focus:border-[#E94E89]'
                  }`}
                  placeholder="you@example.com"
                />
                {fieldErrors.email && (
                  <p className="mt-1 text-[11px] font-medium text-[#AD1457]">{fieldErrors.email}</p>
                )}
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.16em] text-[#7A5466]">
                  Mobile Number
                </span>
                <div
                  className={`flex items-center overflow-hidden rounded-xl border bg-[#FFFDFE] transition-colors focus-within:ring-2 focus-within:ring-[#FCE4EC] ${
                    fieldErrors.phone
                      ? 'border-rose-400'
                      : 'border-[#F4C2D7] focus-within:border-[#E94E89]'
                  }`}
                >
                  <span className="border-r border-[#F4C2D7] bg-[#FFF0F5] px-3 py-2.5 text-xs font-semibold text-[#881337]">
                    +91
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    required
                    value={phone}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setPhone(digits);
                      if (fieldErrors.phone) setFieldErrors((p) => ({ ...p, phone: undefined }));
                    }}
                    className="w-full bg-transparent px-3 py-2.5 text-sm tabular-nums text-[#2D1622] placeholder-[#B8A1AC] focus:outline-none"
                    placeholder="10-digit number"
                  />
                </div>
                {fieldErrors.phone && (
                  <p className="mt-1 text-[11px] font-medium text-[#AD1457]">{fieldErrors.phone}</p>
                )}
              </label>
            </div>

            {/* Realistic Indian Ticket Invoice Breakdown */}
            <div className="mt-5 rounded-2xl border border-[#F4C2D7] bg-gradient-to-br from-[#FFFDFE] to-[#FFF0F5]/70 p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#881337]">
                  Fare Summary
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  <CreditCard className="h-3 w-3" />
                  INR Invoice
                </span>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-[#7A5466]">
                  <span>Base Ticket Price ({seat?.label ?? '—'})</span>
                  <span className="font-medium tabular-nums text-[#2D1622]">
                    {formatCurrency(basePrice)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#7A5466]">
                  <span>Convenience Fee</span>
                  <span className="font-medium tabular-nums text-[#2D1622]">
                    {formatCurrency(convenienceFee)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#7A5466]">
                  <span>GST (18% on Convenience Fee)</span>
                  <span className="font-medium tabular-nums text-[#2D1622]">
                    {formatCurrency(gstAmount)}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between border-t border-dashed border-[#F48FB1] pt-2.5">
                  <span className="text-sm font-semibold text-[#2D1622]">
                    Total Payable
                  </span>
                  <span className="text-lg font-bold tabular-nums text-[#881337]">
                    {formatCurrency(totalPayable)}
                  </span>
                </div>
              </div>
            </div>

            {/* Checkout Protection Notice */}
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#F4C2D7] bg-[#FFFDFE] px-3.5 py-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <p className="text-[11px] leading-relaxed text-[#7A5466]">
                Every reservation is protected against duplicate charges and booking conflicts.
              </p>
            </div>

            {/* Submit */}
            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#F4C2D7] bg-white px-5 py-3 text-sm font-medium text-[#7A5466] transition-colors hover:border-[#E94E89] hover:bg-[#FFF0F5] hover:text-[#881337] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !seat}
                className="btn-gold-shimmer flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold disabled:opacity-60 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>Issuing Digital Pass…</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    <span>Pay {formatCurrency(totalPayable)} &amp; Confirm</span>
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          /* ---------------- PHASE 2: PRINTABLE & DOWNLOADABLE DIGITAL PASS ---------------- */
          <div className="max-h-[92vh] overflow-y-auto p-6 sm:p-8">
            {/* Confirmed Status Header */}
            <div className="flex flex-col items-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600 shadow-sm shadow-emerald-100">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-700">
                {confirmation.replayed
                  ? 'Reservation Already Confirmed'
                  : 'Reservation Confirmed'}
              </div>
              <h3
                id="checkout-modal-title"
                className="mt-2 font-serif text-2xl font-medium text-[#2D1622] sm:text-3xl"
              >
                Your Royal Digital Pass
              </h3>
            </div>

            {/* Luxury Printable Digital Ticket Pass */}
            <div
              id="printable-ticket-pass"
              className="ticket-lattice relative mt-6 overflow-hidden rounded-2xl border border-[#F4C2D7] bg-gradient-to-br from-white via-[#FFFDFE] to-[#FFF0F5] shadow-lg shadow-rose-100"
            >
              <div
                aria-hidden="true"
                className="h-1.5 w-full bg-gradient-to-r from-[#FCE4EC] via-[#E94E89] to-[#FCE4EC]"
              />

              {/* Upper Pass Section */}
              <div className="p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.26em] text-[#AD1457]">
                      <Ticket className="h-3.5 w-3.5" />
                      <span>Aurelia Royal Reserve · Admittance Pass</span>
                    </div>
                    <h4 className="mt-2 font-serif text-xl font-medium leading-snug text-[#2D1622] sm:text-2xl">
                      {confirmation.eventTitle}
                    </h4>
                    <p className="mt-1 text-xs text-[#7A5466]">{confirmation.venue}</p>
                  </div>

                  <div className="shrink-0 rounded-xl bg-gradient-to-br from-[#E94E89] to-[#D81B60] px-3.5 py-2 text-center shadow-sm shadow-rose-200">
                    <div className="text-[9px] font-semibold uppercase tracking-[0.2em] text-white/85">
                      Seat
                    </div>
                    <div className="font-sans text-xl font-bold tabular-nums text-white">
                      {confirmation.seatLabel}
                    </div>
                  </div>
                </div>

                {/* Metadata Grid */}
                <div className="mt-5 grid grid-cols-2 gap-4 text-xs sm:grid-cols-3">
                  <div>
                    <div className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#7A5466]">
                      Date &amp; Show Time
                    </div>
                    <div className="mt-0.5 font-medium tabular-nums text-[#2D1622]">
                      {confirmation.dateDisplay}
                    </div>
                    <div className="text-[11px] tabular-nums text-[#7A5466]">
                      {confirmation.timeDisplay}
                    </div>
                    {confirmation.gatesOpen && (
                      <div className="mt-0.5 text-[11px] font-medium text-[#AD1457]">
                        Gates Open: {confirmation.gatesOpen}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#7A5466]">
                      Guest
                    </div>
                    <div className="mt-0.5 truncate font-medium text-[#2D1622]">
                      {confirmation.attendeeName}
                    </div>
                    <div className="text-[11px] text-[#7A5466]">{confirmation.tierLabel}</div>
                    {confirmation.attendeePhone && (
                      <div className="mt-0.5 text-[11px] tabular-nums text-[#7A5466]">
                        +91 {confirmation.attendeePhone}
                      </div>
                    )}
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <div className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#7A5466]">
                      Total Paid
                    </div>
                    <div className="mt-0.5 text-base font-bold tabular-nums text-[#881337]">
                      {formatCurrency(confirmation.price)}
                    </div>
                    <div className="text-[10px] text-[#7A5466]">
                      Base {formatCurrency(confirmation.basePrice)} + Fee{' '}
                      {formatCurrency(confirmation.convenienceFee)} + GST{' '}
                      {formatCurrency(confirmation.gstAmount)}
                    </div>
                    <div className="mt-0.5 text-[11px] font-medium text-emerald-700">
                      Confirmed &amp; Protected
                    </div>
                  </div>
                </div>
              </div>

              {/* Perforated Tear Line with White Side Notches */}
              <div className="relative flex items-center">
                <span
                  aria-hidden="true"
                  className="absolute -left-3 h-6 w-6 rounded-full border-r border-[#F4C2D7] bg-white"
                />
                <div className="w-full border-t border-dashed border-[#F48FB1]" />
                <span
                  aria-hidden="true"
                  className="absolute -right-3 h-6 w-6 rounded-full border-l border-[#F4C2D7] bg-white"
                />
              </div>

              {/* Lower Pass Section: Booking Reference + Assurance + Emblem */}
              <div className="flex flex-col justify-between gap-4 bg-[#FFF0F5]/80 p-5 sm:flex-row sm:items-center sm:p-6">
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div>
                    <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-[#7A5466]">
                      Booking Reference ID
                    </div>
                    <div className="mt-0.5 flex items-center gap-2">
                      <span className="font-mono text-base font-bold tracking-wider text-[#881337]">
                        {confirmation.bookingId}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyBookingId(confirmation.bookingId)}
                        className="text-[#7A5466] transition-colors hover:text-[#881337] cursor-pointer"
                        title="Copy Booking Reference"
                      >
                        {copiedBooking ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Guest Assurance Badge */}
                  <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 shadow-sm shadow-emerald-50">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span className="text-[11px] font-medium text-[#2D1622]">
                      Protected single-charge reservation
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-center sm:flex-col sm:gap-1.5">
                  <TicketCodeEmblem seed={`${confirmation.bookingId}-${confirmation.seatLabel}`} />
                  <span className="text-[9px] font-medium uppercase tracking-[0.2em] text-[#7A5466]">
                    Gate Verified
                  </span>
                </div>
              </div>
            </div>

            {/* Pass Actions */}
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadTicketPassPng(confirmation)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#F4C2D7] bg-white px-4 py-2.5 text-xs font-semibold text-[#881337] transition-colors hover:border-[#E94E89] hover:bg-[#FFF0F5] sm:flex-none cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Pass
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#F4C2D7] bg-white px-4 py-2.5 text-xs font-semibold text-[#881337] transition-colors hover:border-[#E94E89] hover:bg-[#FFF0F5] sm:flex-none cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Pass
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="btn-gold-shimmer w-full rounded-xl px-6 py-2.5 text-sm font-semibold sm:w-auto cursor-pointer"
              >
                Return to Auditorium
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
