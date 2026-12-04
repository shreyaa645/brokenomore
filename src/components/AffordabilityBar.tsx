import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Loader2,
  Snowflake,
  Sparkles,
  TrendingDown,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AffordabilityCheckResult,
  BudgetStats,
  CoolOffItem,
  SalaryCardBalance,
  UserProfile,
} from '../types';
import { checkAffordabilityWithAi, GeminiServiceError } from '../services/geminiService';
import { computeClientCashFlowProjection } from '../utils/analytics';
import { extractAmountFromQuery, formatINR } from '../utils/finance';
import { liquidTapProps } from '../utils/liquidGlass';

interface AffordabilityBarProps {
  profile: UserProfile;
  cardBalances: SalaryCardBalance[];
  stats: BudgetStats;
  coolOffItems: CoolOffItem[];
  onFreezeImpulse: (
    query: string,
    verdict: 'Yes' | 'Tight' | 'No',
    recommendedCardName: string
  ) => void;
  onResolveCoolOff: (id: string, skipped: boolean) => void;
}

const SAMPLE_QUESTIONS = [
  'Can I afford ₹3,500 concert tickets right now?',
  'Can I buy ₹1,800 sneakers without breaking savings?',
];

function formatCountdown(expiresAtIso: string, nowMs: number): string {
  const diffMs = new Date(expiresAtIso).getTime() - nowMs;
  if (Number.isNaN(diffMs) || diffMs <= 0) return '24h ready';
  const totalMins = Math.ceil(diffMs / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return hours > 0 ? `${hours}h ${mins}m left` : `${mins}m left`;
}

export function AffordabilityBar({
  profile,
  cardBalances,
  stats,
  coolOffItems,
  onFreezeImpulse,
  onResolveCoolOff,
}: AffordabilityBarProps) {
  const [query, setQuery] = useState('');
  const [checkedQuery, setCheckedQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AffordabilityCheckResult | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (coolOffItems.length === 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [coolOffItems.length]);

  const runCheck = async (textToRun: string) => {
    const cleaned = textToRun.trim();
    if (!cleaned) {
      setError('Ask a quick "Can I afford ₹..." question first.');
      return;
    }
    setError(null);
    setCheckedQuery(cleaned);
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
          bg: 'bg-[var(--hw-sage-soft)]',
          border: 'border-[var(--hw-sage-border)]',
          text: 'text-[var(--hw-sage)]',
          Icon: CheckCircle2,
        }
      : result?.verdict === 'Tight'
        ? {
            bg: 'bg-[var(--hw-amber-soft)]',
            border: 'border-[var(--hw-amber-border)]',
            text: 'text-[var(--hw-amber-text)]',
            Icon: AlertTriangle,
          }
        : {
            bg: 'bg-[var(--hw-danger-soft)]',
            border: 'border-[var(--hw-danger-border)]',
            text: 'text-[var(--hw-danger)]',
            Icon: XCircle,
          };

  const VerdictIcon = verdictStyle.Icon;

  const queriedAmount = extractAmountFromQuery(checkedQuery || query) ?? 0;
  const liveTypedAmount = extractAmountFromQuery(query) ?? 0;
  const activeForecast = useMemo(() => {
    if (result?.cashFlowProjection) return result.cashFlowProjection;
    const effectiveAmount = liveTypedAmount || queriedAmount;
    if (effectiveAmount <= 0) return null;
    return computeClientCashFlowProjection({
      query: query || checkedQuery,
      purchaseAmount: effectiveAmount,
      stats,
      cardBalances,
    });
  }, [result, liveTypedAmount, queriedAmount, query, checkedQuery, stats, cardBalances]);

  const showFreezeOffer =
    Boolean(result) &&
    (result!.verdict === 'Tight' || result!.verdict === 'No' || queriedAmount > 1500);

  const formatSignedINR = (value: number) =>
    value < 0 ? `-${formatINR(Math.abs(value))}` : formatINR(value);

  return (
    <section
      aria-label="What-If Affordability Simulator"
      className="hw-module p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-[15px] font-bold text-[var(--hw-ink)] whitespace-nowrap truncate min-w-0">
          What-If Affordability Check
        </p>
        <span className="font-mono text-[10px] text-[var(--hw-ink-muted)] whitespace-nowrap shrink-0">
          Live Card Math
        </span>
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
          className="min-w-0 flex-1 h-11 px-3 sm:px-3.5 rounded-xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] text-xs text-[var(--hw-ink)] placeholder:text-[var(--hw-ink-subtle)] focus:outline-none focus:border-[var(--hw-amber)] transition-colors"
        />
        <button
          type="submit"
          disabled={isLoading}
          aria-label="Check affordability"
          {...liquidTapProps(10)}
          className="h-11 px-3.5 sm:px-4 rounded-full glass-btn-amber disabled:opacity-60 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
        >
          {isLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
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
              className="text-[11px] text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)] bg-[var(--hw-surface-subtle)] hover:bg-[var(--hw-surface-alt)] border border-[var(--hw-border)] rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer text-left"
            >
              “{sample}”
            </button>
          ))}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 text-xs text-[var(--hw-danger)] bg-[var(--hw-danger-soft)] border border-[var(--hw-danger-border)] rounded-xl px-3 py-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div
          className={`rounded-2xl border p-3.5 space-y-2 ${verdictStyle.bg} ${verdictStyle.border}`}
        >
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
              className="text-[var(--hw-ink-muted)] hover:text-[var(--hw-ink)] p-1 -mr-1 -mt-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="text-xs text-[var(--hw-ink)] leading-relaxed">{result.explanation}</p>
          <p className="text-[11px] text-[var(--hw-ink-muted)]">
            Best card: <strong className="text-[var(--hw-ink)]">{result.recommendedCardName}</strong> ·{' '}
            {result.impactSummary}
          </p>

          {showFreezeOffer && (
            <button
              type="button"
              data-testid="freeze-24h-btn"
              onClick={() => {
                onFreezeImpulse(
                  checkedQuery || query,
                  result.verdict,
                  result.recommendedCardName
                );
                setResult(null);
                setQuery('');
              }}
              {...liquidTapProps(12)}
              className="w-full h-10 px-3.5 rounded-full glass-btn-dark text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer mt-1"
            >
              <Snowflake className="w-3.5 h-3.5 text-[#93C572] dark:text-[#58784C] shrink-0" aria-hidden="true" />
              <span>Freeze for 24h (+50 XP if skipped)</span>
            </button>
          )}
        </div>
      )}

      {/* Statistical Cash-Flow Forecast (Before vs. After Purchase) */}
      {activeForecast && activeForecast.purchaseAmount > 0 && (
        <div
          data-testid="cash-flow-forecast"
          className="rounded-2xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold text-[var(--hw-ink)] inline-flex items-center gap-1.5 min-w-0 truncate">
              <TrendingDown className="w-3.5 h-3.5 text-[var(--hw-sage)] shrink-0" aria-hidden="true" />
              <span className="truncate">Cash-Flow Forecast · {activeForecast.targetEnvelopeName}</span>
            </p>
            <span className="font-mono text-[10px] text-[var(--hw-ink-muted)] inline-flex items-center gap-1 whitespace-nowrap shrink-0 tabular-nums">
              <CalendarClock className="w-3 h-3" aria-hidden="true" />
              {activeForecast.remainingDaysUntilPayday}d to payday
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-[11px]">
            <div className="rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] px-2.5 py-2">
              <p className="text-[10px] text-[var(--hw-ink-muted)]">Daily Burn</p>
              <p className="font-mono font-bold text-[var(--hw-ink)] tabular-nums mt-0.5">
                {formatINR(activeForecast.dailyBurnRate)}/d
              </p>
            </div>
            <div className="rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] px-2.5 py-2">
              <p className="text-[10px] text-[var(--hw-ink-muted)]">EOM Before</p>
              <p
                className={`font-mono font-bold tabular-nums mt-0.5 ${
                  activeForecast.projectedEndBalanceBefore >= 0
                    ? 'text-[var(--hw-sage)]'
                    : 'text-[var(--hw-danger)]'
                }`}
              >
                {formatSignedINR(activeForecast.projectedEndBalanceBefore)}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--hw-surface)] border border-[var(--hw-border)] px-2.5 py-2">
              <p className="text-[10px] text-[var(--hw-ink-muted)]">EOM After</p>
              <p
                className={`font-mono font-bold tabular-nums mt-0.5 ${
                  activeForecast.projectedEndBalanceAfter >= 0
                    ? 'text-[var(--hw-sage)]'
                    : 'text-[var(--hw-danger)]'
                }`}
              >
                {formatSignedINR(activeForecast.projectedEndBalanceAfter)}
              </p>
            </div>
          </div>

          <p className="font-mono text-[10.5px] text-[var(--hw-ink-muted)] tabular-nums">
            Safe daily spend: <strong className="text-[var(--hw-ink)]">{formatINR(activeForecast.safeDailySpendBefore)}</strong> →{' '}
            <strong
              className={
                activeForecast.riskLevel === 'deficit'
                  ? 'text-[var(--hw-danger)]'
                  : activeForecast.riskLevel === 'tight'
                    ? 'text-[var(--hw-amber-text)]'
                    : 'text-[var(--hw-sage)]'
              }
            >
              {formatINR(activeForecast.safeDailySpendAfter)}/day
            </strong>
          </p>
        </div>
      )}

      {/* 24-Hour Impulse Cool-Off Vault */}
      {coolOffItems.length > 0 && (
        <div
          data-testid="cooloff-vault"
          className="pt-3 border-t border-[var(--hw-border)] space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[var(--hw-ink)] inline-flex items-center gap-1.5">
              <Snowflake className="w-3.5 h-3.5 text-[var(--hw-sage)]" aria-hidden="true" />
              <span>Cooling Off ({coolOffItems.length})</span>
            </p>
            <span className="font-mono text-[10px] text-[var(--hw-sage)] font-semibold">
              +50 XP per skip
            </span>
          </div>

          <ul className="space-y-2">
            {coolOffItems.map((item) => (
              <li
                key={item.id}
                data-testid="cooloff-item"
                className="rounded-2xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] px-3 py-2.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--hw-ink)] truncate">
                      {item.title}
                    </p>
                    <p className="font-mono text-[10.5px] text-[var(--hw-ink-muted)] inline-flex items-center gap-1 mt-0.5 tabular-nums">
                      <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>{formatCountdown(item.expiresAt, nowMs)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.recommendedCardName}</span>
                    </p>
                  </div>
                  <span className="font-mono text-xs font-bold text-[var(--hw-ink)] tabular-nums shrink-0">
                    {formatINR(item.amount)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="cooloff-resist-btn"
                    onClick={() => onResolveCoolOff(item.id, true)}
                    {...liquidTapProps(12)}
                    className="flex-1 h-9 px-3 rounded-full glass-btn-sage text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Skipped! +50 XP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveCoolOff(item.id, false)}
                    className="h-9 px-3 rounded-full glass-btn text-[11px] font-medium text-[var(--hw-ink-muted)] cursor-pointer whitespace-nowrap"
                  >
                    Bought it
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
