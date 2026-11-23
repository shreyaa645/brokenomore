import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  ArrowRightLeft,
  ChevronLeft,
  ChevronRight,
  Plus,
  QrCode,
} from 'lucide-react';
import type { SalaryCardBalance } from '../types';
import { formatINR } from '../utils/finance';
import { CardIcon } from './CardIcon';
import { AnimatedINR, SegmentedDotBar } from './HardwarePrimitives';

interface SalaryCardCarouselProps {
  cardBalances: SalaryCardBalance[];
  onOpenScanPayForCard: (cardId: string) => void;
  onOpenCoverTransfer: (targetCardId: string) => void;
}

function padTwo(n: number): string {
  return String(n).padStart(2, '0');
}

export function SalaryCardCarousel({
  cardBalances,
  onOpenScanPayForCard,
  onOpenCoverTransfer,
}: SalaryCardCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragStartXRef = useRef<number | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const horizontalLockRef = useRef<boolean | null>(null);
  const pointerIdRef = useRef<number | null>(null);

  const count = cardBalances.length;

  useEffect(() => {
    if (activeIndex >= count && count > 0) {
      setActiveIndex(count - 1);
    }
  }, [activeIndex, count]);

  if (count === 0) return null;

  const safeIndex = Math.min(activeIndex, count - 1);

  const goTo = (nextIdx: number) => {
    setActiveIndex(Math.max(0, Math.min(count - 1, nextIdx)));
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    // Do not hijack clicks on interactive buttons inside the card
    if ((e.target as HTMLElement).closest('button')) return;
    dragStartXRef.current = e.clientX;
    dragStartYRef.current = e.clientY;
    horizontalLockRef.current = null;
    pointerIdRef.current = e.pointerId;
    setIsDragging(false);
    setDragOffset(0);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null || dragStartYRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    const dy = e.clientY - dragStartYRef.current;

    if (horizontalLockRef.current === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      horizontalLockRef.current = Math.abs(dx) > Math.abs(dy);
      if (horizontalLockRef.current && pointerIdRef.current !== null) {
        try {
          e.currentTarget.setPointerCapture(pointerIdRef.current);
        } catch {
          // Ignore pointer capture errors
        }
        setIsDragging(true);
      }
    }

    if (!horizontalLockRef.current) return;

    // Subtle rubber-band resistance at carousel edges
    const atStart = safeIndex === 0 && dx > 0;
    const atEnd = safeIndex === count - 1 && dx < 0;
    setDragOffset(atStart || atEnd ? dx * 0.28 : dx);
  };

  const finishDrag = () => {
    if (horizontalLockRef.current) {
      if (dragOffset <= -48 && safeIndex < count - 1) {
        goTo(safeIndex + 1);
      } else if (dragOffset >= 48 && safeIndex > 0) {
        goTo(safeIndex - 1);
      }
    }
    dragStartXRef.current = null;
    dragStartYRef.current = null;
    horizontalLockRef.current = null;
    pointerIdRef.current = null;
    setIsDragging(false);
    setDragOffset(0);
  };

  return (
    <div className="space-y-3.5" data-testid="salary-card-carousel">
      {/* Carousel Stage with subtle peek of adjacent cards */}
      <div
        className="relative -mx-5 px-5 overflow-hidden select-none touch-pan-y"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        <div className="w-[90%] mx-auto">
          <div
            className={`flex gap-3 ${
              isDragging
                ? 'transition-none'
                : 'transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]'
            }`}
            style={{
              transform: `translateX(calc(-${safeIndex} * (100% + 12px) + ${dragOffset}px))`,
            }}
          >
            {cardBalances.map((cb, idx) => {
              const isActive = idx === safeIndex;
              const isLowOrOver = cb.status === 'danger' || cb.remaining <= 500;
              const gaugeTone =
                cb.status === 'danger'
                  ? 'danger'
                  : cb.status === 'warning'
                    ? 'amber'
                    : 'sage';

              return (
                <article
                  key={cb.card.id}
                  data-testid={`salary-card-${cb.card.id}`}
                  aria-hidden={!isActive}
                  onClick={() => {
                    if (!isActive) goTo(idx);
                  }}
                  className={`w-full shrink-0 hw-module p-5 flex flex-col justify-between gap-4 transition-all duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isActive
                      ? 'opacity-100 scale-100 shadow-[0_6px_24px_rgba(24,24,24,0.07)] dark:shadow-[0_8px_28px_rgba(0,0,0,0.4)]'
                      : 'opacity-50 scale-[0.95] cursor-pointer'
                  }`}
                >
                  {/* Top Row: Category Icon + Name + Serial Tag */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[var(--hw-surface-alt)] border border-[var(--hw-border)] flex items-center justify-center text-[var(--hw-ink)] shrink-0">
                        <CardIcon icon={cb.card.icon} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-display text-base font-bold text-[var(--hw-ink)] leading-tight truncate">
                          {cb.card.name}
                        </h3>
                        <p className="text-[11px] text-[var(--hw-ink-muted)] mt-0.5 font-mono tabular-nums">
                          {cb.percentUsed}% allocated used
                        </p>
                      </div>
                    </div>

                    <span
                      data-testid={isActive ? 'active-card-serial' : undefined}
                      className="font-mono text-[10px] font-semibold tracking-wider text-[var(--hw-ink-muted)] bg-[var(--hw-surface-alt)] border border-[var(--hw-border)] px-2 py-1 rounded-md whitespace-nowrap shrink-0 tabular-nums"
                    >
                      CARD {padTwo(idx + 1)} OF {padTwo(count)}
                    </span>
                  </div>

                  {/* Center Balance Readout */}
                  <div className="py-1">
                    <p className="text-[11px] font-medium text-[var(--hw-ink-muted)]">
                      Remaining Envelope Balance
                    </p>
                    <div className="mt-1 flex items-baseline justify-between gap-2">
                      <AnimatedINR
                        value={cb.remaining}
                        className={`font-display text-[32px] leading-none font-bold tracking-tight ${
                          cb.remaining < 0 || cb.status === 'danger'
                            ? 'text-[var(--hw-danger)]'
                            : 'text-[var(--hw-ink)]'
                        }`}
                      />
                      <span className="font-mono text-xs text-[var(--hw-ink-muted)] tabular-nums shrink-0">
                        {formatINR(cb.spent)} / {formatINR(cb.card.allocatedAmount)}
                      </span>
                    </div>
                  </div>

                  {/* Segmented Dot-Matrix Fuel Gauge */}
                  <div className="space-y-3.5">
                    <SegmentedDotBar
                      percent={cb.percentUsed}
                      segments={20}
                      tone={gaugeTone}
                      size="md"
                      label={`${cb.card.name} budget used ${cb.percentUsed}%`}
                    />

                    {/* Bottom Tactile Glass Action Row */}
                    <div className="flex items-center gap-2.5 pt-0.5">
                      <button
                        type="button"
                        tabIndex={isActive ? 0 : -1}
                        onClick={() => onOpenScanPayForCard(cb.card.id)}
                        aria-label={`Pay from ${cb.card.name}`}
                        className="flex-1 h-11 px-4 rounded-xl glass-btn-dark text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pay</span>
                      </button>

                      {isLowOrOver ? (
                        <button
                          type="button"
                          tabIndex={isActive ? 0 : -1}
                          onClick={() => onOpenCoverTransfer(cb.card.id)}
                          className="h-11 px-3.5 rounded-xl bg-[var(--hw-danger-soft)] border border-[var(--hw-danger-border)] text-[var(--hw-danger)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-transform active:scale-[0.96] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Cover</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          tabIndex={isActive ? 0 : -1}
                          onClick={() => onOpenCoverTransfer(cb.card.id)}
                          className="h-11 px-3.5 rounded-xl glass-btn text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5 text-[var(--hw-ink-muted)]" aria-hidden="true" />
                          <span>Top up</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>

      {/* Hardware Chevron Controls & Animated Pill-Dot Pagination */}
      <div className="flex items-center justify-between px-1">
        <button
          type="button"
          onClick={() => goTo(safeIndex - 1)}
          disabled={safeIndex === 0}
          aria-label="Previous salary card"
          data-testid="carousel-prev-btn"
          className="w-10 h-10 rounded-full glass-btn flex items-center justify-center disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        </button>

        <div
          role="tablist"
          aria-label="Salary cards pagination"
          className="flex items-center gap-1.5"
        >
          {cardBalances.map((cb, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={cb.card.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`View ${cb.card.name} (${idx + 1} of ${count})`}
                onClick={() => goTo(idx)}
                className={`h-2 rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                  active
                    ? 'w-6 bg-[var(--hw-amber)]'
                    : 'w-2 bg-[var(--hw-border-strong)] hover:bg-[var(--hw-ink-muted)]'
                }`}
              />
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => goTo(safeIndex + 1)}
          disabled={safeIndex === count - 1}
          aria-label="Next salary card"
          data-testid="carousel-next-btn"
          className="w-10 h-10 rounded-full glass-btn flex items-center justify-center disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
