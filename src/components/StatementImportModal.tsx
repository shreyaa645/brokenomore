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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1E1E1E]/55 backdrop-blur-[2px] p-0 sm:p-4"
    >
      <div className="w-full max-w-md bg-[#FAF8F5] rounded-t-3xl sm:rounded-3xl border border-[#E5DEC9] shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 pt-5 pb-3.5 border-b border-[#E5DEC9] flex items-start justify-between gap-3 shrink-0">
          <div>
            <p className="text-[11px] font-bold text-[#4A7C59]">
              AI Statement Analyzer · +100 XP
            </p>
            <h2 id="statement-modal-title" className="font-display text-lg font-extrabold text-[#1E1E1E]">
              Import Bank Statement
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close statement importer"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-[#5C5852] hover:bg-[#F2EDE4]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs text-[#A83A1C] bg-[#FDF1EC] border border-[#EBC7B8] rounded-xl px-3.5 py-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {isParsing ? (
            <div className="py-10 text-center space-y-3">
              <Loader2 className="w-7 h-7 text-[#D96B43] animate-spin mx-auto" aria-hidden="true" />
              <p className="font-display text-sm font-bold text-[#1E1E1E]">
                Cleaning UPI narrations &amp; hunting subscription leaks...
              </p>
              <p className="text-xs text-[#5C5852]">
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

              <div className="rounded-2xl border border-dashed border-[#C9BEA8] bg-[#F2EDE4]/70 p-6 text-center space-y-3">
                <Upload className="w-6 h-6 text-[#D96B43] mx-auto" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold text-[#1E1E1E]">
                    Upload HDFC / ICICI / SBI / Axis Statement
                  </p>
                  <p className="text-xs text-[#5C5852] mt-1">
                    Supports <span className="font-mono">.csv</span>, <span className="font-mono">.txt</span>, and <span className="font-mono">.pdf</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 h-11 rounded-xl bg-[#1E1E1E] hover:bg-[#33302C] text-[#FAF8F5] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                  <span>Choose Statement File</span>
                </button>
              </div>

              <div className="rounded-2xl bg-[#F2EDE4] border border-[#E5DEC9] p-4 space-y-2.5">
                <p className="text-xs font-bold text-[#1E1E1E]">
                  Want to test instantly without a file?
                </p>
                <p className="text-xs text-[#5C5852] leading-relaxed">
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
                  className="w-full h-11 rounded-xl bg-[#D96B43] hover:bg-[#BE5630] text-[#FAF8F5] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>Load Sample Indian Bank Statement</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#1E1E1E] truncate">{sourceLabel}</span>
                <button
                  type="button"
                  onClick={() => {
                    setDrafts([]);
                    setSubscriptions([]);
                  }}
                  className="text-[#D96B43] font-semibold hover:underline shrink-0 ml-2 cursor-pointer"
                >
                  Upload another
                </button>
              </div>

              {/* Silent Subscription Leaks Alert Banner */}
              {subscriptions.length > 0 && (
                <div className="rounded-2xl bg-[#FBEAE3] border border-[#EAC1B2] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#A83E1B]">
                      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Silent Subscription Leaks ({subscriptions.length})</span>
                    </div>
                    <span className="font-mono text-xs font-bold text-[#A83E1B] tabular-nums">
                      {formatINR(totalMonthlySubs)}/mo
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5C5852]">
                    Estimated yearly auto-debit drain:{' '}
                    <strong className="font-mono text-[#1E1E1E] tabular-nums">
                      {formatINR(totalYearlySubs)}/yr
                    </strong>
                  </p>
                  <ul className="space-y-1 pt-1 border-t border-[#EAC1B2]/70">
                    {subscriptions.map((sub, i) => (
                      <li
                        key={`${sub.merchant}-${i}`}
                        className="flex items-center justify-between text-xs text-[#1E1E1E]"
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

              {/* Detected Debits Mapped to Salary Cards */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#5C5852]">
                  <span>
                    {selectedDrafts.length} of {drafts.length} selected
                  </span>
                  <span className="font-mono font-bold text-[#1E1E1E] tabular-nums">
                    Total: {formatINR(totalSelectedAmount)}
                  </span>
                </div>

                {drafts.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3 space-y-2 transition-opacity ${
                      item.selected
                        ? 'bg-[#F2EDE4] border-[#E5DEC9]'
                        : 'bg-[#FAF8F5] border-[#E5DEC9]/60 opacity-55'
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
                          className="w-4 h-4 mt-0.5 accent-[#D96B43] shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#1E1E1E] truncate">
                            {item.merchant}
                          </p>
                          <p className="text-[11px] text-[#5C5852] truncate">
                            {item.date} · {item.category}
                            {item.isImpulse ? ' · Impulse' : ''}
                          </p>
                        </div>
                      </label>
                      <span className="font-mono text-xs font-bold text-[#1E1E1E] tabular-nums shrink-0">
                        {formatINR(item.amount)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pl-6">
                      <span className="text-[11px] text-[#5C5852] shrink-0">Card:</span>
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
                        className="flex-1 h-8 px-2 rounded-lg bg-[#FAF8F5] border border-[#E5DEC9] text-[11px] font-semibold text-[#1E1E1E]"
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
          <div className="px-5 py-4 border-t border-[#E5DEC9] bg-[#FAF8F5] shrink-0">
            <button
              type="button"
              onClick={handleConfirmAll}
              className="w-full h-12 rounded-xl bg-[#4A7C59] hover:bg-[#3C6648] text-[#FAF8F5] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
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
