import type { PointerEvent } from 'react';

export function triggerLiquidTap(e: PointerEvent<HTMLElement>, hapticMs = 10): void {
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  const x = Math.round(e.clientX - rect.left);
  const y = Math.round(e.clientY - rect.top);
  el.style.setProperty('--tap-x', `${x}px`);
  el.style.setProperty('--tap-y', `${y}px`);
  el.classList.add('liquid-pressed');

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(hapticMs);
    } catch {
      // Ignore browsers that block vibration without gesture
    }
  }
}

export function releaseLiquidTap(e: PointerEvent<HTMLElement>): void {
  e.currentTarget.classList.remove('liquid-pressed');
}

export function liquidTapProps(hapticMs = 10) {
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => triggerLiquidTap(e, hapticMs),
    onPointerUp: (e: PointerEvent<HTMLElement>) => releaseLiquidTap(e),
    onPointerLeave: (e: PointerEvent<HTMLElement>) => releaseLiquidTap(e),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => releaseLiquidTap(e),
  };
}
