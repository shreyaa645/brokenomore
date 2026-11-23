import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  ClipboardPaste,
  FileSpreadsheet,
  Loader2,
  Plus,
  Receipt,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ParsedExpenseDraft,
  type SalaryCard,
  type TransactionSource,
} from '../types';
import {
  GeminiServiceError,
  parseNaturalLanguageExpenses,
  scanReceiptImage,
} from '../services/geminiService';
import { formatINR, validateManualExpense } from '../utils/finance';
import { findMatchingCardForCategory } from '../utils/upi';

interface AiDropTabProps {
  cards: SalaryCard[];
  sharedReceiptFile?: File | null;
  sharedTextPayload?: string | null;
  onConsumeSharedPayload?: () => void;
  onOpenStatementImport: () => void;
  onAddParsedTransactions: (items: ParsedExpenseDraft[], source: TransactionSource) => void;
}

const SAMPLE_QUICK_PROMPTS = [
  'Spent 180 on iced latte at Starbucks, 90 on auto to college, and 450 impulse bought a lip tint',
  'Chai sutta 40, metro card recharge 300, Swiggy biryani 320 late night craving',
];

const SAMPLE_ORDER_SNIPPETS = [
  'Blinkit Order #BLK-98421 Delivered! Items: Amul Taaza Milk, Whole Wheat Bread, 12 Farm Eggs, Greek Yogurt. Handling ₹5, Grand Total Paid via UPI: ₹385.',
  'Zomato Order Confirmed from Truffles: All American Cheese Burger + Peri Peri Fries. Delivery & Taxes ₹48. Total Paid: ₹542.',
];

export function AiDropTab({
  cards,
  sharedReceiptFile,
  sharedTextPayload,
  onConsumeSharedPayload,
  onOpenStatementImport,
  onAddParsedTransactions,
}: AiDropTabProps) {
  // Natural Language vs Order/Invoice Paste switcher
  const [textMode, setTextMode] = useState<'quick-drop' | 'order-paste'>('quick-drop');
  const [quickText, setQuickText] = useState('');
  const [isParsingText, setIsParsingText] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);

  // Multimodal Receipt / UPI Scanner state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isScanningReceipt, setIsScanningReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [receiptDraft, setReceiptDraft] = useState<{
    title: string;
    amount: string;
    category: ExpenseCategory;
    cardId: string;
    isImpulse: boolean;
  } | null>(null);

  // Manual fallback state
  const [manualTitle, setManualTitle] = useState('');
  const [manualAmount, setManualAmount] = useState('');
  const [manualCategory, setManualCategory] = useState<ExpenseCategory>('Food & Delivery');
  const [manualImpulse, setManualImpulse] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);

  const processReceiptFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setReceiptError('Please upload a PNG, JPG, or WebP screenshot of your UPI payment or receipt.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setReceiptError('Image is larger than 10 MB. Please choose a smaller screenshot.');
      return;
    }

    setReceiptError(null);
    setReceiptDraft(null);

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        setReceiptError('Could not read the selected image file.');
        return;
      }
      setPreviewUrl(dataUrl);
      setIsScanningReceipt(true);
      try {
        const extracted = await scanReceiptImage(dataUrl, file.type || 'image/jpeg');
        const matchedCard = findMatchingCardForCategory(cards, extracted.category);
        setReceiptDraft({
          title: extracted.title,
          amount: String(extracted.amount),
          category: extracted.category,
          cardId: matchedCard?.id ?? cards[0]?.id ?? '',
          isImpulse: extracted.isImpulse,
        });
      } catch (err) {
        const msg =
          err instanceof GeminiServiceError
            ? err.message
            : 'Vision scanner could not extract the receipt details. Please retry or enter manually.';
        setReceiptError(msg);
      } finally {
        setIsScanningReceipt(false);
      }
    };
    reader.onerror = () => {
      setReceiptError('Failed to read image file.');
    };
    reader.readAsDataURL(file);
  };

  // Auto-process shared receipt or order snippet from PWA Web Share Target
  useEffect(() => {
    if (sharedReceiptFile) {
      void processReceiptFile(sharedReceiptFile);
      onConsumeSharedPayload?.();
    } else if (sharedTextPayload) {
      setTextMode('order-paste');
      setQuickText(sharedTextPayload);
      onConsumeSharedPayload?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedReceiptFile, sharedTextPayload]);

  const handleQuickParse = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = quickText.trim();
    if (!cleaned) {
      setTextError(
        textMode === 'order-paste'
          ? 'Paste a Blinkit, Zomato, Swiggy, or Amazon order snippet first.'
          : 'Type an expense note first, or tap one of the samples below.'
      );
      return;
    }

    setTextError(null);
    setIsParsingText(true);
    try {
      const parsed = await parseNaturalLanguageExpenses(cleaned, textMode);
      onAddParsedTransactions(parsed, textMode === 'order-paste' ? 'order-paste' : 'ai-text');
      setQuickText('');
    } catch (err) {
      const msg =
        err instanceof GeminiServiceError
          ? err.message
          : 'Could not parse that text right now. Try again or use manual entry below.';
      setTextError(msg);
    } finally {
      setIsParsingText(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processReceiptFile(file);
    }
  };

  const handleConfirmReceipt = (e: FormEvent) => {
    e.preventDefault();
    if (!receiptDraft) return;
    const validation = validateManualExpense({
      title: receiptDraft.title,
      amount: receiptDraft.amount,
    });
    if (!validation.valid || !validation.cleanTitle || !validation.parsedAmount) {
      setReceiptError(validation.error ?? 'Check merchant title and ₹ amount before saving.');
      return;
    }
    onAddParsedTransactions(
      [
        {
          title: validation.cleanTitle,
          amount: validation.parsedAmount,
          category: receiptDraft.category,
          cardId: receiptDraft.cardId,
          isImpulse: receiptDraft.isImpulse,
        },
      ],
      'ai-receipt'
    );
    setReceiptDraft(null);
    setPreviewUrl(null);
    setReceiptError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDiscardReceipt = () => {
    setReceiptDraft(null);
    setPreviewUrl(null);
    setReceiptError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    const validation = validateManualExpense({
      title: manualTitle,
      amount: manualAmount,
    });
    if (!validation.valid || !validation.cleanTitle || !validation.parsedAmount) {
      setManualError(validation.error ?? 'Check your expense details.');
      return;
    }

    setManualError(null);
    onAddParsedTransactions(
      [
        {
          title: validation.cleanTitle,
          amount: validation.parsedAmount,
          category: manualCategory,
          isImpulse: manualImpulse,
        },
      ],
      'manual'
    );
    setManualTitle('');
    setManualAmount('');
    setManualImpulse(false);
  };

  const matchedManualCard = findMatchingCardForCategory(cards, manualCategory);

  return (
    <div className="px-5 py-5 space-y-5">
      {/* Bank Statement Auto-Importer Banner */}
      <button
        type="button"
        onClick={onOpenStatementImport}
        className="w-full text-left rounded-2xl bg-[#E9F1EC] hover:bg-[#DCE9E1] border border-[#C6DACD] p-4 flex items-center justify-between gap-3 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FAF8F5] border border-[#C6DACD] flex items-center justify-center text-[#4A7C59] shrink-0">
            <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-[#1E1E1E]">
              Import Bank Statement (.csv / .pdf)
            </p>
            <p className="text-[11px] text-[#366144] mt-0.5">
              Auto-map debits to Salary Cards &amp; catch subscription leaks · +100 XP
            </p>
          </div>
        </div>
      </button>

      {/* 1. AI Quick Drop + Quick Order / Email Invoice Paste */}
      <section
        aria-labelledby="ai-quick-drop-heading"
        className="rounded-2xl bg-[#F2EDE4] border border-[#E5DEC9] p-5"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 id="ai-quick-drop-heading" className="font-display text-lg font-extrabold text-[#1E1E1E]">
              {textMode === 'order-paste' ? 'Order & Invoice Paste' : 'AI Quick Drop'}
            </h1>
            <p className="text-xs text-[#5C5852] mt-0.5 leading-relaxed">
              {textMode === 'order-paste'
                ? 'Paste Blinkit, Swiggy, Zomato, or Amazon order text — auto-deducts from the right Salary Card.'
                : 'Type casual English or Hinglish — AI extracts expenses & auto-routes to your cards.'}
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-[#4A7C59] whitespace-nowrap shrink-0 pt-0.5">
            +25 XP
          </span>
        </div>

        {/* Mode Switcher */}
        <div
          role="tablist"
          aria-label="Text capture mode"
          className="mt-3.5 grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#FAF8F5] border border-[#E5DEC9]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={textMode === 'quick-drop'}
            onClick={() => {
              setTextMode('quick-drop');
              setTextError(null);
            }}
            className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              textMode === 'quick-drop'
                ? 'bg-[#1E1E1E] text-[#FAF8F5]'
                : 'text-[#5C5852] hover:text-[#1E1E1E]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Hinglish Drop</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={textMode === 'order-paste'}
            onClick={() => {
              setTextMode('order-paste');
              setTextError(null);
            }}
            className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              textMode === 'order-paste'
                ? 'bg-[#1E1E1E] text-[#FAF8F5]'
                : 'text-[#5C5852] hover:text-[#1E1E1E]'
            }`}
          >
            <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Order / Invoice Paste</span>
          </button>
        </div>

        <form onSubmit={handleQuickParse} className="mt-3.5 space-y-3">
          <div>
            <label htmlFor="ai-quick-drop-input" className="sr-only">
              {textMode === 'order-paste'
                ? 'Paste Blinkit, Swiggy, Zomato, or Amazon order confirmation'
                : 'Describe your expenses in plain English or Hinglish'}
            </label>
            <textarea
              id="ai-quick-drop-input"
              rows={3}
              value={quickText}
              onChange={(e) => {
                setQuickText(e.target.value);
                if (textError) setTextError(null);
              }}
              placeholder={
                textMode === 'order-paste'
                  ? 'Paste Blinkit, Swiggy, Zomato, or Amazon order confirmation snippet here...'
                  : 'e.g. Spent 180 on iced latte at Starbucks, 90 on auto to college, and 450 impulse bought a lip tint'
              }
              disabled={isParsingText}
              className="w-full p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] text-sm text-[#1E1E1E] placeholder:text-[#8A847A] leading-relaxed focus:outline-none focus:border-[#D96B43] resize-none disabled:opacity-60"
            />
          </div>

          {textError && (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs text-[#A83A1C] bg-[#FDF1EC] border border-[#EBC7B8] rounded-xl px-3.5 py-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="flex-1 leading-relaxed">{textError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isParsingText}
            className="w-full h-12 rounded-xl bg-[#D96B43] hover:bg-[#BE5630] disabled:opacity-70 text-[#FAF8F5] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {isParsingText ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Parsing expenses...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>
                  {textMode === 'order-paste'
                    ? 'Extract Order & Deduct Card'
                    : 'Parse & Log Expenses'}
                </span>
              </>
            )}
          </button>
        </form>

        {/* Clickable Sample Prompts */}
        <div className="mt-4 pt-3.5 border-t border-[#E5DEC9]">
          <p className="text-[11px] font-semibold text-[#5C5852] mb-2">
            {textMode === 'order-paste' ? 'Tap a sample app order to test' : 'Tap a sample prompt to test'}
          </p>
          <div className="space-y-1.5">
            {(textMode === 'order-paste' ? SAMPLE_ORDER_SNIPPETS : SAMPLE_QUICK_PROMPTS).map(
              (sample, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setQuickText(sample);
                    setTextError(null);
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-xl bg-[#FAF8F5] hover:bg-[#EFE8DB] border border-[#E5DEC9] text-xs text-[#1E1E1E] leading-snug transition-colors cursor-pointer"
                >
                  “{sample}”
                </button>
              )
            )}
          </div>
        </div>
      </section>

      {/* 2. Multimodal UPI / Receipt Scanner (with PWA Share-Sheet Bridge info) */}
      <section
        aria-labelledby="receipt-scan-heading"
        className="rounded-2xl bg-[#F2EDE4] border border-[#E5DEC9] p-5"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 id="receipt-scan-heading" className="font-display text-base font-bold text-[#1E1E1E]">
              UPI &amp; Receipt Vision Scan
            </h2>
            <p className="text-xs text-[#5C5852] mt-0.5 leading-relaxed">
              Upload a GPay/PhonePe/Blinkit screenshot — or tap <strong>Share → BrokeNoMore</strong> on mobile PWA.
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-[#4A7C59] whitespace-nowrap shrink-0 pt-0.5">
            +40 XP
          </span>
        </div>

        <input
          ref={fileInputRef}
          id="receipt-file-input"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void processReceiptFile(file);
          }}
        />

        {!previewUrl ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`mt-4 rounded-xl border border-dashed p-5 text-center transition-colors ${
              isDragging
                ? 'border-[#D96B43] bg-[#FDF1EC]'
                : 'border-[#C9BEA8] bg-[#FAF8F5]'
            }`}
          >
            <Upload className="w-5 h-5 text-[#D96B43] mx-auto" aria-hidden="true" />
            <p className="text-xs font-semibold text-[#1E1E1E] mt-2">
              Upload or drag a payment screenshot
            </p>
            <p className="text-[11px] text-[#5C5852] mt-0.5">PNG, JPG or WebP up to 10 MB</p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-3 inline-flex items-center justify-center gap-1.5 px-4 h-11 rounded-xl bg-[#1E1E1E] hover:bg-[#33302C] text-[#FAF8F5] text-xs font-semibold transition-colors cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Choose Screenshot</span>
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="relative rounded-xl overflow-hidden border border-[#E5DEC9] bg-[#FAF8F5]">
              <img
                src={previewUrl}
                alt="Uploaded receipt preview"
                className="w-full max-h-48 object-contain bg-[#FAF8F5]"
              />
              {isScanningReceipt && (
                <div className="absolute inset-0 bg-[#FAF8F5]/85 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 p-4">
                  <Loader2 className="w-6 h-6 text-[#D96B43] animate-spin" aria-hidden="true" />
                  <p className="text-xs font-semibold text-[#1E1E1E]">
                    Reading merchant &amp; ₹ total from screenshot...
                  </p>
                </div>
              )}
              {!isScanningReceipt && (
                <button
                  type="button"
                  onClick={handleDiscardReceipt}
                  aria-label="Remove uploaded receipt"
                  className="absolute top-2 right-2 min-h-[36px] min-w-[36px] rounded-lg bg-[#1E1E1E]/80 text-[#FAF8F5] flex items-center justify-center hover:bg-[#1E1E1E] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {receiptDraft && (
              <form
                onSubmit={handleConfirmReceipt}
                className="rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[#4A7C59]">
                    Extracted — review &amp; confirm
                  </p>
                  <span className="font-mono text-xs font-bold text-[#1E1E1E] tabular-nums">
                    {formatINR(Number(receiptDraft.amount) || 0)}
                  </span>
                </div>

                <div>
                  <label htmlFor="receipt-title" className="block text-[11px] font-semibold text-[#5C5852] mb-1">
                    Merchant / Payee
                  </label>
                  <input
                    id="receipt-title"
                    type="text"
                    value={receiptDraft.title}
                    onChange={(e) => setReceiptDraft({ ...receiptDraft, title: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg bg-[#FAF8F5] border border-[#E5DEC9] text-sm text-[#1E1E1E] focus:outline-none focus:border-[#D96B43]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="receipt-amount" className="block text-[11px] font-semibold text-[#5C5852] mb-1">
                      Amount (₹)
                    </label>
                    <input
                      id="receipt-amount"
                      type="number"
                      inputMode="numeric"
                      value={receiptDraft.amount}
                      onChange={(e) => setReceiptDraft({ ...receiptDraft, amount: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg bg-[#FAF8F5] border border-[#E5DEC9] font-mono text-sm tabular-nums text-[#1E1E1E] focus:outline-none focus:border-[#D96B43]"
                    />
                  </div>

                  <div>
                    <label htmlFor="receipt-card" className="block text-[11px] font-semibold text-[#5C5852] mb-1">
                      Deduct Salary Card
                    </label>
                    <select
                      id="receipt-card"
                      value={receiptDraft.cardId}
                      onChange={(e) =>
                        setReceiptDraft({
                          ...receiptDraft,
                          cardId: e.target.value,
                        })
                      }
                      className="w-full h-10 px-2.5 rounded-lg bg-[#FAF8F5] border border-[#E5DEC9] text-xs font-medium text-[#1E1E1E] focus:outline-none focus:border-[#D96B43]"
                    >
                      {cards.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2.5 min-h-[40px] text-xs font-medium text-[#1E1E1E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={receiptDraft.isImpulse}
                    onChange={(e) =>
                      setReceiptDraft({ ...receiptDraft, isImpulse: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#D96B43] rounded"
                  />
                  <span>Mark as an impulse purchase</span>
                </label>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    className="flex-1 h-11 rounded-xl bg-[#4A7C59] hover:bg-[#3C6648] text-[#FAF8F5] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Save Receipt (+40 XP)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDiscardReceipt}
                    className="px-4 h-11 rounded-xl border border-[#E5DEC9] text-xs font-semibold text-[#5C5852] hover:text-[#1E1E1E] transition-colors cursor-pointer"
                  >
                    Discard
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {receiptError && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 text-xs text-[#A83A1C] bg-[#FDF1EC] border border-[#EBC7B8] rounded-xl px-3.5 py-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="flex-1 leading-relaxed">{receiptError}</span>
          </div>
        )}
      </section>

      {/* 3. Manual Fallback Form */}
      <section aria-labelledby="manual-entry-heading" className="pt-1">
        <div className="flex items-baseline justify-between mb-3">
          <h2 id="manual-entry-heading" className="font-display text-base font-bold text-[#1E1E1E]">
            Manual Quick Entry
          </h2>
          <span className="font-mono text-xs text-[#5C5852]">+10 XP</span>
        </div>

        <form onSubmit={handleManualSubmit} className="space-y-3">
          {manualError && (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs text-[#A83A1C] bg-[#FDF1EC] border border-[#EBC7B8] rounded-xl px-3.5 py-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{manualError}</span>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <label htmlFor="manual-title" className="block text-xs font-semibold text-[#5C5852] mb-1">
                What did you spend on?
              </label>
              <input
                id="manual-title"
                type="text"
                value={manualTitle}
                onChange={(e) => {
                  setManualTitle(e.target.value);
                  if (manualError) setManualError(null);
                }}
                placeholder="e.g. Filter Coffee"
                className="w-full h-11 px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] text-sm text-[#1E1E1E] placeholder:text-[#8A847A] focus:outline-none focus:border-[#D96B43]"
              />
            </div>

            <div>
              <label htmlFor="manual-amount" className="block text-xs font-semibold text-[#5C5852] mb-1">
                Amount (₹)
              </label>
              <input
                id="manual-amount"
                type="number"
                inputMode="numeric"
                min={1}
                value={manualAmount}
                onChange={(e) => {
                  setManualAmount(e.target.value);
                  if (manualError) setManualError(null);
                }}
                placeholder="65"
                className="w-full h-11 px-3 rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] font-mono text-sm tabular-nums text-[#1E1E1E] placeholder:text-[#8A847A] focus:outline-none focus:border-[#D96B43]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 items-end">
            <div>
              <label htmlFor="manual-category" className="block text-xs font-semibold text-[#5C5852] mb-1">
                Category
              </label>
              <select
                id="manual-category"
                value={manualCategory}
                onChange={(e) => setManualCategory(e.target.value as ExpenseCategory)}
                className="w-full h-11 px-3 rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] text-xs font-medium text-[#1E1E1E] focus:outline-none focus:border-[#D96B43]"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 h-11 px-3 rounded-xl bg-[#F2EDE4]/70 border border-[#E5DEC9] text-xs font-medium text-[#1E1E1E] cursor-pointer">
              <input
                type="checkbox"
                checked={manualImpulse}
                onChange={(e) => setManualImpulse(e.target.checked)}
                className="w-4 h-4 accent-[#D96B43] rounded"
              />
              <span>Impulse spend</span>
            </label>
          </div>

          {matchedManualCard && (
            <p className="text-[11px] text-[#5C5852]">
              Auto-deducts from <strong className="text-[#1E1E1E]">{matchedManualCard.name}</strong> card.
            </p>
          )}

          <button
            type="submit"
            className="w-full h-12 rounded-xl bg-[#1E1E1E] hover:bg-[#33302C] text-[#FAF8F5] text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Manual Expense</span>
          </button>
        </form>
      </section>
    </div>
  );
}
