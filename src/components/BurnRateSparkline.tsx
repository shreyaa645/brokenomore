import { useState } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { BurnRatePacing } from '../types';
import { formatINR } from '../utils/finance';

interface BurnRateSparklineProps {
  pacing: BurnRatePacing;
}

export function BurnRateSparkline({ pacing }: BurnRateSparklineProps) {
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const width = 300;
  const height = 56;
  const padX = 6;
  const padY = 7;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const maxIdeal = pacing.points[pacing.points.length - 1]?.ideal ?? 1;
  const maxActual = Math.max(0, ...pacing.points.map((p) => p.actual ?? 0));
  const maxY = Math.max(100, maxIdeal, maxActual) * 1.08;
  const denomDays = Math.max(1, pacing.daysInMonth - 1);

  const toX = (day: number) => padX + ((day - 1) / denomDays) * innerW;
  const toY = (val: number) => padY + innerH - (Math.min(maxY, Math.max(0, val)) / maxY) * innerH;

  const idealPath = pacing.points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(p.day).toFixed(1)} ${toY(p.ideal).toFixed(1)}`)
    .join(' ');

  const actualPoints = pacing.points.filter((p) => p.actual !== null);
  const actualPath = actualPoints
    .map(
      (p, idx) =>
        `${idx === 0 ? 'M' : 'L'} ${toX(p.day).toFixed(1)} ${toY(p.actual ?? 0).toFixed(1)}`
    )
    .join(' ');

  const lastActual = actualPoints[actualPoints.length - 1] ?? {
    day: pacing.currentDay,
    ideal: pacing.idealSoFar,
    actual: pacing.actualSoFar,
  };

  const inspectedPoint =
    selectedDay !== null
      ? pacing.points.find((p) => p.day === selectedDay) ?? lastActual
      : lastActual;

  const isOnTrack = pacing.status === 'On Track';
  const strokeVar = isOnTrack ? 'var(--hw-sage)' : 'var(--hw-amber)';

  const handleSvgPointer = (clientX: number, rect: DOMRect) => {
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const day = Math.max(1, Math.min(pacing.currentDay, Math.round(ratio * denomDays) + 1));
    setSelectedDay(day);
  };

  const areaPath =
    actualPoints.length > 1
      ? `${actualPath} L ${toX(lastActual.day).toFixed(1)} ${(padY + innerH).toFixed(1)} L ${toX(1).toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
      : '';

  return (
    <div
      data-testid="burn-rate-sparkline"
      className="pt-3.5 border-t border-[var(--hw-border)] space-y-2"
    >
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold text-[var(--hw-ink)]">
            Burn-Rate Pace
          </p>

          <span
            data-testid="burn-rate-status"
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border whitespace-nowrap shrink-0 ${
              isOnTrack
                ? 'bg-[var(--hw-sage-soft)] text-[var(--hw-sage)] border-[var(--hw-sage-border)]'
                : 'bg-[var(--hw-amber-soft)] text-[var(--hw-amber-text)] border-[var(--hw-amber-border)]'
            }`}
          >
            {isOnTrack ? (
              <TrendingDown className="w-3 h-3 shrink-0" aria-hidden="true" />
            ) : (
              <TrendingUp className="w-3 h-3 shrink-0" aria-hidden="true" />
            )}
            <span>{pacing.status}</span>
          </span>
        </div>

        <p className="font-mono text-[10.5px] text-[var(--hw-ink-muted)] tabular-nums leading-tight">
          Day {inspectedPoint.day}/{pacing.daysInMonth} · Actual{' '}
          <strong className="text-[var(--hw-ink)]">
            {formatINR(inspectedPoint.actual ?? pacing.actualSoFar)}
          </strong>{' '}
          · Ideal {formatINR(inspectedPoint.ideal)}
        </p>
      </div>

      <div className="relative rounded-2xl bg-[var(--hw-surface-subtle)] border border-[var(--hw-border)] px-2 py-1.5">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-[54px] overflow-visible touch-pan-y cursor-crosshair select-none"
          role="img"
          aria-label={`Burn-rate pacing chart: ${pacing.status}. Spent ${formatINR(pacing.actualSoFar)} against ideal pace of ${formatINR(pacing.idealSoFar)} on day ${pacing.currentDay}.`}
          onPointerDown={(e) => handleSvgPointer(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerMove={(e) => {
            if (e.buttons === 1) {
              handleSvgPointer(e.clientX, e.currentTarget.getBoundingClientRect());
            }
          }}
          onPointerLeave={() => setSelectedDay(null)}
        >
          <defs>
            <linearGradient id="burnRateFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeVar} stopOpacity="0.22" />
              <stop offset="100%" stopColor={strokeVar} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Soft baseline */}
          <line
            x1={padX}
            y1={padY + innerH}
            x2={width - padX}
            y2={padY + innerH}
            stroke="var(--hw-border)"
            strokeWidth="1"
          />

          {/* Ideal Daily Spend Pace (Dashed Muted Line) */}
          <path
            d={idealPath}
            fill="none"
            stroke="var(--hw-ink-subtle)"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            strokeLinecap="round"
            opacity="0.8"
          />

          {/* Subtle gradient under actual pace */}
          {areaPath && <path d={areaPath} fill="url(#burnRateFill)" />}

          {/* Actual Spend Pace (Solid Pistachio / Apricot Line) */}
          {actualPath && (
            <path
              d={actualPath}
              fill="none"
              stroke={strokeVar}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Inspected day vertical guide */}
          {selectedDay !== null && (
            <line
              x1={toX(inspectedPoint.day)}
              y1={padY}
              x2={toX(inspectedPoint.day)}
              y2={padY + innerH}
              stroke={strokeVar}
              strokeWidth="1"
              strokeDasharray="2 2"
              opacity="0.65"
            />
          )}

          {/* Active Endpoint Dot */}
          <circle
            cx={toX(inspectedPoint.day)}
            cy={toY(inspectedPoint.actual ?? pacing.actualSoFar)}
            r="4.2"
            fill={strokeVar}
            stroke="var(--hw-surface)"
            strokeWidth="2"
          />
        </svg>

        <div className="flex items-center justify-between text-[9.5px] font-mono text-[var(--hw-ink-subtle)] px-1 pt-0.5">
          <span>Day 1</span>
          <span className="inline-flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block w-3 border-t border-dashed border-[var(--hw-ink-subtle)]" />
              Ideal
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                className="inline-block w-3 h-[2px] rounded-full"
                style={{ backgroundColor: strokeVar }}
              />
              Actual
            </span>
          </span>
          <span>Day {pacing.daysInMonth}</span>
        </div>
      </div>
    </div>
  );
}
