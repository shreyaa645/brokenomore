import { CheckCircle2, RotateCcw, X } from 'lucide-react';
import { liquidTapProps } from '../utils/liquidGlass';

export interface ToastMessage {
  id: string;
  title: string;
  detail?: string;
  undoLabel?: string;
  onUndo?: () => void;
  durationMs?: number;
}

interface ToastBannerProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  if (!toast) return null;

  const durationMs = toast.durationMs ?? (toast.onUndo ? 5000 : 4400);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[104px] left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-[416px] z-50"
    >
      <div className="relative overflow-hidden flex items-center gap-2.5 px-4 py-3 rounded-3xl bg-[#2A1B28]/95 dark:bg-[#F7F3EF]/95 backdrop-blur-md text-[#FAF8F5] dark:text-[#1A121A] shadow-xl border border-white/15 dark:border-[#E6E1D8]">
        <CheckCircle2
          className="w-5 h-5 text-[#93C572] dark:text-[#58784C] shrink-0"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-snug">{toast.title}</p>
          {toast.detail && (
            <p className="text-xs text-[#C8C2BC] dark:text-[#70656F] mt-0.5 leading-relaxed">
              {toast.detail}
            </p>
          )}
        </div>

        {toast.onUndo && (
          <button
            type="button"
            data-testid="toast-undo-btn"
            onClick={toast.onUndo}
            {...liquidTapProps(12)}
            className="liquid-touch shrink-0 h-8 px-3 rounded-full bg-white/18 dark:bg-[#2A1B28]/12 border border-white/28 dark:border-[#2A1B28]/25 text-xs font-semibold text-[#FAF8F5] dark:text-[#1A121A] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>{toast.undoLabel ?? 'Undo'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="min-h-[34px] min-w-[34px] -mr-1.5 flex items-center justify-center rounded-full text-[#A3A79C] hover:text-[#FAF8F5] dark:hover:text-[#1A121A] transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>

        {toast.onUndo && (
          <span
            key={toast.id}
            aria-hidden="true"
            style={{ ['--toast-duration' as string]: `${durationMs}ms` }}
            className="toast-countdown-bar absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#93C572] dark:bg-[#E57A44]"
          />
        )}
      </div>
    </div>
  );
}
