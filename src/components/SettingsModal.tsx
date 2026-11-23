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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1E1E1E]/45 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="w-full max-w-md bg-[#FAF8F5] rounded-t-3xl sm:rounded-3xl border border-[#E5DEC9] shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-[#E5DEC9]">
          <div>
            <h2 id="settings-title" className="font-display text-lg font-bold text-[#1E1E1E]">
              BrokeNoMore Settings
            </h2>
            <p className="text-xs text-[#5C5852] mt-0.5">
              Savings Vault:{' '}
              <strong className="font-mono text-[#4A7C59] tabular-nums">
                {formatINR(profile.savingsVault || 0)}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5C5852] hover:bg-[#F2EDE4] hover:text-[#1E1E1E] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <p
              role="alert"
              className="text-xs font-medium text-[#A83A1C] bg-[#FDF1EC] border border-[#EBC7B8] rounded-xl px-3.5 py-2.5"
            >
              {error}
            </p>
          )}

          <div>
            <label htmlFor="settings-name" className="block text-xs font-semibold text-[#1E1E1E] mb-1.5">
              Your First Name
            </label>
            <input
              id="settings-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] text-sm text-[#1E1E1E] focus:outline-none focus:border-[#D96B43]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="settings-allowance"
                className="block text-xs font-semibold text-[#1E1E1E] mb-1.5"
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
                className="w-full h-11 px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] font-mono text-sm tabular-nums text-[#1E1E1E] focus:outline-none focus:border-[#D96B43]"
              />
            </div>

            <div>
              <label
                htmlFor="settings-savings"
                className="block text-xs font-semibold text-[#1E1E1E] mb-1.5"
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
                className="w-full h-11 px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] font-mono text-sm tabular-nums text-[#1E1E1E] focus:outline-none focus:border-[#D96B43]"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-[#D96B43] hover:bg-[#BE5630] text-[#FAF8F5] text-sm font-semibold transition-colors cursor-pointer"
          >
            Save Salary Settings
          </button>
        </form>

        <div className="px-5 pb-6 pt-3 border-t border-[#E5DEC9] space-y-2.5">
          <p className="text-xs font-semibold text-[#5C5852]">Salary Cards, Rollover &amp; App</p>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenCardSetup();
            }}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F2EDE4] hover:bg-[#EAE2D4] border border-[#E5DEC9] text-[#1E1E1E] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <CreditCard className="w-4 h-4 text-[#D96B43]" aria-hidden="true" />
            <span>Re-run Salary Card Setup Wizard</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSimulatePaydayRollover();
              onClose();
            }}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E9F1EC] hover:bg-[#DCE9E1] border border-[#C6DACD] text-[#366144] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <PiggyBank className="w-4 h-4" aria-hidden="true" />
            <span>
              Simulate Payday Rollover ({formatINR(unspentRolloverPreview)} · +300 XP)
            </span>
          </button>

          <PWAInstallButton />

          <button
            type="button"
            onClick={() => {
              onResetSampleData();
              onClose();
            }}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F2EDE4] hover:bg-[#EAE2D4] border border-[#E5DEC9] text-[#1E1E1E] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-[#D96B43]" aria-hidden="true" />
            <span>Reset / Load Rich Multi-Month Demo Data</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClearTransactions();
              onClose();
            }}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-transparent hover:bg-[#FDF1EC] border border-[#E5DEC9] text-[#5C5852] hover:text-[#A83A1C] text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>Clear All Transactions</span>
          </button>
        </div>
      </div>
    </div>
  );
}
