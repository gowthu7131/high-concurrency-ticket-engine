import {
  Activity,
  Calendar,
  Clock,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type { ConcurrencyMetrics, EventItem } from '../types/booking';
import { formatTimeAgo } from '../utils/format';

interface HeroHeaderProps {
  event: EventItem;
  metrics: ConcurrencyMetrics;
}

export function HeroHeader({ event, metrics }: HeroHeaderProps) {
  const renderStyledTitle = () => {
    if (event.accentWord && event.title.includes(event.accentWord)) {
      const [before, after] = event.title.split(event.accentWord);
      return (
        <>
          {before}
          <span className="text-gold-gradient italic">{event.accentWord}</span>
          {after}
        </>
      );
    }
    const words = event.title.split(' ');
    if (words.length <= 2) {
      return <span className="text-gold-gradient">{event.title}</span>;
    }
    const tail = words.slice(-2).join(' ');
    const head = words.slice(0, -2).join(' ');
    return (
      <>
        {head} <span className="text-gold-gradient italic">{tail}</span>
      </>
    );
  };

  return (
    <section className="relative mx-auto max-w-7xl px-4 pt-8 pb-6 sm:px-6 sm:pt-12 sm:pb-8 lg:px-8">
      {/* Ambient blush glow behind hero */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 -z-10 h-64 w-[min(92vw,780px)] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(252,228,236,0.95)_0%,rgba(255,240,245,0.55)_48%,transparent_76%)] blur-2xl"
      />

      <div className="flex flex-col items-center text-center">
        {/* Venue Badge */}
        <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-[#F4C2D7] bg-white/90 px-4 py-1.5 shadow-sm shadow-rose-100 backdrop-blur-md">
          <MapPin className="h-3.5 w-3.5 text-[#AD1457]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#881337]">
            {event.venue}
          </span>
          <span className="h-1 w-1 rounded-full bg-[#E94E89]/60" />
          <span className="text-[11px] font-medium tracking-[0.12em] text-[#7A5466]">
            {event.hall}
          </span>
        </div>

        {/* Event Title */}
        <h1 className="mt-5 max-w-4xl font-serif text-4xl font-medium leading-[1.08] tracking-tight text-[#2D1622] sm:text-5xl lg:text-[3.75rem]">
          {renderStyledTitle()}
        </h1>

        {/* Subtitle */}
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#7A5466] sm:text-[15px]">
          {event.subtitle}
        </p>

        {/* Live Date / Time / Gates Open / Duration Row */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs sm:gap-5 sm:text-[13px]">
          <div className="flex items-center gap-2 text-[#2D1622]">
            <Calendar className="h-4 w-4 text-[#AD1457]" />
            <span className="font-medium tabular-nums">{event.dateDisplay}</span>
          </div>
          <span className="hidden h-3.5 w-px bg-[#F4C2D7] sm:inline-block" />
          <div className="flex items-center gap-2 text-[#2D1622]">
            <Clock className="h-4 w-4 text-[#AD1457]" />
            <span className="font-medium tabular-nums">{event.timeDisplay}</span>
          </div>
          {event.gatesOpen && (
            <>
              <span className="hidden h-3.5 w-px bg-[#F4C2D7] sm:inline-block" />
              <div className="flex items-center gap-1.5 text-[#881337]">
                <span className="rounded-full border border-[#F4C2D7] bg-[#FFF0F5] px-2.5 py-0.5 text-[11px] font-medium">
                  Gates Open: {event.gatesOpen}
                </span>
              </div>
            </>
          )}
          {event.duration && (
            <>
              <span className="hidden h-3.5 w-px bg-[#F4C2D7] sm:inline-block" />
              <div className="flex items-center gap-2 text-[#7A5466]">
                <Sparkles className="h-3.5 w-3.5 text-[#E94E89]" />
                <span>{event.duration}</span>
              </div>
            </>
          )}
        </div>

        {/* Ornamental divider */}
        <div className="mt-7 flex w-full max-w-lg items-center gap-3" aria-hidden="true">
          <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#F48FB1]" />
          <div className="h-1.5 w-1.5 rotate-45 border border-[#AD1457] bg-[#FCE4EC]" />
          <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#F48FB1]" />
        </div>

        {/* Glassmorphism Availability Summary Strip */}
        <div className="glass-royal mt-6 grid w-full max-w-3xl grid-cols-2 items-center gap-x-4 gap-y-3 rounded-2xl px-4 py-3.5 shadow-sm shadow-rose-100 sm:grid-cols-4 sm:gap-y-0 sm:px-6">
          <div className="flex items-center justify-center gap-2.5 sm:justify-start">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div className="text-left">
              <div className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#7A5466]">
                Available
              </div>
              <div className="text-sm font-semibold tabular-nums text-[#2D1622]">
                {metrics.availableCount}{' '}
                <span className="text-xs font-normal text-[#7A5466]">seats</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-center gap-2.5 sm:justify-start">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-orange-200 bg-[#FFF3E0] text-[#E65100]">
              <Lock className="h-4 w-4" />
            </span>
            <div className="text-left">
              <div className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#7A5466]">
                Held Seats
              </div>
              <div className="text-sm font-semibold tabular-nums text-[#E65100]">
                {metrics.totalLocksHeld}{' '}
                <span className="text-xs font-normal text-[#7A5466]">active</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-center gap-2.5 sm:justify-start">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#F4C2D7] bg-[#FFF0F5] text-[#AD1457]">
              <Users className="h-4 w-4" />
            </span>
            <div className="text-left">
              <div className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#7A5466]">
                Viewing
              </div>
              <div className="text-sm font-semibold tabular-nums text-[#2D1622]">
                {metrics.activeViewers}{' '}
                <span className="text-xs font-normal text-[#7A5466]">guests</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-center gap-2.5 sm:justify-start">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50/70 text-emerald-700">
              <Activity className="h-4 w-4" />
            </span>
            <div className="text-left">
              <div className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#7A5466]">
                Availability
              </div>
              <div className="text-xs font-semibold tabular-nums text-[#2D1622]">
                Live
                <span className="ml-1.5 text-[10px] font-medium text-emerald-700">
                  {formatTimeAgo(metrics.lastSyncedAt)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
