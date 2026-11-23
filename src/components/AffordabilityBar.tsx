import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AffordabilityCheckResult,
  BudgetStats,
  SalaryCardBalance,
  UserProfile,
} from '../types';
import { checkAffordabilityWithAi, GeminiServiceError } from '../services/geminiService';

interface AffordabilityBarProps {
  profile: UserProfile;
  cardBalances: SalaryCardBalance[];
  stats: BudgetStats;
}

const SAMPLE_QUESTIONS = [
  'Can I afford ₹3,500 concert tickets right now?',
  'Can I buy ₹1,800 sneakers without breaking savings?',
];

export function AffordabilityBar({ profile, cardBalances, stats }: AffordabilityBarProps) {
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AffordabilityCheckResult | null>(null);

  const runCheck = async (textToRun: string) => {
    const cleaned = textToRun.trim();
    if (!cleaned) {
      setError('Ask a quick "Can I afford ₹..." question first.');
      return;
    }
    setError(null);
    setIsLoading(true);
    try {
      const verdict = await checkAffordabilityWithAi({
        query: cleaned,
        profile,
        cardBalances,
        stats,
      });
      setResult(verdict);
    } catch (err) {
      const msg =
        err instanceof GeminiServiceError
          ? err.message
          : 'Could not run the affordability check right now.';
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runCheck(query);
  };

  const verdictStyle =
    result?.verdict === 'Yes'
      ? {
          bg: 'bg-[#E9F1EC]',
          border: 'border-[#C6DACD]',
          text: 'text-[#366144]',
          Icon: CheckCircle2,
        }
      : result?.verdict === 'Tight'
        ? {
            bg: 'bg-[#FBF3E4]',
            border: 'border-[#E9D3A9]',
            text: 'text-[#8F5B14]',
            Icon: AlertTriangle,
          }
        : {
            bg: 'bg-[#FBEAE3]',
            border: 'border-[#EAC1B2]',
            text: 'text-[#A83E1B]',
            Icon: XCircle,
          };

  const VerdictIcon = verdictStyle.Icon;

  return (
    <section
      aria-label="What-If Affordability Simulator"
      className="rounded-2xl bg-[#F2EDE4] border border-[#E5DEC9] p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-xs font-bold text-[#1E1E1E]">
          What-If Affordability Check
        </p>
        <span className="text-[11px] text-[#5C5852]">Live Card Math</span>
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <label htmlFor="affordability-query" className="sr-only">
          Ask if you can afford an expense
        </label>
        <input
          id="affordability-query"
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (error) setError(null);
          }}
          placeholder="Can I afford ₹3,500 concert tickets?"
          disabled={isLoading}
          className="flex-1 h-11 px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DEC9] text-xs text-[#1E1E1E] placeholder:text-[#8A847A] focus:outline-none focus:border-[#D96B43]"
        />
        <button
          type="submit"
          disabled={isLoading}
          aria-label="Check affordability"
          className="h-11 px-3.5 rounded-xl bg-[#1E1E1E] hover:bg-[#33302C] disabled:opacity-60 text-[#FAF8F5] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer whitespace-nowrap"
        >
          {isLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="w-3.5 h-3.5 text-[#D96B43]" aria-hidden="true" />
          )}
          <span>Check</span>
        </button>
      </form>

      {!result && !isLoading && (
        <div className="flex flex-wrap gap-1.5">
          {SAMPLE_QUESTIONS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setQuery(sample);
                void runCheck(sample);
              }}
              className="text-[11px] text-[#5C5852] hover:text-[#1E1E1E] bg-[#FAF8F5] hover:bg-[#EAE2D4] border border-[#E5DEC9] rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer text-left"
            >
              “{sample}”
            </button>
          ))}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 text-xs text-[#A83A1C] bg-[#FDF1EC] border border-[#EBC7B8] rounded-xl px-3 py-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className={`rounded-xl border p-3.5 space-y-1.5 ${verdictStyle.bg} ${verdictStyle.border}`}>
          <div className="flex items-start justify-between gap-2">
            <div className={`inline-flex items-center gap-1.5 text-xs font-bold ${verdictStyle.text}`}>
              <VerdictIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {result.verdict} — {result.headline}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setResult(null)}
              aria-label="Dismiss affordability verdict"
              className="text-[#5C5852] hover:text-[#1E1E1E] p-1 -mr-1 -mt-1"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="text-xs text-[#1E1E1E] leading-relaxed">{result.explanation}</p>
          <p className="text-[11px] text-[#5C5852] pt-1">
            Best card: <strong className="text-[#1E1E1E]">{result.recommendedCardName}</strong> ·{' '}
            {result.impactSummary}
          </p>
        </div>
      )}
    </section>
  );
}
