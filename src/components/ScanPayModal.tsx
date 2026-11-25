import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ExternalLink,
  ImageUp,
  Keyboard,
  Loader2,
  QrCode,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import type {
  ExpenseCategory,
  ParsedUpiQr,
  SalaryCard,
  SalaryCardBalance,
} from '../types';
import {
  buildUpiDeepLink,
  findMatchingCardForCategory,
  parseUpiUri,
  resolveAutoCardRoute,
} from '../utils/upi';
import { formatINR } from '../utils/finance';
import { liquidTapProps } from '../utils/liquidGlass';
import { classifyMerchantWithAi, GeminiServiceError } from '../services/geminiService';
import { MechanicalNeedImpulseToggle } from './HardwarePrimitives';

interface ScanPayModalProps {
  isOpen: boolean;
  preselectedCardId?: string | null;
  cards: SalaryCard[];
  cardBalances: SalaryCardBalance[];
  merchantMemory: Record<string, string>;
  onClose: () => void;
  onCompletePayment: (payload: {
    title: string;
    amount: number;
    category: ExpenseCategory;
    cardId: string;
    vpa: string;
    isImpulse: boolean;
    splitOwed?: number;
  }) => void;
}

const SAMPLE_QR_CHIPS = [
  {
    label: 'Third Wave (VPA Memory)',
    uri: 'upi://pay?pa=thirdwave@okhdfcbank&pn=Third%20Wave%20Coffee&mc=5814&am=260',
  },
  {
    label: 'Uber Auto (MCC 4121)',
    uri: 'upi://pay?pa=uber.rides@okaxis&pn=Uber%20India%20Auto&mc=4121&am=145',
  },
  {
    label: 'ramesh.chai@okicici (AI Layer 3)',
    uri: 'upi://pay?pa=ramesh.chai@okicici&pn=Ramesh%20Chai%20Tapri',
  },
];

export function ScanPayModal({
  isOpen,
  preselectedCardId,
  cards,
  cardBalances,
  merchantMemory,
  onClose,
  onCompletePayment,
}: ScanPayModalProps) {
  const scannerDomId = useId().replace(/:/g, '');
  const [inputMode, setInputMode] = useState<'paste' | 'camera' | 'upload'>('paste');
  const [rawInput, setRawInput] = useState('');
  const [parsedQr, setParsedQr] = useState<ParsedUpiQr | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string>(
    preselectedCardId ?? cards[0]?.id ?? ''
  );
  const [resolvedCategory, setResolvedCategory] = useState<ExpenseCategory>('Essentials');
  const [routeBadge, setRouteBadge] = useState<string>('');
  const [routeReason, setRouteReason] = useState<string>('');
  const [isClassifying, setIsClassifying] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [isImpulse, setIsImpulse] = useState(false);
  const [isSplitBill, setIsSplitBill] = useState(false);
  const [splitOwedInput, setSplitOwedInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [launchedReceipt, setLaunchedReceipt] = useState<{
    upiLink: string;
    qrDataUrl: string;
    payeeName: string;
    amount: number;
    splitOwed?: number;
    cardName: string;
  } | null>(null);

  const html5QrRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = async () => {
    if (html5QrRef.current) {
      try {
        await html5QrRef.current.stop();
        html5QrRef.current.clear();
      } catch {
        // Ignore stop error if already stopped
      }
      html5QrRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen) {
      void stopCamera();
    }
    return () => {
      void stopCamera();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const balanceMap = new Map(cardBalances.map((b) => [b.card.id, b]));
  const selectedBalance = balanceMap.get(selectedCardId) ?? cardBalances[0] ?? null;

  const handleDecodeUpiString = async (raw: string) => {
    setError(null);
    const decoded = parseUpiUri(raw);
    if (!decoded) {
      setError('Could not read a valid UPI ID or upi://pay QR string. Try a sample chip below.');
      return;
    }

    setParsedQr(decoded);
    setAmountInput(decoded.amount ? String(decoded.amount) : '');
    setRouteReason('');

    const autoRoute = resolveAutoCardRoute({
      vpa: decoded.vpa,
      mcc: decoded.mcc,
      cards,
      merchantMemory,
    });

    if (preselectedCardId && autoRoute.layer !== 'vpa-memory') {
      const preCard = cards.find((c) => c.id === preselectedCardId);
      if (preCard) {
        setSelectedCardId(preCard.id);
        setResolvedCategory(preCard.categories[0] ?? 'Essentials');
        setRouteBadge(`Selected Card · ${preCard.name}`);
        return;
      }
    }

    if (autoRoute.layer === 'vpa-memory' && autoRoute.card) {
      setSelectedCardId(autoRoute.card.id);
      setResolvedCategory(autoRoute.category);
      setRouteBadge(autoRoute.label);
      setRouteReason(`Remembered from your previous UPI payment to ${decoded.vpa}.`);
      return;
    }

    if (autoRoute.layer === 'mcc-code' && autoRoute.card) {
      setSelectedCardId(autoRoute.card.id);
      setResolvedCategory(autoRoute.category);
      setRouteBadge(autoRoute.label);
      setRouteReason(`Mapped ISO 18245 merchant code ${decoded.mcc} automatically.`);
      return;
    }

    setIsClassifying(true);
    setRouteBadge('Layer 3 · AI Smart Inference');
    try {
      const aiResult = await classifyMerchantWithAi({
        payeeName: decoded.payeeName,
        vpa: decoded.vpa,
        cardNames: cards.map((c) => c.name),
      });
      const matched =
        findMatchingCardForCategory(cards, aiResult.category, aiResult.suggestedCardName) ??
        cards[0];
      if (matched) setSelectedCardId(matched.id);
      setResolvedCategory(aiResult.category);
      setIsImpulse(aiResult.isImpulse);
      setRouteReason(aiResult.reason);
    } catch (err) {
      const fallback = findMatchingCardForCategory(cards, 'Essentials') ?? cards[0];
      if (fallback) setSelectedCardId(fallback.id);
      setResolvedCategory('Essentials');
      setRouteReason(
        err instanceof GeminiServiceError
          ? `${err.message} Defaulted to ${fallback?.name ?? 'first card'} (you can switch below).`
          : 'Defaulted to your primary card — switch below if needed.'
      );
    } finally {
      setIsClassifying(false);
    }
  };

  const handleStartCamera = async () => {
    setError(null);
    await stopCamera();
    setCameraActive(true);
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const qr = new Html5Qrcode(scannerDomId);
      html5QrRef.current = qr;
      await qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          void stopCamera();
          setRawInput(decodedText);
          void handleDecodeUpiString(decodedText);
        },
        () => {}
      );
    } catch {
      setCameraActive(false);
      setError(
        'Camera access unavailable on this device/browser. Upload a QR screenshot or paste a UPI ID instead.'
      );
    }
  };

  const handleUploadQrImage = async (file: File) => {
    setError(null);
    try {
      if ('BarcodeDetector' in window) {
        const DetectorCtor = (
          window as unknown as {
            BarcodeDetector: new (opts: { formats: string[] }) => {
              detect: (src: ImageBitmap) => Promise<Array<{ rawValue?: string }>>;
            };
          }
        ).BarcodeDetector;
        const bitmap = await createImageBitmap(file);
        const detector = new DetectorCtor({ formats: ['qr_code'] });
        const codes = await detector.detect(bitmap);
        const hit = codes.find((c) => c.rawValue)?.rawValue;
        if (hit) {
          setRawInput(hit);
          await handleDecodeUpiString(hit);
          return;
        }
      }

      const { Html5Qrcode } = await import('html5-qrcode');
      const qr = new Html5Qrcode(`${scannerDomId}-file`);
      const decodedText = await qr.scanFile(file, false);
      qr.clear();
      setRawInput(decodedText);
      await handleDecodeUpiString(decodedText);
    } catch {
      setError('No readable UPI QR code found in that image. Try a clearer QR or paste the UPI ID.');
    }
  };

  const handleConfirmPay = async (e: FormEvent) => {
    e.preventDefault();
    if (!parsedQr) return;
    const amountNum = Math.round(Number(amountInput));
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setError('Enter a valid payment amount in ₹ greater than 0.');
      return;
    }
    const targetCard = cards.find((c) => c.id === selectedCardId) ?? cards[0];
    if (!targetCard) return;

    let netShare = amountNum;
    let splitOwed: number | undefined;
    if (isSplitBill) {
      const owedNum = Math.round(Number(splitOwedInput));
      if (!Number.isFinite(owedNum) || owedNum <= 0 || owedNum >= amountNum) {
        setError(`Owed Back ₹ must be between ₹1 and ${formatINR(amountNum - 1)}.`);
        return;
      }
      netShare = amountNum - owedNum;
      splitOwed = owedNum;
    }

    const upiLink = buildUpiDeepLink({
      vpa: parsedQr.vpa,
      payeeName: parsedQr.payeeName,
      amount: amountNum,
      note: `${targetCard.name} via BrokeNoMore`,
    });

    onCompletePayment({
      title: parsedQr.payeeName,
      amount: netShare,
      category: resolvedCategory,
      cardId: targetCard.id,
      vpa: parsedQr.vpa,
      isImpulse,
      ...(splitOwed ? { splitOwed } : {}),
    });

    let qrDataUrl = '';
    try {
      qrDataUrl = await QRCode.toDataURL(upiLink, {
        width: 220,
        margin: 2,
        color: { dark: '#2A1B28', light: '#FAF8F5' },
      });
    } catch {
      qrDataUrl = '';
    }

    setLaunchedReceipt({
      upiLink,
      qrDataUrl,
      payeeName: parsedQr.payeeName,
      amount: netShare,
      splitOwed,
      cardName: targetCard.name,
    });

    if (/android|iphone|ipad|ipod/i.test(navigator.userAgent)) {
      window.location.href = upiLink;
    }
  };

  const resetForNext = () => {
    setParsedQr(null);
    setLaunchedReceipt(null);
    setAmountInput('');
    setRawInput('');
    setError(null);
    setRouteReason('');
    setIsImpulse(false);
    setIsSplitBill(false);
    setSplitOwedInput('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-pay-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[3px] p-0 sm:p-4"
    >
      <div className="w-full max-w-[430px] bg-[var(--hw-surface)] rounded-t-3xl sm:rounded-3xl border border-[var(--hw-border)] shadow-2xl max-h-[88dvh] flex flex-col overflow-hidden transition-colors duration-300">
        {/* Header */}
        <div className="px-4 sm:px-5 pt-4 sm:pt-5 pb-3 border-b border-[var(--hw-border)] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--hw-amber-text)]">
              Global UPI Auto-Router · +20 XP
            </p>
            <h2 id="scan-pay-title" className="font-display text-lg font-bold text-[var(--hw-ink)] mt-0.5">
              Scan &amp; Pay
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              void stopCamera();
              onClose();
            }}
            aria-label="Close Scan and Pay"
            className="min-h-[40px] min-w-[40px] -mr-1.5 -mt-0.5 flex items-center justify-center rounded-full text-[var(--hw-ink-muted)] hover:bg-[var(--hw-surface-alt)] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div id={`${scannerDomId}-file`} className="hidden" />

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

          {launchedReceipt ? (
            <div className="space-y-4 text-center">
              <div className="rounded-2xl bg-[var(--hw-sage-soft)] border border-[var(--hw-sage-border)] p-4 space-y-1">
                <CheckCircle2 className="w-6 h-6 text-[var(--hw-sage)] mx-auto" aria-hidden="true" />
                <p className="font-display text-sm font-bold text-[var(--hw-ink)]">
                  Deducted {formatINR(launchedReceipt.amount)} from {launchedReceipt.cardName}
                </p>
                <p className="text-xs text-[var(--hw-sage)]">
                  Payee: {launchedReceipt.payeeName}
                  {launchedReceipt.splitOwed
                    ? ` · ${formatINR(launchedReceipt.splitOwed)} added to Udhaar Owed`
                    : ' · VPA saved for instant 0ms routing next time'}
                </p>
              </div>

              {launchedReceipt.qrDataUrl && (
                <div className="rounded-2xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] p-4 inline-flex flex-col items-center">
                  <img
                    src={launchedReceipt.qrDataUrl}
                    alt={`UPI payment QR code for ${launchedReceipt.payeeName}`}
                    className="w-44 h-44 rounded-2xl border border-[var(--hw-border)] bg-[#FAF8F5]"
                  />
                  <p className="text-[11px] text-[var(--hw-ink-muted)] mt-2">
                    On desktop? Scan with GPay, PhonePe, or Paytm
                  </p>
                </div>
              )}

              <div className="space-y-2.5">
                <a
                  href={launchedReceipt.upiLink}
                  className="w-full h-12 rounded-full glass-btn-amber text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  <span>Open UPI App (GPay / PhonePe / Paytm)</span>
                </a>
                <button
                  type="button"
                  onClick={resetForNext}
                  className="w-full h-11 rounded-full glass-btn text-xs font-semibold cursor-pointer"
                >
                  Scan Another QR
                </button>
              </div>
            </div>
          ) : !parsedQr ? (
            <div className="space-y-4">
              <div
                role="tablist"
                aria-label="QR input method"
                className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--hw-surface-alt)] border border-[var(--hw-border)]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'paste'}
                  onClick={() => {
                    void stopCamera();
                    setInputMode('paste');
                  }}
                  className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    inputMode === 'paste'
                      ? 'bg-[var(--hw-surface)] text-[var(--hw-ink)] shadow-xs'
                      : 'text-[var(--hw-ink-muted)]'
                  }`}
                >
                  <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>UPI / QR</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'camera'}
                  onClick={() => {
                    setInputMode('camera');
                    void handleStartCamera();
                  }}
                  className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    inputMode === 'camera'
                      ? 'bg-[var(--hw-surface)] text-[var(--hw-ink)] shadow-xs'
                      : 'text-[var(--hw-ink-muted)]'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Camera</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'upload'}
                  onClick={() => {
                    void stopCamera();
                    setInputMode('upload');
                  }}
                  className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    inputMode === 'upload'
                      ? 'bg-[var(--hw-surface)] text-[var(--hw-ink)] shadow-xs'
                      : 'text-[var(--hw-ink-muted)]'
                  }`}
                >
                  <ImageUp className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Gallery</span>
                </button>
              </div>

              {inputMode === 'camera' && (
                <div className="space-y-3">
                  <div
                    id={scannerDomId}
                    className="w-full min-h-[220px] rounded-2xl overflow-hidden bg-[#141413] border border-[var(--hw-border)]"
                  />
                  {!cameraActive && (
                    <button
                      type="button"
                      onClick={() => void handleStartCamera()}
                      className="w-full h-11 rounded-xl glass-btn-dark text-xs font-semibold cursor-pointer"
                    >
                      Retry Camera Scanner
                    </button>
                  )}
                </div>
              )}

              {inputMode === 'upload' && (
                <div className="rounded-2xl border border-dashed border-[var(--hw-border-strong)] bg-[var(--hw-surface-subtle)] p-6 text-center space-y-3">
                  <QrCode className="w-6 h-6 text-[var(--hw-amber-deep)] dark:text-[var(--hw-amber)] mx-auto" aria-hidden="true" />
                  <p className="text-xs font-semibold text-[var(--hw-ink)]">
                    Pick a merchant QR photo from your gallery
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadQrImage(f);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-5 h-11 rounded-full glass-btn-dark text-xs font-semibold cursor-pointer"
                  >
                    Upload QR Image
                  </button>
                </div>
              )}

              {inputMode === 'paste' && (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="upi-paste-input"
                      className="block text-xs font-semibold text-[var(--hw-ink)] mb-1.5"
                    >
                      Paste UPI ID or <span className="font-mono">upi://pay</span> QR string
                    </label>
                    <input
                      id="upi-paste-input"
                      type="text"
                      value={rawInput}
                      onChange={(e) => {
                        setRawInput(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="e.g. ramesh.chai@okicici or upi://pay?pa=..."
                      className="w-full h-11 px-3.5 rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] font-mono text-xs text-[var(--hw-ink)] placeholder:text-[var(--hw-ink-subtle)] focus:outline-none focus:border-[var(--hw-amber)]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDecodeUpiString(rawInput)}
                    {...liquidTapProps(12)}
                    className="w-full h-12 rounded-full glass-btn-amber text-sm font-semibold cursor-pointer"
                  >
                    Auto-Route &amp; Continue
                  </button>
                </div>
              )}

              <div className="pt-3 border-t border-[var(--hw-border)] space-y-2">
                <p className="text-[11px] font-semibold text-[var(--hw-ink-muted)]">
                  Test 3-Layer Auto-Router with sample QRs
                </p>
                <div className="space-y-1.5">
                  {SAMPLE_QR_CHIPS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => {
                        setRawInput(chip.uri);
                        void handleDecodeUpiString(chip.uri);
                      }}
                      className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[var(--hw-surface-subtle)] hover:bg-[var(--hw-surface-alt)] border border-[var(--hw-border)] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                    >
                      <span className="text-xs font-semibold text-[var(--hw-ink)]">{chip.label}</span>
                      <Sparkles className="w-3.5 h-3.5 text-[var(--hw-amber-deep)] dark:text-[var(--hw-amber)] shrink-0" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleConfirmPay} className="space-y-4">
              <div className="rounded-2xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] text-[var(--hw-ink-muted)]">Paying Merchant</p>
                    <h3 className="font-display text-base font-bold text-[var(--hw-ink)] truncate">
                      {parsedQr.payeeName}
                    </h3>
                    <p className="font-mono text-[11px] text-[var(--hw-ink-muted)] truncate">{parsedQr.vpa}</p>
                  </div>
                  <button
                    type="button"
                    onClick={resetForNext}
                    className="text-xs font-semibold text-[var(--hw-amber-text)] hover:underline shrink-0 cursor-pointer"
                  >
                    Change QR
                  </button>
                </div>

                <div className="pt-2.5 border-t border-[var(--hw-border)]">
                  {isClassifying ? (
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--hw-amber-text)]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      <span>Matching the right Salary Card...</span>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p
                        data-testid="auto-route-badge"
                        className="text-xs font-bold text-[var(--hw-sage)]"
                      >
                        Auto-routed to: {selectedBalance?.card.name} (
                        {formatINR(selectedBalance?.remaining ?? 0)} left)
                      </p>
                      <p className="text-[11px] text-[var(--hw-ink-muted)]">
                        {routeBadge}
                        {routeReason ? ` · ${routeReason}` : ''}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="scan-pay-card-override"
                  className="block text-[11px] font-semibold text-[var(--hw-ink-muted)] mb-1"
                >
                  Salary Card (tap only if you want to switch)
                </label>
                <select
                  id="scan-pay-card-override"
                  value={selectedCardId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedCardId(nextId);
                    const nextCard = cards.find((c) => c.id === nextId);
                    if (nextCard?.categories[0]) {
                      setResolvedCategory(nextCard.categories[0]);
                    }
                  }}
                  className="w-full h-11 px-3 rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] text-xs font-semibold text-[var(--hw-ink)] focus:outline-none focus:border-[var(--hw-amber)]"
                >
                  {cardBalances.map((cb) => (
                    <option key={cb.card.id} value={cb.card.id}>
                      {cb.card.name} ({formatINR(cb.remaining)} left)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="scan-pay-amount"
                  className="block text-xs font-semibold text-[var(--hw-ink)] mb-1.5"
                >
                  Amount (₹ INR)
                </label>
                <input
                  id="scan-pay-amount"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Enter ₹ amount"
                  className="w-full h-14 px-4 rounded-2xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] font-mono text-2xl font-bold tabular-nums text-[var(--hw-ink)] focus:outline-none focus:border-[var(--hw-amber)]"
                />
              </div>

              <div>
                <span className="block text-[11px] font-semibold text-[var(--hw-ink-muted)] mb-1.5">
                  Spend Classification
                </span>
                <MechanicalNeedImpulseToggle isImpulse={isImpulse} onChange={setIsImpulse} />
              </div>

              {/* Split Bill / Udhaar Option */}
              <div className="rounded-2xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] p-3.5 space-y-2.5">
                <label className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--hw-ink)] cursor-pointer">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[var(--hw-sage)]" aria-hidden="true" />
                    <span>Split Bill with Friends (Udhaar)</span>
                  </span>
                  <input
                    type="checkbox"
                    data-testid="scan-pay-split-toggle"
                    checked={isSplitBill}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIsSplitBill(checked);
                      const total = Math.round(Number(amountInput)) || 0;
                      if (checked && total > 1 && !splitOwedInput) {
                        setSplitOwedInput(String(Math.round(total / 2)));
                      }
                    }}
                    className="w-4 h-4 accent-[#E57A44] dark:accent-[#93C572]"
                  />
                </label>

                {isSplitBill && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        data-testid="scan-pay-split-owed"
                        value={splitOwedInput}
                        onChange={(e) => {
                          setSplitOwedInput(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="Owed Back ₹"
                        aria-label="Owed Back amount in INR"
                        className="flex-1 h-10 px-3 rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] font-mono text-xs tabular-nums text-[var(--hw-ink)] focus:outline-none focus:border-[var(--hw-amber)]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const total = Math.round(Number(amountInput)) || 0;
                          if (total > 1) setSplitOwedInput(String(Math.round(total / 2)));
                        }}
                        className="h-10 px-3 rounded-full glass-btn text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        50/50
                      </button>
                    </div>
                    <p className="font-mono text-[10.5px] text-[var(--hw-ink-muted)] tabular-nums">
                      Card deducts your share:{' '}
                      <strong className="text-[var(--hw-ink)]">
                        {formatINR(
                          Math.max(
                            0,
                            (Math.round(Number(amountInput)) || 0) -
                              (Math.round(Number(splitOwedInput)) || 0)
                          )
                        )}
                      </strong>{' '}
                      · Udhaar tracked:{' '}
                      <strong className="text-[var(--hw-sage)]">
                        {formatINR(Math.max(0, Math.round(Number(splitOwedInput)) || 0))}
                      </strong>
                    </p>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isClassifying}
                {...liquidTapProps(14)}
                className="w-full h-12 rounded-full glass-btn-amber disabled:opacity-60 text-sm font-semibold cursor-pointer"
              >
                Pay &amp; Deduct{' '}
                {amountInput
                  ? formatINR(
                      isSplitBill
                        ? Math.max(
                            0,
                            (Math.round(Number(amountInput)) || 0) -
                              (Math.round(Number(splitOwedInput)) || 0)
                          )
                        : Number(amountInput) || 0
                    )
                  : ''}{' '}
                (+20 XP)
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
