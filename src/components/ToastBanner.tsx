import { CheckCircle2, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  title: string;
  detail?: string;
}

interface ToastBannerProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[86px] left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-[416px] z-50"
    >
      <div className="flex items-start gap-3 px-4 py-3 rounded-2xl bg-[#181818]/95 dark:bg-[#F4F2EC]/95 backdrop-blur-md text-[#FAF9F6] dark:text-[#141413] shadow-xl border border-white/15 dark:border-black/10">
        <CheckCircle2
          className="w-5 h-5 text-[#F5B800] dark:text-[#3D6B52] shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-snug">{toast.title}</p>
          {toast.detail && (
            <p className="text-xs text-[#C8C4B8] dark:text-[#57544D] mt-0.5 leading-relaxed">
              {toast.detail}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="min-h-[36px] min-w-[36px] -mr-1.5 -mt-1 flex items-center justify-center rounded-lg text-[#9A968E] hover:text-[#FAF9F6] dark:hover:text-[#141413] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
