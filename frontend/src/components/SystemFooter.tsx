import { Clock, ShieldCheck, Ticket } from 'lucide-react';

export function SystemFooter() {
  return (
    <footer className="border-t border-[#F4C2D7] bg-[#FFF0F5]/65 py-9">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex items-start gap-3 rounded-xl border border-[#F4C2D7] bg-white p-4 shadow-sm shadow-rose-100">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#F4C2D7] bg-[#FFF0F5] text-[#AD1457]">
              <Clock className="h-4 w-4" />
            </span>
            <div>
              <div className="text-xs font-semibold text-[#2D1622]">
                5-Minute Priority Hold
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#7A5466]">
                Selected seats are temporarily reserved for you while you complete your booking.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-[#F4C2D7] bg-white p-4 shadow-sm shadow-rose-100">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div>
              <div className="text-xs font-semibold text-[#2D1622]">
                Secure, Double-Booking-Free Checkout
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#7A5466]">
                Every reservation is protected against duplicate charges and booking conflicts.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-[#F4C2D7] bg-white p-4 shadow-sm shadow-rose-100">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#F4C2D7] bg-[#FCE4EC]/70 text-[#881337]">
              <Ticket className="h-4 w-4" />
            </span>
            <div>
              <div className="text-xs font-semibold text-[#2D1622]">
                Instant Digital Pass
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#7A5466]">
                Receive your confirmed royal auditorium ticket immediately upon completion.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col items-center justify-between gap-2 text-[11px] text-[#7A5466] sm:flex-row">
          <span className="font-serif font-medium tracking-[0.14em] text-[#881337]">
            AURELIA · ROYAL RESERVE
          </span>
          <span>© 2026 Aurelia Royal Reserve. All rights reserved.</span>
        </div>
      </div>
    </footer>
  );
}
