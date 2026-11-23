import type { AiFinancialAnalysis, BudgetStats, LevelInfo, UserProfile } from '../types';
import type { ThemeMode } from '../hooks/useTheme';
import { formatINR } from './finance';

export function buildShareableRoastText(
  profile: UserProfile,
  stats: BudgetStats,
  levelInfo: LevelInfo,
  analysis: AiFinancialAnalysis | null
): string {
  const persona = analysis?.personaTitle ?? 'Mindful Budget Rookie';
  const roast =
    analysis?.roastSummary ??
    'Tracking every chai, metro ride, and midnight delivery on BrokeNoMore.';
  const tip =
    analysis?.actionableTip ??
    `Keeping daily spend within ${formatINR(stats.safeToSpendDaily)}/day protects my ${formatINR(profile.savingsGoal)} goal.`;

  return [
    `BrokeNoMore — Money Vibe Report (${profile.name})`,
    `Archetype: ${persona}`,
    `Level ${levelInfo.level} · ${levelInfo.title} | ${profile.streakDays}-day streak`,
    `Safe-to-Spend: ${formatINR(stats.safeToSpendDaily)}/day (${stats.statusMode})`,
    `Top Spend: ${stats.topCategory ?? 'None yet'} · Impulse Ratio: ${stats.impulseRatioPercent}%`,
    ``,
    `The Roast: "${roast}"`,
    `Smart Move: ${tip}`,
  ].join('\n');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 6
): number {
  const words = text.split(/\s+/);
  let line = '';
  let lineCount = 0;
  let currentY = y;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      line = words[i];
      currentY += lineHeight;
      lineCount += 1;
      if (lineCount >= maxLines - 1) {
        const remaining = words.slice(i).join(' ');
        let clipped = remaining;
        while (ctx.measureText(`${clipped}...`).width > maxWidth && clipped.length > 0) {
          clipped = clipped.slice(0, -1);
        }
        ctx.fillText(clipped === remaining ? clipped : `${clipped}...`, x, currentY);
        return currentY + lineHeight;
      }
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

export function downloadRoastCardPng(
  profile: UserProfile,
  stats: BudgetStats,
  levelInfo: LevelInfo,
  analysis: AiFinancialAnalysis | null,
  theme: ThemeMode = 'light'
): void {
  const width = 1080;
  const height = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isDark = theme === 'dark';
  const palette = isDark
    ? {
        canvas: '#141413',
        dot: '#2A2927',
        surface: '#1E1E1C',
        surfaceAlt: '#262523',
        border: '#32312E',
        ink: '#F4F2EC',
        muted: '#9A968E',
        amber: '#F5B800',
        amberText: '#F5C842',
        sage: '#4E8D6B',
        sageSoft: '#182920',
        sageBorder: '#2B4A39',
        danger: '#F06A47',
      }
    : {
        canvas: '#ECEAE2',
        dot: '#C8C4B8',
        surface: '#FAF9F6',
        surfaceAlt: '#DFDDD4',
        border: '#D2CFC4',
        ink: '#181818',
        muted: '#66635B',
        amber: '#F5B800',
        amberText: '#8A5D00',
        sage: '#3D6B52',
        sageSoft: '#E5EFE9',
        sageBorder: '#BDD3C5',
        danger: '#C84321',
      };

  // Matte hardware canvas with subtle micro-dot grid
  ctx.fillStyle = palette.canvas;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = palette.dot;
  for (let gx = 24; gx < width; gx += 32) {
    for (let gy = 24; gy < height; gy += 32) {
      ctx.fillRect(gx, gy, 3, 3);
    }
  }

  // Top Header Plate
  drawRoundedRect(ctx, 64, 64, width - 128, 176, 36);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = palette.ink;
  ctx.font = '700 48px "Space Grotesk", sans-serif';
  ctx.fillText('BrokeNoMore', 112, 142);

  ctx.fillStyle = palette.muted;
  ctx.font = '500 26px "IBM Plex Mono", monospace';
  const monthLabel = new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }).toUpperCase();
  ctx.textAlign = 'right';
  ctx.fillText(monthLabel, width - 112, 138);
  ctx.textAlign = 'left';

  ctx.fillStyle = palette.muted;
  ctx.font = '500 24px "IBM Plex Mono", monospace';
  ctx.fillText(`${profile.name}'s Money Vibe Report · Lvl ${levelInfo.level}`, 112, 198);

  // Signal Amber Persona Module
  drawRoundedRect(ctx, 64, 276, width - 128, 300, 36);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  drawRoundedRect(ctx, 112, 324, 336, 48, 12);
  ctx.fillStyle = palette.amber;
  ctx.fill();
  ctx.fillStyle = '#181818';
  ctx.font = '700 22px "IBM Plex Mono", monospace';
  ctx.fillText('SPENDING ARCHETYPE', 136, 356);

  ctx.fillStyle = palette.ink;
  ctx.font = '700 66px "Space Grotesk", sans-serif';
  const personaTitle = analysis?.personaTitle ?? 'Mindful Budget Explorer';
  drawWrappedText(ctx, personaTitle, 112, 444, width - 224, 78, 2);

  // 3-Metric Hairline Bento Strip
  const metricY = 612;
  const gap = 24;
  const boxW = (width - 128 - gap * 2) / 3;
  const metrics = [
    { label: 'STREAK', value: `${profile.streakDays}d`, color: palette.amberText },
    { label: 'IMPULSE', value: `${stats.impulseRatioPercent}%`, color: palette.danger },
    { label: 'SAFE / DAY', value: formatINR(stats.safeToSpendDaily), color: palette.sage },
  ];

  metrics.forEach((m, idx) => {
    const bx = 64 + idx * (boxW + gap);
    drawRoundedRect(ctx, bx, metricY, boxW, 190, 28);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.stroke();

    ctx.fillStyle = palette.muted;
    ctx.font = '600 22px "IBM Plex Mono", monospace';
    ctx.fillText(m.label, bx + 32, metricY + 64);

    ctx.fillStyle = m.color;
    ctx.font = '700 44px "IBM Plex Mono", monospace';
    ctx.fillText(m.value, bx + 32, metricY + 140);
  });

  // Dot-Matrix Impulse Meter Module
  const meterY = 838;
  drawRoundedRect(ctx, 64, meterY, width - 128, 178, 32);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  ctx.fillStyle = palette.muted;
  ctx.font = '600 22px "IBM Plex Mono", monospace';
  ctx.fillText('IMPULSE METER', 112, meterY + 58);

  ctx.fillStyle = palette.ink;
  ctx.font = '600 24px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(
    `Top Leak: ${stats.topCategory ?? 'Balanced'} (${formatINR(stats.topCategoryAmount)})`,
    width - 112,
    meterY + 58
  );
  ctx.textAlign = 'left';

  // 24 segmented hardware blocks
  const segCount = 24;
  const segAreaW = width - 224;
  const segGap = 8;
  const segW = (segAreaW - segGap * (segCount - 1)) / segCount;
  const litSegs =
    stats.impulseRatioPercent === 0
      ? 0
      : Math.max(1, Math.round((stats.impulseRatioPercent / 100) * segCount));
  for (let i = 0; i < segCount; i++) {
    const sx = 112 + i * (segW + segGap);
    drawRoundedRect(ctx, sx, meterY + 96, segW, 38, 6);
    ctx.fillStyle =
      i < litSegs
        ? stats.impulseRatioPercent >= 35
          ? palette.danger
          : palette.amber
        : palette.border;
    ctx.fill();
  }

  // Reality Check Bento Module
  const roastY = 1052;
  drawRoundedRect(ctx, 64, roastY, width - 128, 380, 36);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  ctx.fillStyle = palette.amberText;
  ctx.font = '700 24px "IBM Plex Mono", monospace';
  ctx.fillText('THE REALITY CHECK', 112, roastY + 66);

  ctx.fillStyle = palette.ink;
  ctx.font = '500 36px "IBM Plex Sans", sans-serif';
  const roastText =
    analysis?.roastSummary ??
    'Generate a fresh AI analysis to unlock a custom reality check on your latest spending habits.';
  drawWrappedText(ctx, `"${roastText}"`, 112, roastY + 132, width - 224, 52, 5);

  // Smart Money Tweak Module
  const tweakY = 1468;
  drawRoundedRect(ctx, 64, tweakY, width - 128, 240, 36);
  ctx.fillStyle = palette.sageSoft;
  ctx.fill();
  ctx.strokeStyle = palette.sageBorder;
  ctx.stroke();

  ctx.fillStyle = palette.sage;
  ctx.font = '700 24px "IBM Plex Mono", monospace';
  ctx.fillText('SMART MONEY TWEAK', 112, tweakY + 64);

  ctx.fillStyle = palette.ink;
  ctx.font = '500 30px "IBM Plex Sans", sans-serif';
  const tipText =
    analysis?.actionableTip ??
    `Stay under ${formatINR(stats.safeToSpendDaily)}/day to lock in your ${formatINR(profile.savingsGoal)} monthly savings goal.`;
  drawWrappedText(ctx, tipText, 112, tweakY + 122, width - 224, 42, 3);

  // Bottom Hardware Footer Plate
  drawRoundedRect(ctx, 64, 1744, width - 128, 112, 28);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  ctx.fillStyle = palette.muted;
  ctx.font = '600 24px "IBM Plex Mono", monospace';
  ctx.fillText(
    `BrokeNoMore · Lvl ${levelInfo.level} ${levelInfo.title} · ${levelInfo.currentXp} XP`,
    112,
    1810
  );

  ctx.fillStyle = palette.ink;
  ctx.font = '700 24px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(stats.statusMode.toUpperCase(), width - 112, 1810);

  const link = document.createElement('a');
  link.download = `brokenomore-money-vibe-${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
