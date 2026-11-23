import { useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Check, Sparkles, X } from 'lucide-react';
import type { CardIconKey, SalaryCard, UserProfile } from '../types';
import { CARD_TEMPLATES, formatINR } from '../utils/finance';
import { CardIcon } from './CardIcon';

interface OnboardingWizardModalProps {
  isOpen: boolean;
  isFirstVisit: boolean;
  initialProfile: UserProfile;
  initialCards: SalaryCard[];
  onClose: () => void;
  onSkipLoadDemo: () => void;
  onComplete: (result: {
    name: string;
    monthlyAllowance: number;
    savingsGoal: number;
    cards: SalaryCard[];
  }) => void;
}

const ICON_OPTIONS: Array<{ key: CardIconKey; label: string }> = [
  { key: 'groceries', label: 'Groceries' },
  { key: 'food', label: 'Food' },
  { key: 'travel', label: 'Travel' },
  { key: 'shopping', label: 'Shopping' },
  { key: 'hangouts', label: 'Fun' },
  { key: 'bills', label: 'Bills' },
  { key: 'wallet', label: 'General' },
];

export function OnboardingWizardModal({
  isOpen,
  isFirstVisit,
  initialProfile,
  initialCards,
  onClose,
  onSkipLoadDemo,
  onComplete,
}: OnboardingWizardModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState(initialProfile.name || 'Aarav');
  const [salaryInput, setSalaryInput] = useState(String(initialProfile.monthlyAllowance || 50000));
  const [savingsInput, setSavingsInput] = useState(String(initialProfile.savingsGoal || 10000));
  const [cardCount, setCardCount] = useState<number>(
    Math.min(6, Math.max(2, initialCards.length || 5))
  );
  const [draftCards, setDraftCards] = useState<SalaryCard[]>(() => {
    const base = initialCards.length >= 2 ? initialCards : [];
    const filled: SalaryCard[] = [];
    for (let i = 0; i < 6; i++) {
      if (base[i]) {
        filled.push({ ...base[i] });
      } else {
        const tpl = CARD_TEMPLATES[i % CARD_TEMPLATES.length];
        filled.push({
          id: `card_custom_${i + 1}`,
          name: tpl.name,
          icon: tpl.icon,
          allocatedAmount: 5000,
          categories: [...tpl.categories],
        });
      }
    }
    return filled;
  });
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const salaryNum = Math.max(0, Math.round(Number(salaryInput) || 0));
  const savingsNum = Math.max(0, Math.round(Number(savingsInput) || 0));
  const activeCards = draftCards.slice(0, cardCount);
  const totalAllocated = activeCards.reduce((sum, c) => sum + Math.max(0, c.allocatedAmount), 0);
  const maxAllocatable = Math.max(0, salaryNum - savingsNum);
  const unallocatedBuffer = salaryNum - savingsNum - totalAllocated;
  const isOverAllocated = totalAllocated + savingsNum > salaryNum;

  const applySmartSplit = () => {
    const pool = Math.max(0, salaryNum - savingsNum);
    const chosen = draftCards.slice(0, cardCount);
    const shares = chosen.map((_, i) => CARD_TEMPLATES[i]?.defaultShare ?? 1 / cardCount);
    const shareSum = shares.reduce((a, b) => a + b, 0) || 1;
    let remaining = pool;

    const updated = draftCards.map((card, idx) => {
      if (idx >= cardCount) return card;
      if (idx === cardCount - 1) {
        return { ...card, allocatedAmount: Math.max(0, remaining) };
      }
      const amt = Math.round(((pool * shares[idx]) / shareSum) / 100) * 100;
      remaining -= amt;
      return { ...card, allocatedAmount: Math.max(0, amt) };
    });
    setDraftCards(updated);
    setError(null);
  };

  const applyEqualSplit = () => {
    const pool = Math.max(0, salaryNum - savingsNum);
    const perCard = Math.floor(pool / cardCount / 100) * 100;
    const remainder = pool - perCard * cardCount;
    setDraftCards((prev) =>
      prev.map((card, idx) =>
        idx < cardCount
          ? { ...card, allocatedAmount: idx === 0 ? perCard + remainder : perCard }
          : card
      )
    );
    setError(null);
  };

  const handleNextFromStep1 = () => {
    if (!name.trim()) {
      setError('Enter your name to personalize your salary cards.');
      return;
    }
    if (salaryNum < 1000) {
      setError('Enter a monthly salary or pocket money of at least ₹1,000.');
      return;
    }
    if (savingsNum >= salaryNum) {
      setError('Savings target must be lower than your monthly salary.');
      return;
    }
    setError(null);
    setStep(2);
  };

  const handleNextFromStep2 = () => {
    const invalidName = activeCards.some((c) => !c.name.trim());
    if (invalidName) {
      setError('Give every Salary Card a short name.');
      return;
    }
    setError(null);
    // Auto-scale card allocations cleanly if they currently exceed available pool
    if (totalAllocated + savingsNum > salaryNum || totalAllocated === 0) {
      applySmartSplit();
    }
    setStep(3);
  };

  const handleFinish = () => {
    if (isOverAllocated) {
      setError(
        `Allocated cards + savings (${formatINR(totalAllocated + savingsNum)}) exceed your ${formatINR(salaryNum)} salary.`
      );
      return;
    }
    if (activeCards.some((c) => c.allocatedAmount <= 0)) {
      setError('Every card needs an allocation above ₹0.');
      return;
    }
    setError(null);
    onComplete({
      name: name.trim().slice(0, 32),
      monthlyAllowance: salaryNum,
      savingsGoal: savingsNum,
      cards: activeCards.map((c) => ({
        ...c,
        name: c.name.trim().slice(0, 32),
        allocatedAmount: Math.round(c.allocatedAmount),
      })),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1E1E1E]/55 backdrop-blur-[2px] p-0 sm:p-4"
    >
      <div className="w-full max-w-md bg-[#FAF8F5] rounded-t-3xl sm:rounded-3xl border border-[#E5DEC9] shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Top Header */}
        <div className="px-5 pt-5 pb-3.5 border-b border-[#E5DEC9] flex items-start justify-between gap-3 shrink-0">
          <div>
            <p className="text-[11px] font-bold text-[#D96B43]">
              BrokeNoMore Setup · Step {step} of 3
            </p>
            <h2 id="onboarding-title" className="font-display text-lg font-extrabold text-[#1E1E1E] mt-0.5">
              {step === 1 && 'Set Monthly Income & Savings'}
              {step === 2 && 'Choose Your Salary Cards'}
              {step === 3 && 'Allocate Salary to Cards'}
            </h2>
          </div>

          {!isFirstVisit && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close setup wizard"
              className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-[#5C5852] hover:bg-[#F2EDE4]"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Stepper Bar */}
        <div className="px-5 pt-3 shrink-0">
          <div className="grid grid-cols-3 gap-1.5">
            {[1, 2, 3].map((s) => (
              <div
                key={s}
                className={`h-1.5 rounded-full transition-colors ${
                  s <= step ? 'bg-[#D96B43]' : 'bg-[#E5DEC9]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Body */}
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

          {step === 1 && (
            <div className="space-y-4">
              <p className="text-xs text-[#5C5852] leading-relaxed">
                Split your monthly salary or pocket money into dedicated spending cards so UPI payments auto-deduct from the right envelope.
              </p>

              <div>
                <label htmlFor="onboard-name" className="block text-xs font-semibold text-[#1E1E1E] mb-1.5">
                  Your First Name
                </label>
                <input
                  id="onboard-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Aarav"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] text-sm text-[#1E1E1E] focus:outline-none focus:border-[#D96B43]"
                />
              </div>

              <div>
                <label htmlFor="onboard-salary" className="block text-xs font-semibold text-[#1E1E1E] mb-1.5">
                  Monthly Salary / Pocket Money (₹ INR)
                </label>
                <input
                  id="onboard-salary"
                  type="number"
                  inputMode="numeric"
                  min={1000}
                  step={500}
                  value={salaryInput}
                  onChange={(e) => setSalaryInput(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] font-mono text-sm tabular-nums text-[#1E1E1E] focus:outline-none focus:border-[#D96B43]"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[15000, 30000, 50000, 80000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setSalaryInput(String(preset));
                        setSavingsInput(String(Math.round(preset * 0.2)));
                      }}
                      className="px-2.5 h-8 rounded-lg bg-[#F2EDE4] hover:bg-[#EAE2D4] border border-[#E5DEC9] font-mono text-xs font-semibold text-[#1E1E1E] cursor-pointer"
                    >
                      {formatINR(preset)}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="onboard-savings" className="block text-xs font-semibold text-[#1E1E1E] mb-1.5">
                  Monthly Savings Target (₹ INR)
                </label>
                <input
                  id="onboard-savings"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={500}
                  value={savingsInput}
                  onChange={(e) => setSavingsInput(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] font-mono text-sm tabular-nums text-[#1E1E1E] focus:outline-none focus:border-[#D96B43]"
                />
                <p className="text-[11px] text-[#5C5852] mt-1.5">
                  Available to split across Salary Cards:{' '}
                  <strong className="font-mono text-[#4A7C59] tabular-nums">
                    {formatINR(Math.max(0, salaryNum - savingsNum))}
                  </strong>
                </p>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-[#1E1E1E] mb-2">
                  How many dedicated expense cards? (2 to 6)
                </p>
                <div className="grid grid-cols-5 gap-2">
                  {[2, 3, 4, 5, 6].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setCardCount(num)}
                      className={`h-11 rounded-xl font-mono text-sm font-bold border transition-colors cursor-pointer ${
                        cardCount === num
                          ? 'bg-[#1E1E1E] text-[#FAF8F5] border-[#1E1E1E]'
                          : 'bg-[#F2EDE4] text-[#1E1E1E] border-[#E5DEC9] hover:bg-[#EAE2D4]'
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#5C5852]">
                  Customize card names &amp; icons
                </p>
                {activeCards.map((card, idx) => (
                  <div
                    key={card.id}
                    className="rounded-xl bg-[#F2EDE4] border border-[#E5DEC9] p-3 flex items-center gap-2.5"
                  >
                    <div className="w-9 h-9 rounded-lg bg-[#FAF8F5] border border-[#E5DEC9] flex items-center justify-center text-[#D96B43] shrink-0">
                      <CardIcon icon={card.icon} className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      aria-label={`Card ${idx + 1} name`}
                      value={card.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftCards((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, name: val } : c))
                        );
                      }}
                      className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-[#FAF8F5] border border-[#E5DEC9] text-xs font-semibold text-[#1E1E1E] focus:outline-none focus:border-[#D96B43]"
                    />
                    <select
                      aria-label={`Card ${idx + 1} icon`}
                      value={card.icon}
                      onChange={(e) => {
                        const val = e.target.value as CardIconKey;
                        setDraftCards((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, icon: val } : c))
                        );
                      }}
                      className="h-9 px-2 rounded-lg bg-[#FAF8F5] border border-[#E5DEC9] text-[11px] font-medium text-[#5C5852]"
                    >
                      {ICON_OPTIONS.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              {/* Live Reconciliation Bar */}
              <div className="rounded-2xl bg-[#F2EDE4] border border-[#E5DEC9] p-3.5 space-y-2">
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-[#5C5852]">Total Salary: </span>
                    <strong className="font-mono text-[#1E1E1E] tabular-nums">{formatINR(salaryNum)}</strong>
                  </div>
                  <div className="text-right">
                    <span className="text-[#5C5852]">Savings Goal: </span>
                    <strong className="font-mono text-[#4A7C59] tabular-nums">{formatINR(savingsNum)}</strong>
                  </div>
                  <div>
                    <span className="text-[#5C5852]">Allocated: </span>
                    <strong
                      className={`font-mono tabular-nums ${
                        isOverAllocated ? 'text-[#B84B24]' : 'text-[#1E1E1E]'
                      }`}
                    >
                      {formatINR(totalAllocated)}
                    </strong>
                  </div>
                  <div className="text-right">
                    <span className="text-[#5C5852]">Buffer: </span>
                    <strong
                      className={`font-mono tabular-nums ${
                        unallocatedBuffer < 0 ? 'text-[#B84B24]' : 'text-[#4A7C59]'
                      }`}
                    >
                      {formatINR(unallocatedBuffer)}
                    </strong>
                  </div>
                </div>
                <div className="h-2 w-full rounded-full bg-[#E5DEC9] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isOverAllocated ? 'bg-[#D96B43]' : 'bg-[#4A7C59]'
                    }`}
                    style={{
                      width: `${
                        maxAllocatable > 0
                          ? Math.min(100, Math.round((totalAllocated / maxAllocatable) * 100))
                          : 100
                      }%`,
                    }}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={applySmartSplit}
                  className="flex-1 h-9 rounded-xl bg-[#FAF8F5] hover:bg-[#F2EDE4] border border-[#E5DEC9] text-xs font-semibold text-[#1E1E1E] cursor-pointer"
                >
                  Smart % Split
                </button>
                <button
                  type="button"
                  onClick={applyEqualSplit}
                  className="flex-1 h-9 rounded-xl bg-[#FAF8F5] hover:bg-[#F2EDE4] border border-[#E5DEC9] text-xs font-semibold text-[#1E1E1E] cursor-pointer"
                >
                  Equal Split
                </button>
              </div>

              <div className="space-y-2.5">
                {activeCards.map((card, idx) => {
                  const pct =
                    maxAllocatable > 0
                      ? Math.round((card.allocatedAmount / maxAllocatable) * 100)
                      : 0;
                  return (
                    <div
                      key={card.id}
                      className="rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#F2EDE4] flex items-center justify-center text-[#D96B43] shrink-0">
                          <CardIcon icon={card.icon} className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#1E1E1E] truncate">{card.name}</p>
                          <p className="text-[11px] font-mono text-[#8A847A] tabular-nums">
                            {pct}% of spendable
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-xs font-mono text-[#5C5852]">₹</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={500}
                          aria-label={`Allocation for ${card.name}`}
                          value={card.allocatedAmount}
                          onChange={(e) => {
                            const nextVal = Math.max(0, Math.round(Number(e.target.value) || 0));
                            setDraftCards((prev) =>
                              prev.map((c, i) =>
                                i === idx ? { ...c, allocatedAmount: nextVal } : c
                              )
                            );
                            if (error) setError(null);
                          }}
                          className="w-24 h-9 px-2.5 rounded-lg bg-[#F2EDE4] border border-[#E5DEC9] font-mono text-xs font-bold text-right tabular-nums text-[#1E1E1E] focus:outline-none focus:border-[#D96B43]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 border-t border-[#E5DEC9] bg-[#FAF8F5] space-y-2.5 shrink-0">
          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep((s) => (s === 3 ? 2 : 1));
                }}
                className="px-4 h-12 rounded-xl border border-[#E5DEC9] bg-[#F2EDE4] text-[#1E1E1E] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Back</span>
              </button>
            )}

            {step === 1 && (
              <button
                type="button"
                onClick={handleNextFromStep1}
                className="flex-1 h-12 rounded-xl bg-[#D96B43] hover:bg-[#BE5630] text-[#FAF8F5] text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Next: Choose Cards</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {step === 2 && (
              <button
                type="button"
                onClick={handleNextFromStep2}
                className="flex-1 h-12 rounded-xl bg-[#D96B43] hover:bg-[#BE5630] text-[#FAF8F5] text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Next: Allocate ₹</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {step === 3 && (
              <button
                type="button"
                disabled={isOverAllocated}
                onClick={handleFinish}
                className="flex-1 h-12 rounded-xl bg-[#4A7C59] hover:bg-[#3C6648] disabled:opacity-50 text-[#FAF8F5] text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>Activate Salary Cards</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onSkipLoadDemo}
            className="w-full h-10 rounded-xl text-xs font-semibold text-[#5C5852] hover:text-[#1E1E1E] hover:bg-[#F2EDE4] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#D96B43]" aria-hidden="true" />
            <span>Skip / Load Demo Salary (₹50,000)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
