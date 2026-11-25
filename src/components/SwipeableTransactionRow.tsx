import { useRef, useState, type FormEvent, type PointerEvent } from 'react';
import {
  Check,
  Flame,
  QrCode,
  Receipt,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { Transaction } from '../types';
import { formatINR, formatRelativeTime } from '../utils/finance';
import { liquidTapProps } from '../utils/liquidGlass';

interface SwipeableTransactionRowProps {
  tx: Transaction;
  cardName?: string;
  sourceLabel: string;
  onDelete: (id: string) => void;
  onToggleImpulse: (id: string) => void;
  onUpdateSplit: (id: string, owedAmount: number) => void;
}

const REVEAL_WIDTH = 148;

export function SwipeableTransactionRow({
  tx,
  cardName,
  sourceLabel,
  onDelete,
  onToggleImpulse,
  onUpdateSplit,
}: SwipeableTransactionRowProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isSplitOpen, setIsSplitOpen] = useState(false);

  const originalTotal = tx.amount + (tx.splitOwed && tx.splitOwed > 0 ? tx.splitOwed : 0);
  const [owedInput, setOwedInput] = useState(
    tx.splitOwed && tx.splitOwed > 0 ? String(tx.splitOwed) : String(Math.round(originalTotal / 2))
  );
  const [splitError, setSplitError] = useState<string | null>(null);

  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const baseOffsetRef = useRef(0);
  const isHorizontalRef = useRef<boolean | null>(null);

  const closeSwipe = () => setOffsetX(0);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input')) return;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    baseOffsetRef.current = offsetX;
    isHorizontalRef.current = null;
    setIsDragging(true);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (startXRef.current === null || startYRef.current === null) return;
    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;

    if (isHorizontalRef.current === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      isHorizontalRef.current = Math.abs(dx) >= Math.abs(dy);
    }

    if (isHorizontalRef.current) {
      const next = Math.max(-REVEAL_WIDTH - 12, Math.min(0, baseOffsetRef.current + dx));
      setOffsetX(next);
    }
  };

  const finishDrag = () => {
    if (startXRef.current === null) return;
    if (isHorizontalRef.current) {
      if (offsetX < -REVEAL_WIDTH * 0.4) {
        setOffsetX(-REVEAL_WIDTH);
      } else {
        setOffsetX(0);
      }
    }
    startXRef.current = null;
    startYRef.current = null;
    isHorizontalRef.current = null;
    setIsDragging(false);
  };

  const handleSaveSplit = (e: FormEvent) => {
    e.preventDefault();
    const num = Math.round(Number(owedInput));
    if (!Number.isFinite(num) || num < 0 || num >= originalTotal) {
      setSplitError(`Enter between ₹0 and ${formatINR(originalTotal - 1)}.`);
      return;
    }
    setSplitError(null);
    onUpdateSplit(tx.id, num);
    setIsSplitOpen(false);
    closeSwipe();
  };

  const hasPendingSplit = Boolean(tx.splitOwed && tx.splitOwed > 0 && !tx.splitSettled);
  const isSettledSplit = Boolean(tx.splitOwed && tx.splitOwed > 0 && tx.splitSettled);

  return (
    <li data-testid="transaction-row" className="relative overflow-hidden">
      <div className="relative">
        {/* Revealed Swipe Action Glass Pills (Underlay on Right) */}
        <div
          aria-hidden={offsetX === 0}
          className="absolute inset-y-1.5 right-0 flex items-center gap-1.5 pl-2 pr-0.5"
        >
          <button
            type="button"
            tabIndex={offsetX < 0 ? 0 : -1}
            data-testid={`swipe-impulse-${tx.id}`}
            onClick={() => {
              onToggleImpulse(tx.id);
              closeSwipe();
            }}
            {...liquidTapProps(10)}
            className={`h-9 px-2.5 rounded-full text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              tx.isImpulse ? 'glass-btn-sage' : 'glass-btn-amber'
            }`}
          >
            <Flame className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{tx.isImpulse ? 'Need' : 'Impulse'}</span>
          </button>

          <button
            type="button"
            tabIndex={offsetX < 0 ? 0 : -1}
            data-testid={`swipe-split-${tx.id}`}
            onClick={() => {
              setOwedInput(
                tx.splitOwed && tx.splitOwed > 0
                  ? String(tx.splitOwed)
                  : String(Math.round(originalTotal / 2))
              );
              setSplitError(null);
              setIsSplitOpen((prev) => !prev);
              closeSwipe();
            }}
            {...liquidTapProps(10)}
            className="h-9 px-2.5 rounded-full glass-btn text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Users className="w-3 h-3 text-[var(--hw-sage)] shrink-0" aria-hidden="true" />
            <span>Split</span>
          </button>
        </div>

        {/* Foreground Draggable Transaction Row */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onClick={() => {
            if (offsetX < 0) closeSwipe();
          }}
          style={{ transform: `translate3d(${offsetX}px, 0, 0)` }}
          className={`relative z-10 bg-[var(--hw-surface)] py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-2.5 touch-pan-y ${
            isDragging
              ? 'transition-none'
              : 'transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]'
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-semibold text-[var(--hw-ink)] truncate">
                {tx.title}
              </p>
              {tx.isImpulse && (
                <span className="text-[11px] font-semibold text-[#E56B2D] dark:text-[#E57A44] whitespace-nowrap shrink-0">
                  · Impulse
                </span>
              )}
            </div>

            <div className="mt-1 flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--hw-ink-muted)]">
              <span>{cardName ?? tx.category}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                {tx.source === 'upi-scan-pay' && (
                  <QrCode className="w-3 h-3 text-[#E57A44] dark:text-[#93C572]" aria-hidden="true" />
                )}
                {(tx.source === 'ai-text' || tx.source === 'order-paste') && (
                  <Sparkles className="w-3 h-3 text-[#E57A44] dark:text-[#DCA134]" aria-hidden="true" />
                )}
                {(tx.source === 'ai-receipt' || tx.source === 'bank-statement') && (
                  <Receipt className="w-3 h-3 text-[var(--hw-sage)]" aria-hidden="true" />
                )}
                <span>{sourceLabel}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatRelativeTime(tx.timestamp)}</span>
              {hasPendingSplit && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-[var(--hw-amber-text)]">
                    Udhaar +{formatINR(tx.splitOwed ?? 0)}
                  </span>
                </>
              )}
              {isSettledSplit && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-[var(--hw-sage)]">
                    Split settled
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <span className="font-mono text-sm font-semibold text-[var(--hw-ink)] tabular-nums">
              {formatINR(tx.amount)}
            </span>
            <button
              type="button"
              onClick={() => setOffsetX((prev) => (prev < 0 ? 0 : -REVEAL_WIDTH))}
              aria-label={`Quick actions for ${tx.title}`}
              title="Tag Need/Impulse or Split Udhaar"
              className="min-h-[36px] min-w-[32px] flex items-center justify-center rounded-full text-[var(--hw-ink-subtle)] hover:text-[var(--hw-ink)] hover:bg-[var(--hw-surface-alt)] transition-colors cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(tx.id)}
              aria-label={`Delete ${tx.title}`}
              className="min-h-[40px] min-w-[38px] -mr-2 flex items-center justify-center rounded-full text-[var(--hw-ink-subtle)] hover:text-[var(--hw-danger)] hover:bg-[var(--hw-danger-soft)] transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Inline Split / Udhaar Drawer */}
      {isSplitOpen && (
        <form
          onSubmit={handleSaveSplit}
          className="mb-3 rounded-2xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[var(--hw-ink)]">
              Split Bill · Total {formatINR(originalTotal)}
            </p>
            <button
              type="button"
              onClick={() => setIsSplitOpen(false)}
              aria-label="Cancel bill split"
              className="p-1 text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <label htmlFor={`split-owed-${tx.id}`} className="sr-only">
                Owed Back in INR
              </label>
              <input
                id={`split-owed-${tx.id}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={Math.max(0, originalTotal - 1)}
                value={owedInput}
                onChange={(e) => {
                  setOwedInput(e.target.value);
                  if (splitError) setSplitError(null);
                }}
                placeholder="Owed Back ₹"
                className="w-full h-10 px-3 rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] font-mono text-xs tabular-nums text-[var(--hw-ink)] focus:outline-none focus:border-[var(--hw-amber)]"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setOwedInput(String(Math.round(originalTotal / 2)));
                setSplitError(null);
              }}
              className="h-10 px-3 rounded-full glass-btn text-[11px] font-semibold whitespace-nowrap cursor-pointer"
            >
              50/50
            </button>

            <button
              type="submit"
              {...liquidTapProps(10)}
              className="h-10 px-3.5 rounded-full glass-btn-sage text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Save</span>
            </button>
          </div>

          {splitError ? (
            <p className="text-[11px] text-[var(--hw-danger)]">{splitError}</p>
          ) : (
            <p className="font-mono text-[10.5px] text-[var(--hw-ink-muted)] tabular-nums">
              Your card share:{' '}
              <strong className="text-[var(--hw-ink)]">
                {formatINR(Math.max(0, originalTotal - (Math.round(Number(owedInput)) || 0)))}
              </strong>{' '}
              · Friends owe:{' '}
              <strong className="text-[var(--hw-sage)]">
                {formatINR(Math.max(0, Math.round(Number(owedInput)) || 0))}
              </strong>
            </p>
          )}
        </form>
      )}
    </li>
  );
}
