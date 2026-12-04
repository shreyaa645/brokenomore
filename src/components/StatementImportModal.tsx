import { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  ParsedExpenseDraft,
  SalaryCard,
  StatementTransactionDraft,
  StatementValidationAudit,
  SubscriptionLeak,
} from '../types';
import {
  createId,
  formatINR,
  SAMPLE_INDIAN_BANK_STATEMENT,
} from '../utils/finance';
import { findMatchingCardForCategory } from '../utils/upi';
import { GeminiServiceError, parseBankStatementWithAi } from '../services/geminiService';

interface StatementImportModalProps {
  isOpen: boolean;
  cards: SalaryCard[];
  onClose: () => void;
  onConfirmImport: (items: ParsedExpenseDraft[]) => void;
}

export function StatementImportModal({
  isOpen,
  cards,
  onClose,
  onConfirmImport,
}: StatementImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<StatementTransactionDraft[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionLeak[]>([]);
  const [validationAudit, setValidationAudit] = useState<StatementValidationAudit | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>('');

  if (!isOpen) return null;

  const mapParsedResult = (
    parsed: Awaited<ReturnType<typeof parseBankStatementWithAi>>,
    label: string
  ) => {
    const mapped: StatementTransactionDraft[] = parsed.transactions.map((t) => {
      const matched =
        findMatchingCardForCategory(cards, t.category, t.suggestedCardName) ?? cards[0];
      return {
        id: createId('stmt'),
        date: t.date,
        merchant: t.merchant,
        rawNarration: t.rawNarration,
        amount: t.amount,
        category: t.category,
        cardId: matched?.id ?? '',
        isImpulse: t.isImpulse,
        selected: true,
      };
    });
    setDrafts(mapped);
    setSubscriptions(parsed.subscriptions ?? []);
    setValidationAudit(parsed.validationAudit ?? null);
    setSourceLabel(label);
  };

  const runStatementParse = async (payload: {
    contentText?: string;
    fileBase64?: string;
    mimeType?: string;
    label: string;
  }) => {
    setError(null);
    setIsParsing(true);
    try {
      const parsed = await parseBankStatementWithAi({
        contentText: payload.contentText,
        fileBase64: payload.fileBase64,
        mimeType: payload.mimeType,
        cardNames: cards.map((c) => c.name),
      });
      mapParsedResult(parsed, payload.label);
    } catch (err) {
      const msg =
        err instanceof GeminiServiceError
          ? err.message
          : 'Could not parse that bank statement right now.';
      setError(msg);
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileChange = (file: File) => {
    const lower = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');

    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      if (!res) {
        setError('Could not read the selected file.');
        return;
      }
      if (isPdf) {
        void runStatementParse({
          fileBase64: res,
          mimeType: 'application/pdf',
          label: file.name,
        });
      } else {
        void runStatementParse({
          contentText: res,
          label: file.name,
        });
      }
    };
    reader.onerror = () => setError('Failed to read the uploaded file.');

    if (isPdf) {
      reader.readAsDataURL(file);
    } else {
      reader.readAsText(file);
    }
  };

  const selectedDrafts = drafts.filter((d) => d.selected);
  const totalSelectedAmount = selectedDrafts.reduce((sum, d) => sum + d.amount, 0);
  const totalMonthlySubs = subscriptions.reduce((sum, s) => sum + s.monthlyAmount, 0);
  const totalYearlySubs = subscriptions.reduce((sum, s) => sum + s.yearlyAmount, 0);

  const handleConfirmAll = () => {
    if (selectedDrafts.length === 0) {
      setError('Select at least one transaction to import.');
      return;
    }
    const items: ParsedExpenseDraft[] = selectedDrafts.map((d) => ({
      title: d.merchant,
      amount: d.amount,
      category: d.category,
      isImpulse: d.isImpulse,
      cardId: d.cardId,
      timestamp: `${d.date}T12:00:00.000Z`,
    }));
    onConfirmImport(items);
    setDrafts([]);
    setSubscriptions([]);
    setSourceLabel('');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="statement-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[3px] p-0 sm:p-4"
    >
      <div className="w-full max-w-[430px] bg-[var(--hw-surface)] rounded-t-3xl sm:rounded-3xl border border-[var(--hw-border)] shadow-2xl max-h-[88dvh] flex flex-col overflow-hidden transition-colors duration-300">
        <div className="px-4 sm:px-5 pt-4 sm:pt-5 pb-3 border-b border-[var(--hw-border)] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--hw-sage)]">
              AI Statement Analyzer · +100 XP
            </p>
            <h2 id="statement-modal-title" className="font-display text-lg font-bold text-[var(--hw-ink)] mt-0.5">
              Import Bank Statement
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close statement importer"
            className="min-h-[40px] min-w-[40px] -mr-1.5 -mt-0.5 flex items-center justify-center rounded-full text-[var(--hw-ink-muted)] hover:bg-[var(--hw-surface-alt)] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 sm:p-5 pb-8 overflow-y-auto flex-1 space-y-4 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs text-[var(--hw-danger)] bg-[var(--hw-danger-soft)] border border-[var(--hw-danger-border)] rounded-xl px-3.5 py-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {isParsing ? (
            <div className="py-10 text-center space-y-3">
              <Loader2 className="w-7 h-7 text-[var(--hw-amber-deep)] animate-spin mx-auto" aria-hidden="true" />
              <p className="font-display text-sm font-bold text-[var(--hw-ink)]">
                Cleaning UPI narrations &amp; hunting subscription leaks...
              </p>
              <p className="text-xs text-[var(--hw-ink-muted)]">
                Auto-allocating debits to your Salary Cards &amp; flagging recurring drains.
              </p>
            </div>
          ) : drafts.length === 0 ? (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt,.pdf,text/csv,text/plain,application/pdf"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileChange(f);
                }}
              />

              <div className="rounded-2xl border border-dashed border-[var(--hw-border-strong)] bg-[var(--hw-surface-subtle)] p-6 text-center space-y-3">
                <Upload className="w-6 h-6 text-[var(--hw-amber-deep)] dark:text-[var(--hw-amber)] mx-auto" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold text-[var(--hw-ink)]">
                    Upload HDFC / ICICI / SBI / Axis Statement
                  </p>
                  <p className="text-xs text-[var(--hw-ink-muted)] mt-1">
                    Supports <span className="font-mono">.csv</span>, <span className="font-mono">.txt</span>, and <span className="font-mono">.pdf</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 h-11 rounded-xl glass-btn-dark text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                  <span>Choose Statement File</span>
                </button>
              </div>

              <div className="rounded-2xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] p-4 space-y-2.5">
                <p className="text-xs font-bold text-[var(--hw-ink)]">
                  Want to test instantly without a file?
                </p>
                <p className="text-xs text-[var(--hw-ink-muted)] leading-relaxed">
                  Loads a realistic 10-row Indian bank CSV with messy UPI strings (Blinkit, Zomato, Uber, Nykaa) and hidden auto-debit subscriptions (Spotify, Netflix, iCloud+).
                </p>
                <button
                  type="button"
                  onClick={() =>
                    void runStatementParse({
                      contentText: SAMPLE_INDIAN_BANK_STATEMENT,
                      label: 'Sample_HDFC_Nov2026.csv',
                    })
                  }
                  className="w-full h-11 rounded-xl glass-btn-amber text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>Load Sample Indian Bank Statement</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-semibold text-[var(--hw-ink)] truncate">{sourceLabel}</span>
                <button
                  type="button"
                  onClick={() => {
                    setDrafts([]);
                    setSubscriptions([]);
                    setValidationAudit(null);
                  }}
                  className="text-[var(--hw-amber-text)] font-semibold hover:underline shrink-0 ml-2 cursor-pointer"
                >
                  Upload another
                </button>
              </div>

              {validationAudit && (
                <div
                  data-testid="statement-validation-audit"
                  className="rounded-xl bg-[var(--hw-sage-soft)] border border-[var(--hw-sage-border)] px-3 py-2 font-mono text-[10.5px] text-[var(--hw-sage)] tabular-nums"
                >
                  Verified: {validationAudit.cleanedCount} valid
                  {validationAudit.duplicateCount > 0 ? ` · ${validationAudit.duplicateCount} duplicate skipped` : ''}
                  {validationAudit.rejectedCount > 0 ? ` · ${validationAudit.rejectedCount} malformed rejected` : ''}
                  {validationAudit.sanitizedDateCount > 0 ? ` · ${validationAudit.sanitizedDateCount} date normalized` : ''}
                </div>
              )}

              {subscriptions.length > 0 && (
                <div className="rounded-2xl bg-[var(--hw-danger-soft)] border border-[var(--hw-danger-border)] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--hw-danger)]">
                      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Silent Subscription Leaks ({subscriptions.length})</span>
                    </div>
                    <span className="font-mono text-xs font-bold text-[var(--hw-danger)] tabular-nums">
                      {formatINR(totalMonthlySubs)}/mo
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--hw-ink-muted)]">
                    Estimated yearly auto-debit drain:{' '}
                    <strong className="font-mono text-[var(--hw-ink)] tabular-nums">
                      {formatINR(totalYearlySubs)}/yr
                    </strong>
                  </p>
                  <ul className="space-y-1 pt-1.5 border-t border-[var(--hw-danger-border)]">
                    {subscriptions.map((sub, i) => (
                      <li
                        key={`${sub.merchant}-${i}`}
                        className="flex items-center justify-between text-xs text-[var(--hw-ink)]"
                      >
                        <span className="truncate font-medium">{sub.merchant}</span>
                        <span className="font-mono text-[11px] font-semibold tabular-nums shrink-0 ml-2">
                          {formatINR(sub.monthlyAmount)}/mo ({formatINR(sub.yearlyAmount)}/yr)
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--hw-ink-muted)]">
                  <span>
                    {selectedDrafts.length} of {drafts.length} selected
                  </span>
                  <span className="font-mono font-bold text-[var(--hw-ink)] tabular-nums">
                    Total: {formatINR(totalSelectedAmount)}
                  </span>
                </div>

                {drafts.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3 space-y-2 transition-opacity ${
                      item.selected
                        ? 'bg-[var(--hw-surface-subtle)] border-[var(--hw-border)]'
                        : 'bg-[var(--hw-surface)] border-[var(--hw-border)] opacity-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setDrafts((prev) =>
                              prev.map((d) => (d.id === item.id ? { ...d, selected: checked } : d))
                            );
                          }}
                          className="w-4 h-4 mt-0.5 accent-[#E57A44] dark:accent-[#93C572] shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--hw-ink)] truncate">
                            {item.merchant}
                          </p>
                          <p className="text-[11px] text-[var(--hw-ink-muted)] truncate">
                            {item.date} · {item.category}
                            {item.isImpulse ? ' · Impulse' : ''}
                          </p>
                        </div>
                      </label>
                      <span className="font-mono text-xs font-bold text-[var(--hw-ink)] tabular-nums shrink-0">
                        {formatINR(item.amount)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pl-6">
                      <span className="text-[11px] text-[var(--hw-ink-muted)] shrink-0">Card:</span>
                      <select
                        aria-label={`Target Salary Card for ${item.merchant}`}
                        value={item.cardId}
                        onChange={(e) => {
                          const nextCardId = e.target.value;
                          setDrafts((prev) =>
                            prev.map((d) =>
                              d.id === item.id ? { ...d, cardId: nextCardId } : d
                            )
                          );
                        }}
                        className="flex-1 h-8 px-2 rounded-lg bg-[var(--hw-surface)] border border-[var(--hw-border)] text-[11px] font-semibold text-[var(--hw-ink)]"
                      >
                        {cards.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {drafts.length > 0 && !isParsing && (
          <div className="px-4 sm:px-5 pt-3.5 pb-8 sm:pb-5 border-t border-[var(--hw-border)] bg-[var(--hw-surface)] shrink-0">
            <button
              type="button"
              onClick={handleConfirmAll}
              className="w-full h-12 rounded-full glass-btn-sage text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>
                Confirm &amp; Deduct All ({selectedDrafts.length}) · +100 XP
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
