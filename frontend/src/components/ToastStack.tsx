import { AlertTriangle, CheckCircle2, Lock, Sparkles, X } from 'lucide-react';
import type { ToastNotice } from '../types/booking';

interface ToastStackProps {
  toasts: ToastNotice[];
  onDismiss: (id: string) => void;
}

const TONE_STYLES: Record<
  ToastNotice['tone'],
  { border: string; iconBg: string; icon: typeof Sparkles }
> = {
  gold: {
    border: 'border-[#F4C2D7]',
    iconBg: 'bg-[#FFF0F5] text-[#E94E89]',
    icon: Sparkles,
  },
  emerald: {
    border: 'border-emerald-200',
    iconBg: 'bg-emerald-50 text-emerald-700',
    icon: CheckCircle2,
  },
  amber: {
    border: 'border-orange-200',
    iconBg: 'bg-[#FFF3E0] text-[#E65100]',
    icon: Lock,
  },
  rose: {
    border: 'border-rose-300',
    iconBg: 'bg-rose-50 text-[#AD1457]',
    icon: AlertTriangle,
  },
};

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed top-20 right-4 z-50 flex w-[min(92vw,340px)] flex-col gap-2.5 sm:right-6"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const style = TONE_STYLES[toast.tone];
        const Icon = style.icon;
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border ${style.border} bg-white/95 px-3.5 py-3 shadow-lg shadow-rose-100/90 backdrop-blur-md animate-fade-in-up`}
          >
            <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${style.iconBg}`}>
              <Icon className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#2D1622]">{toast.title}</div>
              {toast.detail && (
                <div className="mt-0.5 text-[11px] leading-snug text-[#7A5466]">
                  {toast.detail}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="text-[#7A5466]/70 transition-colors hover:text-[#881337] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
