import { useState, type FormEvent } from 'react';
import {
  CreditCard,
  PiggyBank,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types';
import { formatINR } from '../utils/finance';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  isOpen: boolean;
  profile: UserProfile;
  unspentRolloverPreview: number;
  onClose: () => void;
  onSaveProfile: (updates: { name: string; monthlyAllowance: number; savingsGoal: number }) => void;
  onOpenCardSetup: () => void;
  onSimulatePaydayRollover: () => void;
  onResetSampleData: () => void;
  onClearTransactions: () => void;
}

export function SettingsModal({
  isOpen,
  profile,
  unspentRolloverPreview,
  onClose,
  onSaveProfile,
  onOpenCardSetup,
  onSimulatePaydayRollover,
  onResetSampleData,
  onClearTransactions,
}: SettingsModalProps) {
  const [name, setName] = useState(profile.name);
  const [monthlyAllowance, setMonthlyAllowance] = useState(String(profile.monthlyAllowance));
  const [savingsGoal, setSavingsGoal] = useState(String(profile.savingsGoal));
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const allowanceNum = Math.round(Number(monthlyAllowance));
    const goalNum = Math.round(Number(savingsGoal));

    if (!cleanName) {
      setError('Please enter your name.');
      return;
    }
    if (!Number.isFinite(allowanceNum) || allowanceNum < 500) {
      setError('Monthly salary should be at least ₹500.');
      return;
    }
    if (!Number.isFinite(goalNum) || goalNum < 0 || goalNum >= allowanceNum) {
      setError('Savings goal must be between ₹0 and less than your monthly salary.');
      return;
    }

    setError(null);
    onSaveProfile({
      name: cleanName.slice(0, 32),
      monthlyAllowance: allowanceNum,
      savingsGoal: goalNum,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[3px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="w-full max-w-[430px] bg-[var(--hw-surface)] rounded-t-3xl sm:rounded-3xl border border-[var(--hw-border)] shadow-2xl max-h-[88dvh] overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] transition-colors duration-300">
        <div className="flex items-center justify-between px-4 sm:px-5 pt-4 sm:pt-5 pb-3 border-b border-[var(--hw-border)]">
          <div className="min-w-0">
            <h2 id="settings-title" className="font-display text-lg font-bold text-[var(--hw-ink)]">
              BrokeNoMore Settings
            </h2>
            <p className="text-xs text-[var(--hw-ink-muted)] mt-0.5">
              Savings Vault:{' '}
              <strong className="font-mono text-[var(--hw-sage)] tabular-nums">
                {formatINR(profile.savingsVault || 0)}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[var(--hw-ink-muted)] hover:bg-[var(--hw-surface-alt)] hover:text-[var(--hw-ink)] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
          {error && (
            <p
              role="alert"
              className="text-xs font-medium text-[var(--hw-danger)] bg-[var(--hw-danger-soft)] border border-[var(--hw-danger-border)] rounded-xl px-3.5 py-2.5"
            >
              {error}
            </p>
          )}

          <div>
            <label htmlFor="settings-name" className="block text-xs font-semibold text-[var(--hw-ink)] mb-1.5">
              Your First Name
            </label>
            <input
              id="settings-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] text-sm text-[var(--hw-ink)] focus:outline-none focus:border-[var(--hw-amber)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="settings-allowance"
                className="block text-xs font-semibold text-[var(--hw-ink)] mb-1.5"
              >
                Monthly Salary (₹)
              </label>
              <input
                id="settings-allowance"
                type="number"
                inputMode="numeric"
                min={500}
                step={500}
                value={monthlyAllowance}
                onChange={(e) => setMonthlyAllowance(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] font-mono text-sm tabular-nums text-[var(--hw-ink)] focus:outline-none focus:border-[var(--hw-amber)]"
              />
            </div>

            <div>
              <label
                htmlFor="settings-savings"
                className="block text-xs font-semibold text-[var(--hw-ink)] mb-1.5"
              >
                Savings Target (₹)
              </label>
              <input
                id="settings-savings"
                type="number"
                inputMode="numeric"
                min={0}
                step={500}
                value={savingsGoal}
                onChange={(e) => setSavingsGoal(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] font-mono text-sm tabular-nums text-[var(--hw-ink)] focus:outline-none focus:border-[var(--hw-amber)]"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full h-11 rounded-xl glass-btn-amber text-sm font-semibold cursor-pointer"
          >
            Save Salary Settings
          </button>
        </form>

        <div className="px-4 sm:px-5 pb-8 pt-4 border-t border-[var(--hw-border)] space-y-2.5">
          <p className="text-xs font-semibold text-[var(--hw-ink-muted)]">Salary Cards, Rollover &amp; App</p>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenCardSetup();
            }}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl glass-btn text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <CreditCard className="w-4 h-4 text-[var(--hw-amber-deep)] dark:text-[var(--hw-amber)]" aria-hidden="true" />
            <span>Re-run Salary Card Setup Wizard</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSimulatePaydayRollover();
              onClose();
            }}
            className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl glass-btn-sage text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-opacity ${
              unspentRolloverPreview <= 0 ? 'opacity-65' : ''
            }`}
          >
            <PiggyBank className="w-4 h-4" aria-hidden="true" />
            <span>
              {unspentRolloverPreview > 0
                ? `Simulate Payday Rollover (${formatINR(unspentRolloverPreview)} · +300 XP)`
                : 'Payday Rollover (₹0 left · Already rolled over)'}
            </span>
          </button>

          <PWAInstallButton />

          <button
            type="button"
            onClick={() => {
              onResetSampleData();
              onClose();
            }}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl glass-btn text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-[var(--hw-amber-deep)] dark:text-[var(--hw-amber)]" aria-hidden="true" />
            <span>Reset / Load Rich Multi-Month Demo Data</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClearTransactions();
              onClose();
            }}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-transparent hover:bg-[var(--hw-danger-soft)] border border-[var(--hw-border)] text-[var(--hw-ink-muted)] hover:text-[var(--hw-danger)] text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>Clear All Transactions</span>
          </button>
        </div>
      </div>
    </div>
  );
}
