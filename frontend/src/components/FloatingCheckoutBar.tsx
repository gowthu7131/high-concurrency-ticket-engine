import { ArrowRight, Crown, X } from 'lucide-react';
import type { Seat } from '../types/booking';
import { formatCountdown, formatCurrency } from '../utils/format';

interface FloatingCheckoutBarProps {
  seat: Seat | null;
  remainingSeconds: number;
  totalTtlSeconds?: number;
  convenienceFee?: number;
  gstRate?: number;
  onConfirm: () => void;
  onRelease: () => void;
}

export function FloatingCheckoutBar({
  seat,
  remainingSeconds,
  totalTtlSeconds = 300,
  convenienceFee = 50,
  gstRate = 0.18,
  onConfirm,
  onRelease,
}: FloatingCheckoutBarProps) {
  const isOpen = Boolean(seat);
  const progress = Math.max(0, Math.min(1, remainingSeconds / totalTtlSeconds));
  const isUrgent = remainingSeconds <= 60;
  const radius = 17;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);
  const gstAmount = Math.round(convenienceFee * gstRate * 100) / 100;
  const totalPayable = seat ? seat.price + convenienceFee + gstAmount : 0;

  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-30 px-3 pb-3 sm:px-6 sm:pb-5 transition-all duration-500 ease-out pointer-events-none ${
        isOpen ? 'translate-y-0 opacity-100' : 'translate-y-12 opacity-0'
      }`}
      aria-live="polite"
    >
      {seat && (
        <div className="glass-bar pointer-events-auto mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl p-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:px-5 sm:py-3.5">
          {/* Selected Seat Info + Countdown */}
          <div className="flex items-center justify-between gap-4 sm:justify-start">
            <div className="flex items-center gap-3.5">
              {/* Countdown Ring */}
              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
                <svg className="h-11 w-11 -rotate-90" viewBox="0 0 40 40" aria-hidden="true">
                  <circle
                    cx="20"
                    cy="20"
                    r={radius}
                    fill="none"
                    stroke="#FCE4EC"
                    strokeWidth="2.75"
                  />
                  <circle
                    cx="20"
                    cy="20"
                    r={radius}
                    fill="none"
                    stroke={isUrgent ? '#E65100' : '#E94E89'}
                    strokeWidth="2.75"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    className="transition-[stroke-dashoffset] duration-1000 linear"
                  />
                </svg>
                <span
                  className={`absolute font-sans text-[10px] font-bold tabular-nums tracking-tight ${
                    isUrgent ? 'text-[#E65100]' : 'text-[#881337]'
                  }`}
                >
                  {formatCountdown(remainingSeconds)}
                </span>
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#F4C2D7] bg-[#FFF0F5] px-2 py-0.5 text-xs font-bold tabular-nums text-[#881337]">
                    {seat.tier === 'VIP' && <Crown className="h-3 w-3 text-[#AD1457]" />}
                    Seat {seat.label}
                  </span>
                  <span className="text-[11px] font-medium text-[#7A5466]">
                    {seat.tierLabel}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <span className="font-semibold tabular-nums text-[#2D1622]">
                    {formatCurrency(totalPayable)}
                  </span>
                  <span className="text-[10px] text-[#7A5466]">
                    ({formatCurrency(seat.price)} + {formatCurrency(convenienceFee + gstAmount)} fees &amp; GST)
                  </span>
                  <span className="hidden h-1 w-1 rounded-full bg-[#F48FB1] sm:inline-block" />
                  <span className={`text-[11px] ${isUrgent ? 'font-medium text-[#E65100]' : 'text-[#7A5466]'}`}>
                    {isUrgent ? 'Hold expiring soon' : 'Held for 5 min'}
                  </span>
                </div>
              </div>
            </div>

            {/* Mobile Release Button */}
            <button
              type="button"
              onClick={onRelease}
              aria-label="Release selected seat"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#F4C2D7] bg-white text-[#7A5466] transition-colors hover:border-[#E94E89] hover:bg-[#FFF0F5] hover:text-[#881337] sm:hidden cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onRelease}
              aria-label="Release selected seat"
              title="Release selected seat"
              className="hidden h-10 w-10 items-center justify-center rounded-xl border border-[#F4C2D7] bg-white text-[#7A5466] transition-colors hover:border-[#E94E89] hover:bg-[#FFF0F5] hover:text-[#881337] sm:flex cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onConfirm}
              className="btn-gold-shimmer flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold tracking-wide sm:w-auto cursor-pointer"
            >
              <span>Confirm Reservation</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
