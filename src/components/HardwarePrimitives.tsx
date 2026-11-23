import { useEffect, useRef, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { formatINR } from '../utils/finance';
import type { ThemeMode } from '../hooks/useTheme';

interface AnimatedINRProps {
  value: number;
  className?: string;
  testId?: string;
}

/**
 * Smoothly animates INR currency transitions with tabular numerals.
 * Falls back immediately when prefers-reduced-motion is active.
 */
export function AnimatedINR({ value, className = '', testId }: AnimatedINRProps) {
  const [displayValue, setDisplayValue] = useState(value);
  const previousRef = useRef(value);

  useEffect(() => {
    const from = previousRef.current;
    const to = value;
    if (from === to) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      previousRef.current = to;
      setDisplayValue(to);
      return;
    }

    const duration = 380;
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Ease-out cubic matching Braun settling curve
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(from + (to - from) * eased);
      setDisplayValue(next);

      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        previousRef.current = to;
        setDisplayValue(to);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frameId);
      previousRef.current = to;
    };
  }, [value]);

  return (
    <span data-testid={testId} className={`tabular-nums ${className}`}>
      {formatINR(displayValue)}
    </span>
  );
}

interface SegmentedDotBarProps {
  percent: number;
  segments?: number;
  tone?: 'sage' | 'amber' | 'danger' | 'ink';
  size?: 'sm' | 'md';
  label: string;
}

/**
 * Braun-inspired segmented dot-matrix hardware gauge that lights up segment-by-segment.
 */
export function SegmentedDotBar({
  percent,
  segments = 20,
  tone = 'amber',
  size = 'md',
  label,
}: SegmentedDotBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const activeCount = clamped === 0 ? 0 : Math.max(1, Math.round((clamped / 100) * segments));

  const activeColor =
    tone === 'sage'
      ? 'bg-[var(--hw-sage)]'
      : tone === 'danger'
        ? 'bg-[var(--hw-orange)]'
        : tone === 'ink'
          ? 'bg-[var(--hw-ink)]'
          : 'bg-[var(--hw-amber)]';

  const heightClass = size === 'sm' ? 'h-1.5' : 'h-2.5';

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className="flex items-center gap-[3px] w-full"
    >
      {Array.from({ length: segments }).map((_, index) => {
        const isLit = index < activeCount;
        return (
          <span
            key={index}
            style={{
              transitionDelay: `${Math.min(index * 12, 180)}ms`,
            }}
            className={`flex-1 ${heightClass} rounded-[3px] transition-all duration-300 ${
              isLit
                ? `${activeColor} opacity-100`
                : 'bg-[var(--hw-border)] opacity-60 dark:opacity-75'
            }`}
          />
        );
      })}
    </div>
  );
}

interface ThemeHardwareSwitchProps {
  theme: ThemeMode;
  onToggle: () => void;
}

/**
 * Physical Braun-style mechanical slide/rocker toggle switch for Light & Dark Mode.
 */
export function ThemeHardwareSwitch({ theme, onToggle }: ThemeHardwareSwitchProps) {
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
      onClick={onToggle}
      data-testid="theme-hardware-toggle"
      className="relative inline-flex items-center w-[54px] h-[30px] p-[3px] rounded-full bg-[var(--hw-surface-alt)] border border-[var(--hw-border-strong)] shadow-[inset_0_1px_3px_rgba(0,0,0,0.14)] dark:shadow-[inset_0_2px_4px_rgba(0,0,0,0.5)] transition-colors duration-300 cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F5B800]"
    >
      <span className="w-full flex items-center justify-between px-1 pointer-events-none">
        <Sun
          className={`w-3 h-3 transition-opacity duration-200 ${
            isDark ? 'text-[var(--hw-ink-subtle)] opacity-60' : 'text-[#8A5D00] opacity-0'
          }`}
          aria-hidden="true"
        />
        <Moon
          className={`w-3 h-3 transition-opacity duration-200 ${
            isDark ? 'text-[#F5B800] opacity-0' : 'text-[var(--hw-ink-muted)] opacity-65'
          }`}
          aria-hidden="true"
        />
      </span>
      <span
        aria-hidden="true"
        className={`absolute left-[3px] top-[3px] w-[22px] h-[22px] rounded-full flex items-center justify-center transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[0_1px_3px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.65)] ${
          isDark
            ? 'translate-x-[24px] bg-[#F5B800] text-[#141413]'
            : 'translate-x-0 bg-[#FAF9F6] text-[#181818]'
        }`}
      >
        {isDark ? (
          <Moon className="w-3 h-3 stroke-[2.25]" />
        ) : (
          <Sun className="w-3 h-3 stroke-[2.25]" />
        )}
      </span>
    </button>
  );
}

interface MechanicalNeedImpulseToggleProps {
  isImpulse: boolean;
  onChange: (next: boolean) => void;
  id?: string;
}

/**
 * Interactive mechanical toggle pill for Need vs. Impulse with spring thumb physics.
 */
export function MechanicalNeedImpulseToggle({
  isImpulse,
  onChange,
  id,
}: MechanicalNeedImpulseToggleProps) {
  return (
    <div
      id={id}
      role="group"
      aria-label="Spend type: Need or Impulse"
      className="relative grid grid-cols-2 p-1 rounded-xl bg-[var(--hw-surface-alt)] border border-[var(--hw-border)] h-11 select-none"
    >
      <span
        aria-hidden="true"
        className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-xs border ${
          isImpulse
            ? 'translate-x-full bg-[var(--hw-amber)] border-white/40'
            : 'translate-x-0 bg-[var(--hw-surface)] border-[var(--hw-border)]'
        }`}
      />
      <button
        type="button"
        onClick={() => onChange(false)}
        aria-pressed={!isImpulse}
        className={`relative z-10 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
          !isImpulse ? 'text-[var(--hw-ink)]' : 'text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)]'
        }`}
      >
        Need
      </button>
      <button
        type="button"
        onClick={() => onChange(true)}
        aria-pressed={isImpulse}
        className={`relative z-10 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
          isImpulse ? 'text-[#181818]' : 'text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)]'
        }`}
      >
        Impulse
      </button>
    </div>
  );
}
