import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';
import { formatINR } from '../utils/finance';
import type { ThemeMode } from '../hooks/useTheme';

interface ScrollRevealProps {
  children: ReactNode;
  className?: string;
  delayMs?: number;
}

/**
 * Smooth IntersectionObserver scroll fade-in reveal (opacity-0 translate-y-4 -> opacity-100 translate-y-0).
 * Immediately visible if already in viewport or when prefers-reduced-motion is set.
 */
export function ScrollReveal({ children, className = '', delayMs = 0 }: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (isVisible) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }

    const rect = node.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.96) {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [isVisible]);

  return (
    <div
      ref={ref}
      style={delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`transition-all duration-500 ease-out will-change-transform ${
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
      } ${className}`}
    >
      {children}
    </div>
  );
}

interface AnimatedINRProps {
  value: number;
  className?: string;
  testId?: string;
}

/**
 * Rhythmic count-up/down currency ticker with tabular numerals.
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

    const duration = 420;
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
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
  tone?: 'sage' | 'amber' | 'danger' | 'ink' | 'envelope';
  size?: 'sm' | 'md';
  label: string;
}

/**
 * Sequential LED hardware indicator strip that lights up capsule-by-capsule.
 */
export function SegmentedDotBar({
  percent,
  segments = 20,
  tone = 'sage',
  size = 'md',
  label,
}: SegmentedDotBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const activeCount = clamped === 0 ? 0 : Math.max(1, Math.round((clamped / 100) * segments));

  const activeColor =
    tone === 'sage'
      ? 'bg-[var(--hw-sage)] dark:bg-[#93C572]'
      : tone === 'envelope'
        ? 'bg-[#4E6E42] dark:bg-[#93C572]'
        : tone === 'danger'
          ? 'bg-[#E56B2D] dark:bg-[#E57A44]'
          : tone === 'ink'
            ? 'bg-[var(--hw-ink)]'
            : 'bg-[#E57A44] dark:bg-[#DCA134]';

  const inactiveColor =
    tone === 'envelope'
      ? 'bg-[#2A1B28]/14 dark:bg-[#342432]'
      : 'bg-[#E6EDE2] dark:bg-[#342432]';

  const heightClass = size === 'sm' ? 'h-1.5' : 'h-2.5';

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className="flex items-center gap-[3.5px] w-full"
    >
      {Array.from({ length: segments }).map((_, index) => {
        const isLit = index < activeCount;
        return (
          <span
            key={index}
            style={{
              transitionDelay: `${Math.min(index * 18, 280)}ms`,
            }}
            className={`flex-1 ${heightClass} rounded-full transition-all duration-500 ease-out ${
              isLit ? `${activeColor} opacity-100 scale-y-100` : `${inactiveColor} opacity-95`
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
 * Tactile Milanese mechanical slide toggle for Light (Chalk) & Dark (Midnight Fig) switching.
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
      className="relative inline-flex items-center w-[54px] h-[30px] p-[3px] rounded-full bg-[#EFEBE3] dark:bg-[#342432] border border-[#DDD6CA] dark:border-[#4A3748] shadow-[inset_0_1px_3px_rgba(42,27,40,0.12)] dark:shadow-[inset_0_2px_4px_rgba(0,0,0,0.45)] transition-colors duration-300 cursor-pointer shrink-0 hover:scale-[1.03] active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E57A44] dark:focus-visible:outline-[#93C572]"
    >
      <span className="w-full flex items-center justify-between px-1 pointer-events-none">
        <Sun
          className={`w-3 h-3 transition-opacity duration-200 ${
            isDark ? 'text-[#A3A79C] opacity-60' : 'text-[#E57A44] opacity-0'
          }`}
          aria-hidden="true"
        />
        <Moon
          className={`w-3 h-3 transition-opacity duration-200 ${
            isDark ? 'text-[#93C572] opacity-0' : 'text-[#70656F] opacity-65'
          }`}
          aria-hidden="true"
        />
      </span>
      <span
        aria-hidden="true"
        className={`absolute left-[3px] top-[3px] w-[22px] h-[22px] rounded-full flex items-center justify-center transition-transform duration-350 ease-[cubic-bezier(0.175,0.885,0.32,1.275)] shadow-[0_2px_6px_rgba(42,27,40,0.22),inset_0_1px_0_rgba(255,255,255,0.8)] ${
          isDark
            ? 'translate-x-[24px] bg-[#93C572] text-[#1A121A]'
            : 'translate-x-0 bg-[#FFFFFF] text-[#2A1B28]'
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
 * Sassy Need vs. Impulse spring slider switch with physical elastic thumb physics.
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
      className="relative grid grid-cols-2 p-1 rounded-full bg-[var(--hw-surface-alt)] border border-[var(--hw-border)] h-11 select-none shadow-[inset_0_1px_3px_rgba(42,27,40,0.08)] dark:shadow-[inset_0_2px_4px_rgba(0,0,0,0.35)]"
    >
      <span
        aria-hidden="true"
        className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full transition-all duration-350 ease-[cubic-bezier(0.175,0.885,0.32,1.275)] border ${
          isImpulse
            ? 'translate-x-full bg-[#E57A44] dark:bg-[#93C572] border-white/50 shadow-[0_4px_14px_rgba(229,122,68,0.35)] dark:shadow-[0_4px_16px_rgba(147,197,114,0.35)]'
            : 'translate-x-0 bg-[var(--hw-surface)] border-white/80 dark:border-white/12 shadow-[0_2px_8px_rgba(42,27,40,0.1)]'
        }`}
      />
      <button
        type="button"
        onClick={() => onChange(false)}
        aria-pressed={!isImpulse}
        className={`relative z-10 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap rounded-full ${
          !isImpulse ? 'text-[var(--hw-ink)]' : 'text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)]'
        }`}
      >
        Need
      </button>
      <button
        type="button"
        onClick={() => onChange(true)}
        aria-pressed={isImpulse}
        className={`relative z-10 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap rounded-full ${
          isImpulse
            ? 'text-[#FFFFFF] dark:text-[#1A121A]'
            : 'text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)]'
        }`}
      >
        Impulse
      </button>
    </div>
  );
}
