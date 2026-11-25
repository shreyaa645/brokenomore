import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  ClipboardPaste,
  FileSpreadsheet,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Plus,
  Receipt,
  Sparkles,
  Upload,
  Users,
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
import { liquidTapProps } from '../utils/liquidGlass';
import { findMatchingCardForCategory } from '../utils/upi';
import { MechanicalNeedImpulseToggle } from './HardwarePrimitives';

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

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

const SAMPLE_BANK_SMS_ALERT =
  'Rs 240.00 debited via UPI to SWIGGY (Ref 432918210)\nRs 85.00 debited via UPI to THIRD WAVE COFFEE\nRs 120.00 debited via UPI to UBER INDIA AUTO';

export function AiDropTab({
  cards,
  sharedReceiptFile,
  sharedTextPayload,
  onConsumeSharedPayload,
  onOpenStatementImport,
  onAddParsedTransactions,
}: AiDropTabProps) {
  const [textMode, setTextMode] = useState<'quick-drop' | 'order-paste'>('quick-drop');
  const [quickText, setQuickText] = useState('');
  const [isParsingText, setIsParsingText] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);

  const [speechSupported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const voiceBaseTextRef = useRef('');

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
    isSplit: boolean;
    splitOwed: string;
  } | null>(null);

  const [manualTitle, setManualTitle] = useState('');
  const [manualAmount, setManualAmount] = useState('');
  const [manualCategory, setManualCategory] = useState<ExpenseCategory>('Food & Delivery');
  const [manualImpulse, setManualImpulse] = useState(false);
  const [manualSplit, setManualSplit] = useState(false);
  const [manualSplitOwed, setManualSplitOwed] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop error on unmount
      }
    };
  }, []);

  const handleToggleVoice = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setIsListening(false);
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = 'en-IN';
      recognition.interimResults = true;
      recognition.continuous = false;
      voiceBaseTextRef.current = quickText.trim();
      setTextMode('quick-drop');
      setTextError(null);

      recognition.onresult = (event) => {
        const transcripts: string[] = [];
        for (let i = 0; i < event.results.length; i++) {
          const chunk = event.results[i]?.[0]?.transcript?.trim();
          if (chunk) transcripts.push(chunk);
        }
        const spoken = transcripts.join(' ').trim();
        const combined = voiceBaseTextRef.current
          ? `${voiceBaseTextRef.current} ${spoken}`.trim()
          : spoken;
        setQuickText(combined);
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error === 'not-allowed') {
          setTextError('Microphone permission was blocked. Allow mic access or type below.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setTextError('Could not start voice capture on this browser.');
    }
  };

  const handlePasteBankSms = async () => {
    setTextMode('quick-drop');
    setTextError(null);
    let pasted = '';
    if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
      try {
        const clip = (await navigator.clipboard.readText()).trim();
        if (clip && /(?:rs\.?|inr|₹|debited|upi)/i.test(clip)) {
          pasted = clip;
        }
      } catch {
        // Clipboard permission denied or unavailable; fall back to realistic Indian Bank SMS sample
      }
    }
    setQuickText(pasted || SAMPLE_BANK_SMS_ALERT);
  };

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
          isSplit: false,
          splitOwed: '',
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

    let netAmount = validation.parsedAmount;
    let splitOwed: number | undefined;
    if (receiptDraft.isSplit) {
      const owedNum = Math.round(Number(receiptDraft.splitOwed));
      if (!Number.isFinite(owedNum) || owedNum <= 0 || owedNum >= validation.parsedAmount) {
        setReceiptError(
          `Owed Back ₹ must be between ₹1 and ${formatINR(validation.parsedAmount - 1)}.`
        );
        return;
      }
      netAmount = validation.parsedAmount - owedNum;
      splitOwed = owedNum;
    }

    onAddParsedTransactions(
      [
        {
          title: validation.cleanTitle,
          amount: netAmount,
          category: receiptDraft.category,
          cardId: receiptDraft.cardId,
          isImpulse: receiptDraft.isImpulse,
          ...(splitOwed ? { splitOwed } : {}),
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

    let netAmount = validation.parsedAmount;
    let splitOwed: number | undefined;
    if (manualSplit) {
      const owedNum = Math.round(Number(manualSplitOwed));
      if (!Number.isFinite(owedNum) || owedNum <= 0 || owedNum >= validation.parsedAmount) {
        setManualError(
          `Owed Back ₹ must be between ₹1 and ${formatINR(validation.parsedAmount - 1)}.`
        );
        return;
      }
      netAmount = validation.parsedAmount - owedNum;
      splitOwed = owedNum;
    }

    setManualError(null);
    onAddParsedTransactions(
      [
        {
          title: validation.cleanTitle,
          amount: netAmount,
          category: manualCategory,
          isImpulse: manualImpulse,
          ...(splitOwed ? { splitOwed } : {}),
        },
      ],
      'manual'
    );
    setManualTitle('');
    setManualAmount('');
    setManualImpulse(false);
    setManualSplit(false);
    setManualSplitOwed('');
  };

  const matchedManualCard = findMatchingCardForCategory(cards, manualCategory);

  return (
    <div className="px-4 sm:px-5 py-4 sm:py-5 space-y-5">
      {/* Bank Statement Auto-Importer Banner */}
      <button
        type="button"
        onClick={onOpenStatementImport}
        className="w-full text-left rounded-[20px] glass-btn p-4 flex items-center gap-3.5 cursor-pointer"
      >
        <div className="w-10 h-10 rounded-xl bg-[var(--hw-sage-soft)] border border-[var(--hw-sage-border)] flex items-center justify-center text-[var(--hw-sage)] shrink-0">
          <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="font-display text-sm font-bold text-[var(--hw-ink)]">
            Import Bank Statement (.csv / .pdf)
          </p>
          <p className="text-[11px] text-[var(--hw-sage)] mt-0.5">
            Auto-map debits to Salary Cards &amp; catch subscription leaks · +100 XP
          </p>
        </div>
      </button>

      {/* 1. AI Quick Drop + Quick Order / Email Invoice Paste */}
      <section aria-labelledby="ai-quick-drop-heading" className="hw-module p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1
              id="ai-quick-drop-heading"
              className="font-display text-lg font-bold text-[var(--hw-ink)]"
            >
              {textMode === 'order-paste' ? 'Order & Invoice Paste' : 'AI Quick Drop'}
            </h1>
            <p className="text-xs text-[var(--hw-ink-muted)] mt-0.5 leading-relaxed">
              {textMode === 'order-paste'
                ? 'Paste Blinkit, Swiggy, Zomato, or Amazon order text — auto-deducts from the right Salary Card.'
                : 'Type casual English or Hinglish — AI extracts expenses & auto-routes to your cards.'}
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-[var(--hw-sage)] whitespace-nowrap shrink-0 pt-0.5">
            +25 XP
          </span>
        </div>

        {/* Mode Switcher */}
        <div
          role="tablist"
          aria-label="Text capture mode"
          className="mt-4 grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--hw-surface-alt)] border border-[var(--hw-border)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={textMode === 'quick-drop'}
            onClick={() => {
              setTextMode('quick-drop');
              setTextError(null);
            }}
            className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              textMode === 'quick-drop'
                ? 'bg-[var(--hw-surface)] text-[var(--hw-ink)] shadow-xs'
                : 'text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)]'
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
            className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              textMode === 'order-paste'
                ? 'bg-[var(--hw-surface)] text-[var(--hw-ink)] shadow-xs'
                : 'text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)]'
            }`}
          >
            <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Order / Invoice Paste</span>
          </button>
        </div>

        <form onSubmit={handleQuickParse} className="mt-3.5 space-y-3">
          <div className="relative">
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
                  : 'e.g. 120 auto aur 85 cold coffee, or paste bank UPI debit SMS...'
              }
              disabled={isParsingText}
              className={`w-full p-3.5 ${speechSupported ? 'pr-13' : ''} rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] text-sm text-[var(--hw-ink)] placeholder:text-[var(--hw-ink-subtle)] leading-relaxed focus:outline-none focus:border-[var(--hw-amber)] resize-none disabled:opacity-60`}
            />

            {speechSupported && (
              <button
                type="button"
                data-testid="voice-logger-btn"
                onClick={handleToggleVoice}
                {...liquidTapProps(12)}
                aria-label={isListening ? 'Stop voice note recording' : 'Record Hinglish voice note'}
                aria-pressed={isListening}
                className={`absolute top-2.5 right-2.5 w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-all ${
                  isListening
                    ? 'glass-btn-amber ring-4 ring-[#E57A44]/25 dark:ring-[#93C572]/30'
                    : 'glass-btn'
                }`}
              >
                {isListening ? (
                  <MicOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Mic className="w-4 h-4 text-[#E57A44] dark:text-[#93C572]" aria-hidden="true" />
                )}
              </button>
            )}
          </div>

          {isListening && (
            <p className="text-xs font-semibold text-[#E56B2D] dark:text-[#93C572] flex items-center gap-1.5">
              <Mic className="w-3.5 h-3.5 animate-pulse" aria-hidden="true" />
              <span>Listening (Hinglish · en-IN)... speak amounts &amp; items</span>
            </p>
          )}

          {/* 1-Tap Bank SMS Paste Shortcut */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              data-testid="paste-bank-sms-chip"
              onClick={() => void handlePasteBankSms()}
              {...liquidTapProps(10)}
              className="h-9 px-3 rounded-full glass-btn text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <MessageSquareText className="w-3.5 h-3.5 text-[var(--hw-sage)] shrink-0" aria-hidden="true" />
              <span>Paste Bank SMS</span>
            </button>

            {quickText.trim().length > 0 && (
              <button
                type="button"
                onClick={() => setQuickText('')}
                className="text-[11px] font-medium text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)] px-2 py-1 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          {textError && (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs text-[var(--hw-danger)] bg-[var(--hw-danger-soft)] border border-[var(--hw-danger-border)] rounded-xl px-3.5 py-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="flex-1 leading-relaxed">{textError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isParsingText}
            {...liquidTapProps(12)}
            className="w-full h-12 rounded-xl glass-btn-amber disabled:opacity-70 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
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
        <div className="mt-4 pt-4 border-t border-[var(--hw-border)]">
          <p className="text-[11px] font-semibold text-[var(--hw-ink-muted)] mb-2">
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
                  className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[var(--hw-surface-subtle)] hover:bg-[var(--hw-surface-alt)] border border-[var(--hw-border)] text-xs text-[var(--hw-ink)] leading-snug transition-colors cursor-pointer"
                >
                  “{sample}”
                </button>
              )
            )}
          </div>
        </div>
      </section>

      {/* 2. Multimodal UPI / Receipt Scanner */}
      <section aria-labelledby="receipt-scan-heading" className="hw-module p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2
              id="receipt-scan-heading"
              className="font-display text-base font-bold text-[var(--hw-ink)]"
            >
              UPI &amp; Receipt Vision Scan
            </h2>
            <p className="text-xs text-[var(--hw-ink-muted)] mt-0.5 leading-relaxed">
              Upload a GPay/PhonePe/Blinkit screenshot — or tap <strong>Share → BrokeNoMore</strong> on mobile PWA.
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-[var(--hw-sage)] whitespace-nowrap shrink-0 pt-0.5">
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
            className={`mt-4 rounded-2xl border border-dashed p-5 text-center transition-colors ${
              isDragging
                ? 'border-[var(--hw-amber)] bg-[var(--hw-amber-soft)]'
                : 'border-[var(--hw-border-strong)] bg-[var(--hw-surface-subtle)]'
            }`}
          >
            <Upload className="w-5 h-5 text-[var(--hw-amber-deep)] dark:text-[var(--hw-amber)] mx-auto" aria-hidden="true" />
            <p className="text-xs font-semibold text-[var(--hw-ink)] mt-2">
              Upload or drag a payment screenshot
            </p>
            <p className="text-[11px] text-[var(--hw-ink-muted)] mt-0.5">PNG, JPG or WebP up to 10 MB</p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-3 inline-flex items-center justify-center gap-1.5 px-4 h-11 rounded-xl glass-btn-dark text-xs font-semibold cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Choose Screenshot</span>
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="relative rounded-2xl overflow-hidden border border-[var(--hw-border)] bg-[var(--hw-surface-subtle)]">
              <img
                src={previewUrl}
                alt="Uploaded receipt preview"
                className="w-full max-h-48 object-contain"
              />
              {isScanningReceipt && (
                <div className="absolute inset-0 bg-[var(--hw-surface)]/85 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 p-4">
                  <Loader2 className="w-6 h-6 text-[var(--hw-amber-deep)] animate-spin" aria-hidden="true" />
                  <p className="text-xs font-semibold text-[var(--hw-ink)]">
                    Reading merchant &amp; ₹ total from screenshot...
                  </p>
                </div>
              )}
              {!isScanningReceipt && (
                <button
                  type="button"
                  onClick={handleDiscardReceipt}
                  aria-label="Remove uploaded receipt"
                  className="absolute top-2 right-2 min-h-[36px] min-w-[36px] rounded-lg bg-[#181818]/80 text-[#FAF9F6] flex items-center justify-center hover:bg-[#181818] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {receiptDraft && (
              <form
                onSubmit={handleConfirmReceipt}
                className="rounded-2xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[var(--hw-sage)]">
                    Extracted — review &amp; confirm
                  </p>
                  <span className="font-mono text-xs font-bold text-[var(--hw-ink)] tabular-nums">
                    {formatINR(Number(receiptDraft.amount) || 0)}
                  </span>
                </div>

                <div>
                  <label htmlFor="receipt-title" className="block text-[11px] font-semibold text-[var(--hw-ink-muted)] mb-1">
                    Merchant / Payee
                  </label>
                  <input
                    id="receipt-title"
                    type="text"
                    value={receiptDraft.title}
                    onChange={(e) => setReceiptDraft({ ...receiptDraft, title: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] text-sm text-[var(--hw-ink)] focus:outline-none focus:border-[var(--hw-amber)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="receipt-amount" className="block text-[11px] font-semibold text-[var(--hw-ink-muted)] mb-1">
                      Amount (₹)
                    </label>
                    <input
                      id="receipt-amount"
                      type="number"
                      inputMode="numeric"
                      value={receiptDraft.amount}
                      onChange={(e) => setReceiptDraft({ ...receiptDraft, amount: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] font-mono text-sm tabular-nums text-[var(--hw-ink)] focus:outline-none focus:border-[var(--hw-amber)]"
                    />
                  </div>

                  <div>
                    <label htmlFor="receipt-card" className="block text-[11px] font-semibold text-[var(--hw-ink-muted)] mb-1">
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
                      className="w-full h-10 px-2.5 rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] text-xs font-medium text-[var(--hw-ink)] focus:outline-none focus:border-[var(--hw-amber)]"
                    >
                      {cards.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <MechanicalNeedImpulseToggle
                  isImpulse={receiptDraft.isImpulse}
                  onChange={(next) => setReceiptDraft({ ...receiptDraft, isImpulse: next })}
                />

                {/* Optional Split Bill / Udhaar in Receipt Review */}
                <div className="rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] p-3 space-y-2">
                  <label className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--hw-ink)] cursor-pointer">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[var(--hw-sage)]" aria-hidden="true" />
                      <span>Split Bill (Udhaar)</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={receiptDraft.isSplit}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const total = Math.round(Number(receiptDraft.amount)) || 0;
                        setReceiptDraft({
                          ...receiptDraft,
                          isSplit: checked,
                          splitOwed: checked && total > 1 ? String(Math.round(total / 2)) : '',
                        });
                      }}
                      className="w-4 h-4 accent-[#E57A44] dark:accent-[#93C572]"
                    />
                  </label>
                  {receiptDraft.isSplit && (
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={receiptDraft.splitOwed}
                        onChange={(e) =>
                          setReceiptDraft({ ...receiptDraft, splitOwed: e.target.value })
                        }
                        placeholder="Owed Back ₹"
                        aria-label="Owed Back amount in INR"
                        className="flex-1 h-9 px-3 rounded-lg bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] font-mono text-xs tabular-nums text-[var(--hw-ink)]"
                      />
                      <span className="font-mono text-[10.5px] text-[var(--hw-ink-muted)] whitespace-nowrap">
                        Your share:{' '}
                        <strong className="text-[var(--hw-ink)]">
                          {formatINR(
                            Math.max(
                              0,
                              (Math.round(Number(receiptDraft.amount)) || 0) -
                                (Math.round(Number(receiptDraft.splitOwed)) || 0)
                            )
                          )}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    {...liquidTapProps(12)}
                    className="flex-1 h-11 rounded-xl glass-btn-sage text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Save Receipt (+40 XP)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDiscardReceipt}
                    className="px-4 h-11 rounded-xl glass-btn text-xs font-semibold cursor-pointer"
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
            className="mt-3 flex items-start gap-2 text-xs text-[var(--hw-danger)] bg-[var(--hw-danger-soft)] border border-[var(--hw-danger-border)] rounded-xl px-3.5 py-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="flex-1 leading-relaxed">{receiptError}</span>
          </div>
        )}
      </section>

      {/* 3. Manual Fallback Form */}
      <section aria-labelledby="manual-entry-heading" className="hw-module p-5">
        <div className="flex items-baseline justify-between mb-3.5">
          <h2 id="manual-entry-heading" className="font-display text-base font-bold text-[var(--hw-ink)]">
            Manual Quick Entry
          </h2>
          <span className="font-mono text-xs text-[var(--hw-ink-muted)]">+10 XP</span>
        </div>

        <form onSubmit={handleManualSubmit} className="space-y-3">
          {manualError && (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs text-[var(--hw-danger)] bg-[var(--hw-danger-soft)] border border-[var(--hw-danger-border)] rounded-xl px-3.5 py-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{manualError}</span>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <label htmlFor="manual-title" className="block text-xs font-semibold text-[var(--hw-ink-muted)] mb-1">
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
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] text-sm text-[var(--hw-ink)] placeholder:text-[var(--hw-ink-subtle)] focus:outline-none focus:border-[var(--hw-amber)]"
              />
            </div>

            <div>
              <label htmlFor="manual-amount" className="block text-xs font-semibold text-[var(--hw-ink-muted)] mb-1">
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
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] font-mono text-sm tabular-nums text-[var(--hw-ink)] placeholder:text-[var(--hw-ink-subtle)] focus:outline-none focus:border-[var(--hw-amber)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 items-end">
            <div>
              <label htmlFor="manual-category" className="block text-xs font-semibold text-[var(--hw-ink-muted)] mb-1">
                Category
              </label>
              <select
                id="manual-category"
                value={manualCategory}
                onChange={(e) => setManualCategory(e.target.value as ExpenseCategory)}
                className="w-full h-11 px-3 rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] text-xs font-medium text-[var(--hw-ink)] focus:outline-none focus:border-[var(--hw-amber)]"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-semibold text-[var(--hw-ink-muted)] mb-1">
                Spend Type
              </span>
              <MechanicalNeedImpulseToggle
                isImpulse={manualImpulse}
                onChange={setManualImpulse}
              />
            </div>
          </div>

          {/* Optional Split Bill / Udhaar in Manual Quick Entry */}
          <div className="rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] p-3 space-y-2">
            <label className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--hw-ink)] cursor-pointer">
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[var(--hw-sage)]" aria-hidden="true" />
                <span>Split Bill (Track Udhaar)</span>
              </span>
              <input
                type="checkbox"
                data-testid="manual-split-toggle"
                checked={manualSplit}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setManualSplit(checked);
                  const total = Math.round(Number(manualAmount)) || 0;
                  if (checked && total > 1 && !manualSplitOwed) {
                    setManualSplitOwed(String(Math.round(total / 2)));
                  }
                }}
                className="w-4 h-4 accent-[#E57A44] dark:accent-[#93C572]"
              />
            </label>

            {manualSplit && (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  data-testid="manual-split-owed-input"
                  value={manualSplitOwed}
                  onChange={(e) => {
                    setManualSplitOwed(e.target.value);
                    if (manualError) setManualError(null);
                  }}
                  placeholder="Owed Back ₹"
                  aria-label="Owed Back amount in INR"
                  className="flex-1 h-10 px-3 rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] font-mono text-xs tabular-nums text-[var(--hw-ink)] focus:outline-none focus:border-[var(--hw-amber)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const total = Math.round(Number(manualAmount)) || 0;
                    if (total > 1) setManualSplitOwed(String(Math.round(total / 2)));
                  }}
                  className="h-10 px-3 rounded-full glass-btn text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  50/50
                </button>
              </div>
            )}
          </div>

          {matchedManualCard && (
            <p className="text-[11px] text-[var(--hw-ink-muted)]">
              Auto-deducts{' '}
              {manualSplit && Number(manualAmount) > Number(manualSplitOwed)
                ? `${formatINR(Math.round(Number(manualAmount) - Number(manualSplitOwed)))} (your share)`
                : ''}{' '}
              from <strong className="text-[var(--hw-ink)]">{matchedManualCard.name}</strong> card.
            </p>
          )}

          <button
            type="submit"
            {...liquidTapProps(12)}
            className="w-full h-12 rounded-xl glass-btn-dark text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Manual Expense</span>
          </button>
        </form>
      </section>
    </div>
  );
}
