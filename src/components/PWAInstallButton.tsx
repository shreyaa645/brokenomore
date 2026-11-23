import { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1E1E1E] hover:bg-[#33302C] text-[#FAF8F5] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
      >
        <Download className="w-4 h-4 text-[#D96B43]" aria-hidden="true" />
        <span>Install BrokeNoMore App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F2EDE4] hover:bg-[#EAE2D4] border border-[#E5DEC9] text-[#1E1E1E] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Smartphone className="w-4 h-4 text-[#D96B43]" aria-hidden="true" />
          <span>Install on iPhone / iPad</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1E1E1E]/50 p-4"
          >
            <div className="w-full max-w-sm rounded-3xl bg-[#FAF8F5] border border-[#E5DEC9] p-5 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 id="ios-install-title" className="font-display text-base font-bold text-[#1E1E1E]">
                  Add BrokeNoMore to Home Screen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#5C5852] hover:bg-[#F2EDE4]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="text-xs text-[#5C5852] space-y-2 list-decimal pl-4 leading-relaxed">
                <li>
                  Tap the <strong className="text-[#1E1E1E]">Share</strong> icon in your Safari toolbar.
                </li>
                <li>
                  Scroll down and tap <strong className="text-[#1E1E1E]">Add to Home Screen</strong>.
                </li>
                <li>
                  Launch BrokeNoMore anytime and share GPay/Blinkit receipts straight into it.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full h-11 rounded-xl bg-[#1E1E1E] text-[#FAF8F5] text-xs font-semibold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="px-4 py-2 bg-[#FBF3E4] border-b border-[#E9D3A9] text-[#8F5B14] text-xs font-medium flex items-center justify-center gap-2"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Offline Mode — Local cards &amp; history stay ready</span>
    </div>
  );
}
