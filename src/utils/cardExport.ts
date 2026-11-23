import type { AiFinancialAnalysis, BudgetStats, LevelInfo, UserProfile } from '../types';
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
    'Tracking every chai, metro ride, and midnight delivery on CoinQuest AI.';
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
  analysis: AiFinancialAnalysis | null
): void {
  const width = 1080;
  const height = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background warm cream
  ctx.fillStyle = '#FAF8F5';
  ctx.fillRect(0, 0, width, height);

  // Outer editorial frame
  ctx.strokeStyle = '#E5DEC9';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, width - 96, height - 96);

  // Top dark editorial header band
  ctx.fillStyle = '#1E1E1E';
  ctx.fillRect(48, 48, width - 96, 210);

  ctx.fillStyle = '#FAF8F5';
  ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('BrokeNoMore', 108, 138);

  ctx.fillStyle = '#D96B43';
  ctx.font = '600 28px "DM Sans", sans-serif';
  const monthLabel = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  ctx.fillText(`Money Vibe Report · ${monthLabel}`, 108, 198);

  // Persona block
  ctx.fillStyle = '#8A847A';
  ctx.font = '600 26px "DM Sans", sans-serif';
  ctx.fillText(`${profile.name}'s Spending Archetype`, 108, 355);

  ctx.fillStyle = '#1E1E1E';
  ctx.font = '800 72px "Plus Jakarta Sans", sans-serif';
  const personaTitle = analysis?.personaTitle ?? 'Mindful Budget Rookie';
  let cursorY = drawWrappedText(ctx, personaTitle, 108, 445, width - 216, 86, 3);

  // Divider line
  cursorY += 24;
  ctx.strokeStyle = '#E5DEC9';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(108, cursorY);
  ctx.lineTo(width - 108, cursorY);
  ctx.stroke();

  // 3-stat sand card
  cursorY += 46;
  ctx.fillStyle = '#F2EDE4';
  ctx.fillRect(108, cursorY, width - 216, 230);
  ctx.strokeStyle = '#E5DEC9';
  ctx.lineWidth = 2;
  ctx.strokeRect(108, cursorY, width - 216, 230);

  const colWidth = (width - 216) / 3;
  const metrics = [
    { label: 'Streak', value: `${profile.streakDays} Days`, color: '#D96B43' },
    { label: 'Impulse Ratio', value: `${stats.impulseRatioPercent}%`, color: '#1E1E1E' },
    { label: 'Safe / Day', value: formatINR(stats.safeToSpendDaily), color: '#4A7C59' },
  ];

  metrics.forEach((m, idx) => {
    const cx = 108 + colWidth * idx + 36;
    ctx.fillStyle = '#5C5852';
    ctx.font = '500 24px "DM Sans", sans-serif';
    ctx.fillText(m.label, cx, cursorY + 76);

    ctx.fillStyle = m.color;
    ctx.font = '700 46px "JetBrains Mono", monospace';
    ctx.fillText(m.value, cx, cursorY + 158);
  });

  // Top category line
  cursorY += 300;
  ctx.fillStyle = '#5C5852';
  ctx.font = '600 26px "DM Sans", sans-serif';
  ctx.fillText(
    `Top Spend Leak: ${stats.topCategory ?? 'Balanced'} (${formatINR(stats.topCategoryAmount)})`,
    108,
    cursorY
  );

  // Roast section
  cursorY += 86;
  ctx.fillStyle = '#D96B43';
  ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('The Reality Check', 108, cursorY);

  cursorY += 58;
  ctx.fillStyle = '#1E1E1E';
  ctx.font = '500 38px "DM Sans", sans-serif';
  const roastText =
    analysis?.roastSummary ??
    'Generate a fresh AI analysis to unlock a custom reality check on your latest spending habits.';
  cursorY = drawWrappedText(ctx, `"${roastText}"`, 108, cursorY, width - 216, 56, 6);

  // Actionable tip box
  cursorY += 44;
  ctx.fillStyle = '#E9F1EC';
  ctx.fillRect(108, cursorY, width - 216, 250);
  ctx.strokeStyle = '#C6D9CC';
  ctx.lineWidth = 2;
  ctx.strokeRect(108, cursorY, width - 216, 250);

  ctx.fillStyle = '#4A7C59';
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Smart Money Tweak', 148, cursorY + 62);

  ctx.fillStyle = '#1E1E1E';
  ctx.font = '500 31px "DM Sans", sans-serif';
  const tipText =
    analysis?.actionableTip ??
    `Stay under ${formatINR(stats.safeToSpendDaily)}/day to lock in your ${formatINR(profile.savingsGoal)} monthly savings goal.`;
  drawWrappedText(ctx, tipText, 148, cursorY + 118, width - 296, 44, 3);

  // Footer stamp
  ctx.fillStyle = '#5C5852';
  ctx.font = '600 26px "DM Sans", sans-serif';
  ctx.fillText(
    `BrokeNoMore · Lvl ${levelInfo.level} ${levelInfo.title} · ${levelInfo.currentXp} XP`,
    108,
    height - 115
  );

  ctx.fillStyle = '#1E1E1E';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(stats.statusMode, width - 108, height - 115);

  const link = document.createElement('a');
  link.download = `brokenomore-money-vibe-${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
