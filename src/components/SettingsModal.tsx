import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BellRing,
  CreditCard,
  Download,
  PiggyBank,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types';
import { formatINR } from '../utils/finance';
import { liquidTapProps } from '../utils/liquidGlass';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  isOpen: boolean;
  profile: UserProfile;
  unspentRolloverPreview: number;
  pushAlertsEnabled: boolean;
  pushPermission: NotificationPermission | 'unsupported';
  onTogglePushAlerts: () => Promise<void> | void;
  onClose: () => void;
  onSaveProfile: (updates: { name: string; monthlyAllowance: number; savingsGoal: number }) => void;
  onOpenCardSetup: () => void;
  onSimulatePaydayRollover: () => void;
  onExportBackup: () => void;
  onRestoreBackup: (rawJson: string) => { ok: boolean; error?: string };
  onResetSampleData: () => void;
  onClearTransactions: () => void;
}

export function SettingsModal({
  isOpen,
  profile,
  unspentRolloverPreview,
  pushAlertsEnabled,
  pushPermission,
  onTogglePushAlerts,
  onClose,
  onSaveProfile,
  onOpenCardSetup,
  onSimulatePaydayRollover,
  onExportBackup,
  onRestoreBackup,
  onResetSampleData,
  onClearTransactions,
}: SettingsModalProps) {
  const [name, setName] = useState(profile.name);
  const [monthlyAllowance, setMonthlyAllowance] = useState(String(profile.monthlyAllowance));
  const [savingsGoal, setSavingsGoal] = useState(String(profile.savingsGoal));
  const [error, setError] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handleRestoreFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setBackupError('Backup file is larger than 5 MB.');
      return;
    }
    try {
      const text = await file.text();
      const res = onRestoreBackup(text);
      if (!res.ok) {
        setBackupError(res.error ?? 'Could not restore backup file.');
        return;
      }
      setBackupError(null);
      onClose();
    } catch {
      setBackupError('Could not read the selected JSON file.');
    }
  };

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

          {/* Enable Phone Push Alerts Opt-In Toggle */}
          <div className="rounded-2xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] px-3.5 py-3 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[var(--hw-amber-soft)] border border-[var(--hw-amber-border)] flex items-center justify-center text-[#E56B2D] dark:text-[#93C572] shrink-0 mt-0.5">
                <BellRing className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--hw-ink)]">
                  Enable Phone Push Alerts
                </p>
                <p className="text-[11px] text-[var(--hw-ink-muted)] leading-snug mt-0.5">
                  {pushPermission === 'unsupported'
                    ? 'Native push alerts are unsupported in this browser (in-app alerts still work).'
                    : pushPermission === 'denied'
                      ? 'Notifications are blocked in browser settings. Enable them to get phone alerts.'
                      : pushAlertsEnabled && pushPermission === 'granted'
                        ? 'Active · AI bestie nudges will ping your phone when a card drops low.'
                        : 'Get witty AI low-balance alerts even when BrokeNoMore is minimized.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={pushAlertsEnabled && pushPermission === 'granted'}
              aria-label="Enable Phone Push Alerts"
              data-testid="push-alerts-toggle"
              disabled={pushPermission === 'unsupported'}
              onClick={() => void onTogglePushAlerts()}
              className={`relative w-11 h-6 rounded-full border transition-colors duration-200 shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                pushAlertsEnabled && pushPermission === 'granted'
                  ? 'bg-[#E57A44] dark:bg-[#93C572] border-transparent'
                  : 'bg-[var(--hw-surface-alt)] border-[var(--hw-border)]'
              }`}
            >
              <span
                className={`block w-4.5 h-4.5 rounded-full bg-white dark:bg-[#1A121A] shadow-sm transition-transform duration-200 ${
                  pushAlertsEnabled && pushPermission === 'granted'
                    ? 'translate-x-[22px]'
                    : 'translate-x-[3px]'
                }`}
              />
            </button>
          </div>

          {/* JSON Backup & Restore */}
          <div className="pt-1 space-y-2">
            <input
              ref={backupFileInputRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(e) => void handleRestoreFileChange(e)}
            />

            {backupError && (
              <p
                role="alert"
                className="text-xs font-medium text-[var(--hw-danger)] bg-[var(--hw-danger-soft)] border border-[var(--hw-danger-border)] rounded-xl px-3 py-2"
              >
                {backupError}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="export-backup-btn"
                onClick={() => {
                  setBackupError(null);
                  onExportBackup();
                }}
                {...liquidTapProps(10)}
                className="min-h-[44px] px-3 py-2 rounded-xl glass-btn text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[var(--hw-sage)] shrink-0" aria-hidden="true" />
                <span>Export Backup (.json)</span>
              </button>

              <button
                type="button"
                data-testid="restore-backup-btn"
                onClick={() => {
                  setBackupError(null);
                  backupFileInputRef.current?.click();
                }}
                {...liquidTapProps(10)}
                className="min-h-[44px] px-3 py-2 rounded-xl glass-btn text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--hw-amber-deep)] dark:text-[var(--hw-amber)] shrink-0" aria-hidden="true" />
                <span>Restore Backup (.json)</span>
              </button>
            </div>
          </div>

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
