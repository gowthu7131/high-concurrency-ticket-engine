import { useMemo, useState } from 'react';
import { Crown, Lock, Loader2, Sparkles } from 'lucide-react';
import type { Seat, SeatTier } from '../types/booking';
import { formatCountdown, formatCurrency } from '../utils/format';

interface AuditoriumSeatMapProps {
  seats: Seat[];
  selectedSeatId: string | null;
  lockingSeatId: string | null;
  isLoading?: boolean;
  onSelectSeat: (seat: Seat) => void;
  tickNow: number;
}

const DEFAULT_TIER_LABELS: Record<SeatTier, string> = {
  VIP: 'VIP Royal Boxes',
  PREMIUM: 'Premium Lounge',
  CLASSIC: 'Classic Gallery',
};

const ROW_ORDER = ['A', 'B', 'C', 'D', 'E'] as const;

const ROW_CURVE_CONFIG: Record<
  string,
  {
    arcDepth: number;
    maxAngle: number;
    gapClass: string;
    aisleAfter: number | null;
  }
> = {
  A: { arcDepth: 28, maxAngle: 12, gapClass: 'gap-3.5 sm:gap-5', aisleAfter: 3 },
  B: { arcDepth: 26, maxAngle: 11, gapClass: 'gap-2.5 sm:gap-3.5', aisleAfter: 4 },
  C: { arcDepth: 24, maxAngle: 10.5, gapClass: 'gap-2 sm:gap-3', aisleAfter: 5 },
  D: { arcDepth: 20, maxAngle: 9, gapClass: 'gap-2 sm:gap-2.5', aisleAfter: 5 },
  E: { arcDepth: 16, maxAngle: 8, gapClass: 'gap-2 sm:gap-2.5', aisleAfter: 5 },
};

export function AuditoriumSeatMap({
  seats,
  selectedSeatId,
  lockingSeatId,
  isLoading = false,
  onSelectSeat,
  tickNow,
}: AuditoriumSeatMapProps) {
  const [hoveredSeat, setHoveredSeat] = useState<Seat | null>(null);
  const [activeTierFilter, setActiveTierFilter] = useState<SeatTier | 'ALL'>('ALL');

  const tierInfo = useMemo(() => {
    const map: Record<SeatTier, { label: string; priceRange: string }> = {
      VIP: { label: DEFAULT_TIER_LABELS.VIP, priceRange: '' },
      PREMIUM: { label: DEFAULT_TIER_LABELS.PREMIUM, priceRange: '' },
      CLASSIC: { label: DEFAULT_TIER_LABELS.CLASSIC, priceRange: '' },
    };

    for (const tier of ['VIP', 'PREMIUM', 'CLASSIC'] as const) {
      const tierSeats = seats.filter((s) => s.tier === tier);
      if (tierSeats.length === 0) continue;
      const prices = tierSeats.map((s) => s.price);
      const min = Math.min(...prices);
      const max = Math.max(...prices);
      map[tier] = {
        label: tierSeats[0].tierLabel || DEFAULT_TIER_LABELS[tier],
        priceRange:
          min === max
            ? formatCurrency(min)
            : `${formatCurrency(min)} – ${formatCurrency(max)}`,
      };
    }
    return map;
  }, [seats]);

  const rows = useMemo(() => {
    const grouped = new Map<string, Seat[]>();
    for (const s of seats) {
      const r = s.row.toUpperCase();
      if (!grouped.has(r)) grouped.set(r, []);
      grouped.get(r)!.push(s);
    }
    const sortedKeys = Array.from(grouped.keys()).sort((a, b) => {
      const ia = ROW_ORDER.indexOf(a as (typeof ROW_ORDER)[number]);
      const ib = ROW_ORDER.indexOf(b as (typeof ROW_ORDER)[number]);
      if (ia !== -1 && ib !== -1) return ia - ib;
      return a.localeCompare(b);
    });
    return sortedKeys.map((rowKey) => ({
      row: rowKey,
      seats: grouped.get(rowKey)!.sort((a, b) => a.number - b.number),
      tier: grouped.get(rowKey)![0]?.tier ?? 'CLASSIC',
    }));
  }, [seats]);

  const getLockSecondsLeft = (seat: Seat): number | null => {
    if (!seat.lockExpiresAt) return null;
    const diff = Math.ceil((new Date(seat.lockExpiresAt).getTime() - tickNow) / 1000);
    return diff > 0 ? diff : 0;
  };

  return (
    <section className="mx-auto max-w-6xl px-3 pb-28 sm:px-6 lg:px-8">
      <div className="glass-royal relative overflow-hidden rounded-[2rem] border-[#F4C2D7] bg-white px-3 pt-8 pb-8 shadow-xl shadow-rose-100/80 sm:px-8 sm:pt-10 sm:pb-11">
        {/* Corner royal filigree accents */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-4 left-4 h-7 w-7 border-t border-l border-[#AD1457]/35 rounded-tl-md"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-4 right-4 h-7 w-7 border-t border-r border-[#AD1457]/35 rounded-tr-md"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-4 left-4 h-7 w-7 border-b border-l border-[#AD1457]/35 rounded-bl-md"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-4 right-4 h-7 w-7 border-b border-r border-[#AD1457]/35 rounded-br-md"
        />

        {/* Ambient stage blush light cone */}
        <div
          aria-hidden="true"
          className="stage-glow pointer-events-none absolute top-6 left-1/2 h-[340px] w-[min(96%,860px)] -translate-x-1/2 bg-[radial-gradient(ellipse_55%_48%_at_50%_0%,rgba(252,228,236,0.95)_0%,rgba(255,240,245,0.65)_42%,transparent_74%)]"
        />

        {/* Header Row: Tier Filter Pills */}
        <div className="relative z-10 mb-6 flex flex-col items-center justify-between gap-3 sm:mb-8 sm:flex-row">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#E94E89]" />
            <h2 className="font-serif text-lg font-medium tracking-wide text-[#881337] sm:text-xl">
              Select Your Vantage Point
            </h2>
          </div>

          <div
            role="group"
            aria-label="Filter seating tier"
            className="flex flex-wrap items-center justify-center gap-1.5"
          >
            {(
              [
                { id: 'ALL', label: 'All Tiers' },
                { id: 'VIP', label: 'VIP Royal (A)' },
                { id: 'PREMIUM', label: 'Premium (B–C)' },
                { id: 'CLASSIC', label: 'Classic (D–E)' },
              ] as const
            ).map((opt) => {
              const active = activeTierFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setActiveTierFilter(opt.id)}
                  className={`rounded-full px-3 py-1 text-[11px] font-medium transition-all duration-200 cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-[#E94E89] to-[#F48FB1] text-white shadow-sm shadow-rose-200'
                      : 'border border-[#F4C2D7] bg-white text-[#7A5466] hover:border-[#E94E89] hover:bg-[#FFF0F5] hover:text-[#881337]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Luminous Curved Stage Arc */}
        <div className="pointer-events-none relative z-10 mx-auto mb-8 max-w-2xl px-4 sm:mb-11">
          <svg
            viewBox="0 0 640 96"
            className="mx-auto w-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="stageArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(233,78,137,0)" />
                <stop offset="22%" stopColor="rgba(244,143,177,0.75)" />
                <stop offset="50%" stopColor="#AD1457" />
                <stop offset="78%" stopColor="rgba(244,143,177,0.75)" />
                <stop offset="100%" stopColor="rgba(233,78,137,0)" />
              </linearGradient>
              <linearGradient id="stageRayGrad" x1="50%" y1="0%" x2="50%" y2="100%">
                <stop offset="0%" stopColor="rgba(252,228,236,0.75)" />
                <stop offset="100%" stopColor="rgba(255,240,245,0)" />
              </linearGradient>
              <filter id="stageGlowFilter" x="-20%" y="-80%" width="140%" height="260%">
                <feGaussianBlur stdDeviation="4" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Subtle blush light rays fanning onto seats */}
            <path d="M 120 58 L 28 190 L 210 190 Z" fill="url(#stageRayGrad)" opacity="0.55" />
            <path d="M 240 28 L 195 210 L 445 210 L 400 28 Z" fill="url(#stageRayGrad)" opacity="0.7" />
            <path d="M 520 58 L 430 190 L 612 190 Z" fill="url(#stageRayGrad)" opacity="0.55" />

            {/* Soft blush recessed stage halo */}
            <path
              d="M 48 68 Q 320 2 592 68"
              fill="none"
              stroke="rgba(252,228,236,0.9)"
              strokeWidth="12"
              strokeLinecap="round"
            />

            {/* Primary deep rose proscenium arc */}
            <path
              d="M 48 68 Q 320 2 592 68"
              fill="none"
              stroke="url(#stageArcGrad)"
              strokeWidth="3"
              strokeLinecap="round"
              filter="url(#stageGlowFilter)"
            />

            {/* Secondary crisp inner rim */}
            <path
              d="M 96 76 Q 320 24 544 76"
              fill="none"
              stroke="rgba(173,20,87,0.22)"
              strokeWidth="1"
              strokeDasharray="4 6"
            />
          </svg>

          <div className="-mt-7 text-center sm:-mt-8">
            <span className="inline-block font-sans text-[11px] font-semibold uppercase tracking-[0.58em] text-[#881337]">
              Stage
            </span>
            <p className="mt-1 text-[10px] uppercase tracking-[0.22em] text-[#7A5466]">
              Grand Proscenium · Acoustic Focus
            </p>
          </div>
        </div>

        {/* Horizontally scrollable curved seating container on mobile */}
        <div className="relative z-10 -mt-20 overflow-x-auto pb-8 pt-24 no-scrollbar">
          {isLoading ? (
            <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 py-12">
              <Loader2 className="h-7 w-7 animate-spin text-[#E94E89]" />
              <p className="text-xs font-medium text-[#7A5466]">
                Loading live seating chart…
              </p>
            </div>
          ) : rows.length === 0 ? (
            <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 py-12 text-center">
              <p className="font-serif text-lg text-[#881337]">No seats available for this event</p>
              <p className="text-xs text-[#7A5466]">Please check back shortly or choose another event.</p>
            </div>
          ) : (
          <div className="mx-auto flex min-w-[640px] flex-col items-center gap-6 sm:min-w-[700px] sm:gap-7">
            {rows.map((rowGroup, rowIndex) => {
              const curve = ROW_CURVE_CONFIG[rowGroup.row] ?? ROW_CURVE_CONFIG.D;
              const total = rowGroup.seats.length;
              const mid = (total - 1) / 2;
              const isRowDimmed = activeTierFilter !== 'ALL' && activeTierFilter !== rowGroup.tier;
              const showTierBanner =
                rowIndex === 0 || rows[rowIndex - 1]?.tier !== rowGroup.tier;

              return (
                <div
                  key={rowGroup.row}
                  className={`w-full transition-opacity duration-300 ${
                    isRowDimmed ? 'opacity-25' : 'opacity-100'
                  }`}
                >
                  {/* Subtle Tier Divider Label */}
                  {showTierBanner && (
                    <div className="mb-3 flex items-center justify-center gap-3">
                      <div className="h-px w-12 bg-gradient-to-r from-transparent to-[#F48FB1] sm:w-24" />
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.28em] text-[#881337]">
                        {rowGroup.tier === 'VIP' && <Crown className="h-3 w-3 text-[#AD1457]" />}
                        {tierInfo[rowGroup.tier].label}
                        {tierInfo[rowGroup.tier].priceRange && (
                          <span className="font-normal tracking-[0.12em] text-[#7A5466]">
                            · {tierInfo[rowGroup.tier].priceRange}
                          </span>
                        )}
                      </span>
                      <div className="h-px w-12 bg-gradient-to-l from-transparent to-[#F48FB1] sm:w-24" />
                    </div>
                  )}

                  {/* Row with Flanking Labels + Curved Arc Seats */}
                  <div className="flex items-center justify-center gap-3 sm:gap-5">
                    <span className="w-5 shrink-0 text-center font-serif text-sm font-semibold text-[#881337]">
                      {rowGroup.row}
                    </span>

                    <div className={`flex items-start justify-center ${curve.gapClass}`}>
                      {rowGroup.seats.map((seat, idx) => {
                        const norm = mid === 0 ? 0 : (idx - mid) / mid; // -1 .. 1
                        // Bowl curve: center seats dip gently lower away from curved stage, outer seats lift
                        const translateY = Math.round((1 - norm * norm) * curve.arcDepth);
                        const rotateDeg = Number((-norm * curve.maxAngle).toFixed(2));

                        const isSelected = seat.id === selectedSeatId || seat.status === 'SELECTED';
                        const isLocked = seat.status === 'LOCKED' && !isSelected;
                        const isBooked = seat.status === 'BOOKED';
                        const isLocking = seat.id === lockingSeatId;
                        const isVip = seat.tier === 'VIP';
                        const isHovered = hoveredSeat?.id === seat.id;
                        const lockLeft = isLocked ? getLockSecondsLeft(seat) : null;

                        const showAisleGap = curve.aisleAfter !== null && idx === curve.aisleAfter;

                        return (
                          <div
                            key={seat.id}
                            className={`relative ${showAisleGap ? 'ml-6 sm:ml-10' : ''}`}
                            style={{
                              transform: `translateY(${translateY}px)`,
                              zIndex: isHovered ? 30 : isSelected ? 20 : 1,
                            }}
                          >
                            {/* Floating Tooltip on Hover */}
                            {isHovered && (
                              <div
                                role="tooltip"
                                className="pointer-events-none absolute bottom-full left-1/2 mb-2.5 w-40 -translate-x-1/2 rounded-xl border border-[#F4C2D7] bg-white px-3 py-2 text-center shadow-lg shadow-rose-100 animate-fade-in-up"
                              >
                                <div className="flex items-center justify-center gap-1.5">
                                  {isVip && <Crown className="h-3 w-3 text-[#AD1457]" />}
                                  <span className="text-xs font-bold tabular-nums text-[#2D1622]">
                                    Seat {seat.label}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-[#AD1457]">
                                  {seat.tierLabel}
                                </div>
                                <div className="mt-1 flex items-center justify-center gap-1.5 text-xs">
                                  {isBooked ? (
                                    <span className="text-[#B8A1AC]">Already Reserved</span>
                                  ) : isLocked ? (
                                    <span className="font-medium tabular-nums text-[#E65100]">
                                      Held · {lockLeft !== null ? formatCountdown(lockLeft) : 'Reserved'}
                                    </span>
                                  ) : isSelected ? (
                                    <span className="font-semibold text-[#D81B60]">
                                      Held by you · {formatCurrency(seat.price)}
                                    </span>
                                  ) : (
                                    <span className="font-semibold tabular-nums text-[#881337]">
                                      {formatCurrency(seat.price)}
                                    </span>
                                  )}
                                </div>
                                {/* Tooltip pointer */}
                                <span
                                  aria-hidden="true"
                                  className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 border-r border-b border-[#F4C2D7] bg-white"
                                />
                              </div>
                            )}

                            <button
                              type="button"
                              disabled={isBooked || isLocked || isLocking}
                              onClick={() => onSelectSeat(seat)}
                              onMouseEnter={() => setHoveredSeat(seat)}
                              onMouseLeave={() => setHoveredSeat(null)}
                              onFocus={() => setHoveredSeat(seat)}
                              onBlur={() => setHoveredSeat(null)}
                              aria-label={`Seat ${seat.label}, ${seat.tierLabel}, ${formatCurrency(seat.price)}, ${
                                isSelected
                                  ? 'selected by you'
                                  : isLocked
                                    ? 'held by another guest'
                                    : isBooked
                                      ? 'already booked'
                                      : 'available'
                              }`}
                              style={{
                                transform: isHovered && !isBooked && !isLocked
                                  ? `rotate(${rotateDeg}deg) translateY(-4px) scale(1.07)`
                                  : `rotate(${rotateDeg}deg)`,
                              }}
                              className={[
                                'group relative flex flex-col items-center justify-center transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E94E89]',
                                isVip
                                  ? 'h-12 w-14 rounded-t-2xl rounded-b-lg sm:h-[54px] sm:w-[66px]'
                                  : 'h-10 w-10 rounded-t-xl rounded-b-md sm:h-11 sm:w-11',
                                isSelected
                                  ? 'seat-selected-gold cursor-pointer font-bold'
                                  : isBooked
                                    ? 'seat-booked cursor-not-allowed'
                                    : isLocked
                                      ? 'seat-locked-pulse cursor-not-allowed border text-[#E65100]'
                                      : isVip
                                        ? 'cursor-pointer border-[1.5px] border-[#AD1457] bg-[#FFF0F5] text-[#881337] shadow-sm shadow-rose-100 hover:border-[#881337] hover:bg-[#FCE4EC] hover:shadow-md hover:shadow-rose-200/70'
                                        : 'cursor-pointer border border-[#F48FB1] bg-white text-[#2D1622] shadow-sm shadow-rose-50 hover:border-[#E94E89] hover:bg-[#FFF0F5] hover:text-[#881337] hover:shadow-md hover:shadow-rose-100',
                              ].join(' ')}
                            >
                              {/* Small seat armrest / backrest detail */}
                              {!isSelected && !isBooked && !isLocked && (
                                <span
                                  aria-hidden="true"
                                  className={`pointer-events-none absolute top-1 inset-x-1.5 h-px rounded-full ${
                                    isVip ? 'bg-[#AD1457]/35' : 'bg-[#F4C2D7]'
                                  }`}
                                />
                              )}

                              {isLocking ? (
                                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#FCE4EC] border-t-[#E94E89]" />
                              ) : isLocked ? (
                                <>
                                  <Lock className="h-3 w-3 text-[#E65100]" />
                                  <span className="mt-0.5 text-[9px] font-semibold tabular-nums leading-none text-[#E65100]">
                                    {seat.label}
                                  </span>
                                </>
                              ) : (
                                <>
                                  {isVip && (
                                    <Crown
                                      className={`mb-0.5 h-2.5 w-2.5 ${
                                        isSelected ? 'text-white' : 'text-[#AD1457]'
                                      }`}
                                    />
                                  )}
                                  <span
                                    className={`font-sans tabular-nums leading-none ${
                                      isVip ? 'text-[11px] font-semibold' : 'text-[10px] font-medium'
                                    }`}
                                  >
                                    {seat.label}
                                  </span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <span className="w-5 shrink-0 text-center font-serif text-sm font-semibold text-[#881337]">
                      {rowGroup.row}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>

        {/* Mobile scroll hint */}
        <p className="mt-1 text-center text-[10px] uppercase tracking-[0.22em] text-[#7A5466] sm:hidden">
          Swipe horizontally to explore the full arc
        </p>

        {/* Bottom Legend */}
        <div className="mt-7 border-t border-[#F4C2D7] pt-5">
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-xs font-medium text-[#2D1622]">
            <div className="flex items-center gap-2">
              <span className="h-4 w-4 rounded-t-md rounded-b-sm border border-[#F48FB1] bg-white" />
              <span>Available</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-4 w-5 rounded-t-md rounded-b-sm border-[1.5px] border-[#AD1457] bg-[#FFF0F5]" />
              <span>VIP Royal Box</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="seat-locked-pulse flex h-4 w-4 items-center justify-center rounded-t-md rounded-b-sm border text-[#E65100]">
                <Lock className="h-2.5 w-2.5" />
              </span>
              <span>Held by Guest</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="seat-selected-gold h-4 w-4 rounded-t-md rounded-b-sm" />
              <span>Selected (By You)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="seat-booked h-4 w-4 rounded-t-md rounded-b-sm" />
              <span>Booked</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
