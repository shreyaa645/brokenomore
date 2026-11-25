import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ArrowRightLeft, Plus, QrCode } from 'lucide-react';
import type { SalaryCardBalance } from '../types';
import { formatINR } from '../utils/finance';
import { liquidTapProps } from '../utils/liquidGlass';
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
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const pointerStartXRef = useRef<number | null>(null);
  const pointerStartYRef = useRef<number | null>(null);
  const isHorizontalSwipeRef = useRef<boolean | null>(null);
  const didDragMoveRef = useRef(false);

  const count = cardBalances.length;
  const safeIndex = count > 0 ? Math.min(activeIndex, count - 1) : 0;

  useEffect(() => {
    if (activeIndex >= count && count > 0) {
      setActiveIndex(count - 1);
    }
  }, [activeIndex, count]);

  if (count === 0) return null;

  const goTo = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(count - 1, nextIndex));
    setActiveIndex(clamped);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    pointerStartXRef.current = e.clientX;
    pointerStartYRef.current = e.clientY;
    isHorizontalSwipeRef.current = null;
    didDragMoveRef.current = false;
    setIsDragging(true);
    setDragOffsetPx(0);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (pointerStartXRef.current === null || pointerStartYRef.current === null) return;
    const dx = e.clientX - pointerStartXRef.current;
    const dy = e.clientY - pointerStartYRef.current;

    if (isHorizontalSwipeRef.current === null) {
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        isHorizontalSwipeRef.current = Math.abs(dx) >= Math.abs(dy);
      }
    }

    if (isHorizontalSwipeRef.current) {
      if (Math.abs(dx) > 8) didDragMoveRef.current = true;
      // Elastic rubber-band resistance at first & last card
      const atEdge = (safeIndex === 0 && dx > 0) || (safeIndex === count - 1 && dx < 0);
      setDragOffsetPx(atEdge ? dx * 0.28 : dx);
    }
  };

  const finishSwipe = () => {
    if (pointerStartXRef.current === null) return;
    const threshold = 48;
    if (isHorizontalSwipeRef.current) {
      if (dragOffsetPx <= -threshold && safeIndex < count - 1) {
        goTo(safeIndex + 1);
      } else if (dragOffsetPx >= threshold && safeIndex > 0) {
        goTo(safeIndex - 1);
      }
    }
    pointerStartXRef.current = null;
    pointerStartYRef.current = null;
    isHorizontalSwipeRef.current = null;
    setIsDragging(false);
    setDragOffsetPx(0);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goTo(safeIndex + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goTo(safeIndex - 1);
    }
  };

  return (
    <div
      className="space-y-4 -mx-4 sm:-mx-5 overflow-x-clip"
      data-testid="salary-card-carousel"
      onKeyDown={handleKeyDown}
    >
      {/* Centered 84% Focused Stage with Visible Left/Right Side-Peek Adjacent Cards */}
      <div
        className="relative overflow-visible touch-pan-y select-none py-1"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishSwipe}
        onPointerCancel={finishSwipe}
        onPointerLeave={() => {
          if (isDragging) finishSwipe();
        }}
      >
        <div className="w-[84%] max-w-[310px] mx-auto overflow-visible">
          <div
            className={`flex gap-3 ${
              isDragging
                ? 'transition-none cursor-grabbing'
                : 'transition-transform duration-[480ms] ease-[cubic-bezier(0.175,0.885,0.32,1.275)] cursor-grab'
            }`}
            style={{
              transform: `translate3d(calc(-${safeIndex * 100}% - ${safeIndex * 12}px + ${dragOffsetPx}px), 0, 0)`,
            }}
          >
            {cardBalances.map((cb, idx) => {
              const isActive = idx === safeIndex;
              const hasVaultedRollover = Boolean(cb.swept && cb.swept > 0);
              const isLowOrOver =
                cb.status === 'danger' || (cb.remaining <= 0 && !hasVaultedRollover);
              const gaugeTone =
                cb.status === 'danger'
                  ? 'danger'
                  : cb.status === 'warning'
                    ? 'amber'
                    : isActive
                      ? 'envelope'
                      : 'sage';

              return (
                <article
                  key={cb.card.id}
                  data-testid={`salary-card-${cb.card.id}`}
                  aria-hidden={!isActive}
                  onClick={() => {
                    if (!isActive && !didDragMoveRef.current) {
                      goTo(idx);
                    }
                  }}
                  className={`w-full shrink-0 px-4 py-4 flex flex-col justify-between gap-3.5 active:scale-[0.97] ${
                    isActive
                      ? 'studio-envelope-card opacity-100 scale-100 z-10'
                      : 'studio-envelope-peek opacity-65 hover:opacity-85 scale-[0.93] cursor-pointer'
                  }`}
                >
                  {/* Top Row: Category Icon + Card Name + CARD XX OF XX Serial Tag */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 border ${
                          isActive
                            ? 'bg-white/45 dark:bg-white/8 border-white/60 dark:border-white/12 text-[#1F141E] dark:text-[#F7F3EF]'
                            : 'bg-[var(--hw-surface-alt)] border-[var(--hw-border)] text-[var(--hw-ink)]'
                        }`}
                      >
                        <CardIcon icon={cb.card.icon} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p
                          className={`text-[10px] font-semibold uppercase tracking-wider truncate ${
                            isActive
                              ? 'text-[#2A1B28]/70 dark:text-[#A3A79C]'
                              : 'text-[var(--hw-ink-muted)]'
                          }`}
                        >
                          Salary Card
                        </p>
                        <h3
                          className={`font-display text-[14px] sm:text-[15px] font-bold leading-snug truncate ${
                            isActive
                              ? 'text-[#1F141E] dark:text-[#F7F3EF]'
                              : 'text-[var(--hw-ink)]'
                          }`}
                        >
                          {cb.card.name}
                        </h3>
                      </div>
                    </div>

                    <span
                      data-testid={isActive ? 'active-card-serial' : undefined}
                      className={`font-mono text-[9px] sm:text-[9.5px] font-semibold tracking-wider px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 tabular-nums border ${
                        isActive
                          ? 'bg-white/45 dark:bg-[#342432] border-white/60 dark:border-[#4A3748] text-[#2A1B28] dark:text-[#A3A79C]'
                          : 'bg-[var(--hw-surface-alt)] border-[var(--hw-border)] text-[var(--hw-ink-muted)]'
                      }`}
                    >
                      CARD {padTwo(idx + 1)} OF {padTwo(count)}
                    </span>
                  </div>

                  {/* Middle Side-by-Side Split: Remaining Balance Left + Specular 3D Glass Pay Pill Right */}
                  <div className="flex items-end justify-between gap-2.5 pt-0.5">
                    <div className="min-w-0">
                      <p
                        className={`text-[11px] font-medium truncate ${
                          isActive
                            ? 'text-[#2A1B28]/75 dark:text-[#A3A79C]'
                            : 'text-[var(--hw-ink-muted)]'
                        }`}
                      >
                        Remaining Balance
                      </p>
                      <AnimatedINR
                        value={cb.remaining}
                        className={`block mt-1 font-display text-[26px] sm:text-[30px] leading-none font-bold tracking-tight whitespace-nowrap ${
                          cb.remaining < 0 || cb.status === 'danger'
                            ? 'text-[#B53420] dark:text-[#E57A44]'
                            : isActive
                              ? 'text-[#1F141E] dark:text-[#F7F3EF]'
                              : 'text-[var(--hw-ink)]'
                        }`}
                      />
                    </div>

                    <button
                      type="button"
                      tabIndex={isActive ? 0 : -1}
                      {...liquidTapProps(12)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenScanPayForCard(cb.card.id);
                      }}
                      aria-label={`Pay from ${cb.card.name}`}
                      className="h-10 sm:h-11 px-3.5 sm:px-4 rounded-full glass-btn-specular text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <QrCode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Pay</span>
                    </button>
                  </div>

                  {/* Sequential LED Fuel Gauge + Compact Spent/Top-Up Footer */}
                  <div className="space-y-2.5 pt-0.5">
                    <SegmentedDotBar
                      percent={cb.percentUsed}
                      segments={18}
                      tone={gaugeTone}
                      size="md"
                      label={`${cb.card.name} budget used ${cb.percentUsed}%`}
                    />

                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono text-[10.5px] sm:text-[11px] font-medium tabular-nums truncate ${
                          isActive
                            ? 'text-[#2A1B28]/78 dark:text-[#A3A79C]'
                            : 'text-[var(--hw-ink-muted)]'
                        }`}
                      >
                        {hasVaultedRollover
                          ? `${formatINR(cb.spent)} spent · ${formatINR(cb.swept ?? 0)} vaulted`
                          : `${formatINR(cb.spent)} / ${formatINR(cb.card.allocatedAmount)} (${cb.percentUsed}%)`}
                      </span>

                      {isLowOrOver ? (
                        <button
                          type="button"
                          tabIndex={isActive ? 0 : -1}
                          {...liquidTapProps(10)}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenCoverTransfer(cb.card.id);
                          }}
                          className="liquid-touch h-7 sm:h-8 px-2.5 sm:px-3 rounded-full bg-[#E56B2D] text-white dark:bg-[#E57A44]/20 dark:border dark:border-[#E57A44]/60 dark:text-[#F7F3EF] text-[10.5px] sm:text-[11px] font-semibold inline-flex items-center gap-1 shadow-sm transition-all duration-300 ease-out cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <ArrowRightLeft className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>Cover</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          tabIndex={isActive ? 0 : -1}
                          {...liquidTapProps(10)}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenCoverTransfer(cb.card.id);
                          }}
                          className="h-7 sm:h-8 px-2.5 sm:px-3 rounded-full glass-btn text-[10.5px] sm:text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3 h-3 shrink-0" aria-hidden="true" />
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

      {/* Clean Dots Pagination (No Arrow Button Clutter — Click Peeking Cards or Dots) */}
      <div className="flex items-center justify-center">
        <div
          className="flex items-center gap-2 py-1"
          role="tablist"
          aria-label="Salary cards pagination"
        >
          {cardBalances.map((cb, idx) => {
            const isActive = idx === safeIndex;
            return (
              <button
                key={cb.card.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`View ${cb.card.name} (${idx + 1} of ${count})`}
                onClick={() => goTo(idx)}
                className={`h-2 rounded-full transition-all duration-400 ease-[cubic-bezier(0.175,0.885,0.32,1.275)] cursor-pointer ${
                  isActive
                    ? 'w-7 bg-[#E57A44] dark:bg-[#93C572] shadow-[0_2px_10px_rgba(229,122,68,0.35)] dark:shadow-[0_0_12px_rgba(147,197,114,0.5)]'
                    : 'w-2 bg-[#D8D1C6] dark:bg-[#463444] hover:bg-[#8FA882] dark:hover:bg-[#93C572]/60'
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
