import { RefreshCw } from 'lucide-react';
import type { ConcurrencyMetrics, EventItem } from '../types/booking';
import { formatTimeAgo } from '../utils/format';

interface NavbarProps {
  events: EventItem[];
  selectedEventId: string | number | null;
  onSelectEvent: (eventId: string | number) => void;
  metrics: ConcurrencyMetrics;
  isSyncing: boolean;
  onRefresh: () => void;
}

export function Navbar({
  events,
  selectedEventId,
  onSelectEvent,
  metrics,
  isSyncing,
  onRefresh,
}: NavbarProps) {

  return (
    <header className="sticky top-0 z-30 border-b border-[#F4C2D7] bg-[#FFFDFE]/88 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Brand Crest */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#F4C2D7] bg-gradient-to-br from-[#FFF0F5] to-[#FCE4EC] shadow-sm shadow-rose-100">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-5 w-5 text-[#881337]"
              aria-hidden="true"
            >
              <path
                d="M4 17.5V9.5L8.2 12.8L12 6.5L15.8 12.8L20 9.5V17.5H4Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <path
                d="M5.5 20H18.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div className="leading-tight">
            <div className="font-serif text-lg font-semibold tracking-[0.14em] text-[#881337]">
              AURELIA
            </div>
            <div className="text-[10px] font-medium uppercase tracking-[0.26em] text-[#AD1457]/80">
              Royal Reserve
            </div>
          </div>
        </div>

        {/* Event Switcher (Desktop/Tablet) */}
        {events.length > 1 && (
          <nav
            aria-label="Event selector"
            className="hidden items-center gap-1 rounded-full border border-[#F4C2D7] bg-white p-1 shadow-sm shadow-rose-100 md:flex"
          >
            {events.map((evt) => {
              const active = String(evt.id) === String(selectedEventId);
              return (
                <button
                  key={String(evt.id)}
                  type="button"
                  onClick={() => onSelectEvent(evt.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-all duration-200 cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-[#E94E89] to-[#F48FB1] text-white shadow-sm shadow-rose-200'
                      : 'text-[#7A5466] hover:bg-[#FFF0F5] hover:text-[#881337]'
                  }`}
                >
                  {evt.title}
                </button>
              );
            })}
          </nav>
        )}

        {/* Live Availability Status Pill */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            title={`Refresh seat availability · Updated ${formatTimeAgo(metrics.lastSyncedAt)}`}
            className={`group flex items-center gap-2.5 rounded-full border bg-white px-3 py-1.5 text-xs shadow-sm shadow-rose-100 transition-all cursor-pointer ${
              metrics.mode === 'error'
                ? 'border-orange-200 hover:border-orange-300 hover:bg-[#FFF3E0]/50'
                : 'border-emerald-200 hover:border-emerald-300 hover:bg-emerald-50/40'
            }`}
          >
            <span className="relative flex h-2 w-2">
              <span
                className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-70 ${
                  metrics.mode === 'error' ? 'bg-[#E65100]' : 'bg-emerald-500'
                }`}
              />
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${
                  metrics.mode === 'error' ? 'bg-[#E65100]' : 'bg-emerald-500'
                }`}
              />
            </span>
            <span className="hidden font-medium text-[#2D1622] sm:inline">
              {metrics.mode === 'error' ? 'Reconnecting' : 'Live Availability'}
            </span>
            <span className="font-medium text-[#2D1622] sm:hidden">
              {metrics.mode === 'error' ? 'Retry' : 'Live'}
            </span>
            <RefreshCw
              className={`h-3 w-3 text-[#AD1457]/75 transition-transform duration-500 ${
                isSyncing ? 'animate-spin' : 'group-hover:rotate-90'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Mobile Event Switcher */}
      {events.length > 1 && (
        <div className="flex gap-2 overflow-x-auto border-t border-[#F4C2D7]/70 px-4 py-2 no-scrollbar md:hidden">
          {events.map((evt) => {
            const active = String(evt.id) === String(selectedEventId);
            return (
              <button
                key={String(evt.id)}
                type="button"
                onClick={() => onSelectEvent(evt.id)}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#E94E89] to-[#F48FB1] text-white shadow-sm shadow-rose-200'
                    : 'border border-[#F4C2D7] bg-white text-[#7A5466]'
                }`}
              >
                {evt.title}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
