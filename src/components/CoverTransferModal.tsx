import { useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRightLeft, X } from 'lucide-react';
import type { SalaryCardBalance } from '../types';
import { formatINR } from '../utils/finance';

interface CoverTransferModalProps {
  isOpen: boolean;
  targetCardId: string | null;
  cardBalances: SalaryCardBalance[];
  onClose: () => void;
  onTransfer: (fromCardId: string, toCardId: string, amount: number) => void;
}

export function CoverTransferModal({
  isOpen,
  targetCardId,
  cardBalances,
  onClose,
  onTransfer,
}: CoverTransferModalProps) {
  const destBalance =
    cardBalances.find((b) => b.card.id === targetCardId) ?? cardBalances[0] ?? null;

  const eligibleSources = cardBalances.filter(
    (b) => destBalance && b.card.id !== destBalance.card.id && b.remaining > 0
  );

  const [fromCardId, setFromCardId] = useState<string>(eligibleSources[0]?.card.id ?? '');
  const [amount, setAmount] = useState<string>(() => {
    if (!destBalance) return '500';
    return destBalance.remaining < 0 ? String(Math.abs(destBalance.remaining)) : '500';
  });
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !destBalance) return null;

  const activeSource =
    eligibleSources.find((b) => b.card.id === fromCardId) ?? eligibleSources[0] ?? null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!activeSource) {
      setError('No other Salary Card has unused balance to transfer right now.');
      return;
    }
    const amt = Math.round(Number(amount));
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a valid ₹ amount greater than 0.');
      return;
    }
    if (amt > activeSource.remaining) {
      setError(
        `${activeSource.card.name} only has ${formatINR(activeSource.remaining)} remaining.`
      );
      return;
    }
    setError(null);
    onTransfer(activeSource.card.id, destBalance.card.id, amt);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cover-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[3px] p-0 sm:p-4"
    >
      <div className="w-full max-w-[430px] bg-[var(--hw-surface)] rounded-t-3xl sm:rounded-3xl border border-[var(--hw-border)] shadow-2xl max-h-[88dvh] overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] transition-colors duration-300">
        <div className="flex items-center justify-between px-4 sm:px-5 pt-4 sm:pt-5 pb-3 border-b border-[var(--hw-border)]">
          <div className="min-w-0">
            <h2 id="cover-modal-title" className="font-display text-base font-bold text-[var(--hw-ink)] truncate">
              Cover {destBalance.card.name}
            </h2>
            <p className="text-xs text-[var(--hw-ink-muted)] mt-0.5">
              Current balance:{' '}
              <span
                className={`font-mono font-semibold tabular-nums ${
                  destBalance.remaining < 0 ? 'text-[var(--hw-danger)]' : 'text-[var(--hw-ink)]'
                }`}
              >
                {formatINR(destBalance.remaining)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close card transfer modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[var(--hw-ink-muted)] hover:bg-[var(--hw-surface-alt)] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 pb-8 space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs text-[var(--hw-danger)] bg-[var(--hw-danger-soft)] border border-[var(--hw-danger-border)] rounded-xl px-3.5 py-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {eligibleSources.length === 0 ? (
            <p className="text-xs text-[var(--hw-ink-muted)] leading-relaxed">
              None of your other Salary Cards have positive remaining funds to transfer right now.
            </p>
          ) : (
            <>
              <div>
                <label
                  htmlFor="cover-source-card"
                  className="block text-xs font-semibold text-[var(--hw-ink)] mb-1.5"
                >
                  Move funds from
                </label>
                <select
                  id="cover-source-card"
                  value={activeSource?.card.id ?? ''}
                  onChange={(e) => setFromCardId(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] text-sm font-medium text-[var(--hw-ink)] focus:outline-none focus:border-[var(--hw-amber)]"
                >
                  {eligibleSources.map((b) => (
                    <option key={b.card.id} value={b.card.id}>
                      {b.card.name} ({formatINR(b.remaining)} left)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="cover-amount"
                  className="block text-xs font-semibold text-[var(--hw-ink)] mb-1.5"
                >
                  Transfer Amount (₹)
                </label>
                <input
                  id="cover-amount"
                  type="number"
                  inputMode="numeric"
                  min={50}
                  step={50}
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    if (error) setError(null);
                  }}
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] font-mono text-sm tabular-nums text-[var(--hw-ink)] focus:outline-none focus:border-[var(--hw-amber)]"
                />
                <div className="flex items-center gap-2 mt-2">
                  {[250, 500, 1000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmount(String(preset))}
                      className="px-3 h-8 rounded-lg glass-btn font-mono text-xs font-semibold cursor-pointer"
                    >
                      {formatINR(preset)}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="w-full h-12 rounded-xl glass-btn-amber text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowRightLeft className="w-4 h-4" aria-hidden="true" />
                <span>Transfer to {destBalance.card.name}</span>
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
