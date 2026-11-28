import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppState,
  CustomQuestSuggestion,
  ExpenseCategory,
  LowBalanceAlertItem,
  LowBalanceNudgeRequest,
  ParsedExpenseDraft,
  SalaryCard,
  TabId,
  Transaction,
  TransactionSource,
} from './types';
import {
  applyTransactionSplit,
  applyXpGain,
  calculateBudgetStats,
  calculateCardBalances,
  createBackupExportPayload,
  createCoolOffItem,
  createId,
  createRichMultiMonthDemoState,
  formatINR,
  getCurrentMonthTransactions,
  getCycleMonthKey,
  getLevelInfo,
  simulatePaydayRollover,
  transferBetweenCards,
  validateBackupPayload,
} from './utils/finance';
import { findMatchingCardForCategory } from './utils/upi';
import {
  buildFallbackLowBalanceNudge,
  clearCardAlertCooldown,
  dispatchNativeLowBalancePush,
  evaluateLowBalanceTriggers,
  getRecentCardTransactions,
  loadAlertedCycles,
  loadAlertHistory,
  loadPushOptIn,
  saveAlertedCycles,
  saveAlertHistory,
  savePushOptIn,
} from './utils/lowBalanceAlerts';
import { loadAppState, saveAppState } from './utils/storage';
import {
  analyzeFinancesWithAi,
  generateLowBalanceNudgeWithAi,
  GeminiServiceError,
} from './services/geminiService';
import { HeaderBar } from './components/HeaderBar';
import { BottomNav } from './components/BottomNav';
import { DashboardTab } from './components/DashboardTab';
import { SummaryTab } from './components/SummaryTab';
import { AiDropTab } from './components/AiDropTab';
import { QuestsTab } from './components/QuestsTab';
import { RoastCardTab } from './components/RoastCardTab';
import { SettingsModal } from './components/SettingsModal';
import { OnboardingWizardModal } from './components/OnboardingWizardModal';
import { ScanPayModal } from './components/ScanPayModal';
import { CoverTransferModal } from './components/CoverTransferModal';
import { StatementImportModal } from './components/StatementImportModal';
import { OfflineIndicator } from './components/PWAInstallButton';
import { useTheme } from './hooks/useTheme';
import { ToastBanner, type ToastMessage } from './components/ToastBanner';
import { LowBalanceIslandAlert } from './components/LowBalanceIslandAlert';
import { NotificationsDrawer } from './components/NotificationsDrawer';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isCardSetupOpen, setIsCardSetupOpen] = useState(
    () => !state.profile.hasCompletedOnboarding
  );
  const [isScanPayOpen, setIsScanPayOpen] = useState(false);
  const [scanPayCardId, setScanPayCardId] = useState<string | null>(null);
  const [coverTargetCardId, setCoverTargetCardId] = useState<string | null>(null);
  const [isStatementModalOpen, setIsStatementModalOpen] = useState(false);
  const [isNudgesOpen, setIsNudgesOpen] = useState(false);

  // Incoming PWA Share-Sheet payloads
  const [sharedReceiptFile, setSharedReceiptFile] = useState<File | null>(null);
  const [sharedTextPayload, setSharedTextPayload] = useState<string | null>(null);

  // AI Personal Bestie Low-Balance Alerts state
  const alertedCyclesRef = useRef<Record<string, boolean>>(loadAlertedCycles());
  const [alertHistory, setAlertHistory] = useState<LowBalanceAlertItem[]>(() => loadAlertHistory());
  const [activeIslandAlert, setActiveIslandAlert] = useState<LowBalanceAlertItem | null>(null);
  const islandAlertTimerRef = useRef<number | null>(null);
  const [pushAlertsEnabled, setPushAlertsEnabled] = useState<boolean>(() => loadPushOptIn());
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported'
  );

  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [aiCoachError, setAiCoachError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    saveAppState(state);
  }, [state]);

  useEffect(() => {
    saveAlertHistory(alertHistory);
  }, [alertHistory]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab]);

  // Retrieve shared receipt / snippet from Service Worker Cache when opened via PWA Share Sheet
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shareMode = params.get('share_target');
    if (!shareMode) return;

    const loadSharedPayload = async () => {
      try {
        if ('caches' in window) {
          const cache = await caches.open('brokenomore-share-target-v1');
          if (shareMode === 'receipt') {
            const res = await cache.match('/shared-receipt-payload');
            if (res) {
              const blob = await res.blob();
              const fileName = decodeURIComponent(
                res.headers.get('X-File-Name') || 'shared-receipt.jpg'
              );
              setSharedReceiptFile(new File([blob], fileName, { type: blob.type || 'image/jpeg' }));
              await cache.delete('/shared-receipt-payload');
            }
          } else if (shareMode === 'text') {
            const res = await cache.match('/shared-text-payload');
            if (res) {
              const text = await res.text();
              if (text.trim()) setSharedTextPayload(text.trim());
              await cache.delete('/shared-text-payload');
            }
          }
        }
      } catch {
        // Ignore cache access errors
      }
      setActiveTab('ai-drop');
      window.history.replaceState({}, '', '/');
    };

    void loadSharedPayload();
  }, []);

  const showToast = (
    title: string,
    detail?: string,
    options?: { undoLabel?: string; onUndo?: () => void; durationMs?: number }
  ) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    const durationMs = options?.durationMs ?? (options?.onUndo ? 5000 : 4400);
    setToast({
      id: createId('toast'),
      title,
      detail,
      undoLabel: options?.undoLabel,
      onUndo: options?.onUndo,
      durationMs,
    });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, durationMs);
  };

  const showIslandAlert = (alert: LowBalanceAlertItem) => {
    if (islandAlertTimerRef.current) {
      window.clearTimeout(islandAlertTimerRef.current);
    }
    setActiveIslandAlert(alert);
    islandAlertTimerRef.current = window.setTimeout(() => {
      setActiveIslandAlert(null);
    }, 9500);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (islandAlertTimerRef.current) {
        window.clearTimeout(islandAlertTimerRef.current);
      }
    };
  }, []);

  const currentMonthTransactions = useMemo(
    () => getCurrentMonthTransactions(state.transactions),
    [state.transactions]
  );

  const stats = useMemo(
    () => calculateBudgetStats(state.profile, currentMonthTransactions),
    [state.profile, currentMonthTransactions]
  );

  const currentMonthKey = getCycleMonthKey();
  const currentMonthSwept = state.profile.rolledOverByMonth?.[currentMonthKey];

  const cardBalances = useMemo(
    () => calculateCardBalances(state.cards, currentMonthTransactions, currentMonthSwept),
    [state.cards, currentMonthTransactions, currentMonthSwept]
  );

  const unspentRolloverPreview = useMemo(
    () => cardBalances.reduce((sum, cb) => sum + Math.max(0, cb.remaining), 0),
    [cardBalances]
  );

  const levelInfo = useMemo(() => getLevelInfo(state.profile.xp), [state.profile.xp]);

  const readyQuestsCount = useMemo(
    () => state.quests.filter((q) => !q.completed && q.progress >= q.target).length,
    [state.quests]
  );

  const unreadNudgesCount = useMemo(
    () => alertHistory.filter((item) => !item.read).length,
    [alertHistory]
  );

  const triggerLowBalanceNudgeIfNeeded = (
    nextTransactions: Transaction[],
    affectedCardIds: Set<string>
  ) => {
    if (affectedCardIds.size === 0) return;
    const cycleMonth = getCycleMonthKey();
    const nextMonthTxs = getCurrentMonthTransactions(nextTransactions);
    const nextBalances = calculateCardBalances(
      state.cards,
      nextMonthTxs,
      state.profile.rolledOverByMonth?.[cycleMonth]
    );

    const { triggers, nextAlertedCycles } = evaluateLowBalanceTriggers(
      nextBalances,
      alertedCyclesRef.current,
      cycleMonth,
      affectedCardIds
    );

    if (triggers.length === 0) return;

    alertedCyclesRef.current = nextAlertedCycles;
    saveAlertedCycles(nextAlertedCycles);

    // Fire the highest-urgency low-balance alert (avoid stacking multiple modals at once)
    const topTrigger = triggers[0];
    const recentCategoryTransactions = getRecentCardTransactions(
      nextMonthTxs,
      topTrigger.cardId,
      6
    );
    const nudgePayload: LowBalanceNudgeRequest = {
      categoryName: topTrigger.cardName,
      remainingBalance: topTrigger.remainingBalance,
      allocatedBudget: topTrigger.allocatedBudget,
      percentLeft: topTrigger.percentLeft,
      userName: state.profile.name,
      recentCategoryTransactions,
    };

    void (async () => {
      let nudge = buildFallbackLowBalanceNudge(nudgePayload);
      let isFallback = true;
      try {
        nudge = await generateLowBalanceNudgeWithAi(nudgePayload);
        isFallback = false;
      } catch {
        // Offline or rate-limited: seamlessly deliver the witty habit-aware fallback bank roast
      }

      const alertItem: LowBalanceAlertItem = {
        id: createId('nudge'),
        cardId: topTrigger.cardId,
        cardName: topTrigger.cardName,
        remainingBalance: topTrigger.remainingBalance,
        allocatedBudget: topTrigger.allocatedBudget,
        percentLeft: topTrigger.percentLeft,
        tier: topTrigger.tier,
        title: nudge.title,
        message: nudge.message,
        emoji: nudge.emoji,
        vibeTag: nudge.vibeTag,
        createdAt: new Date().toISOString(),
        read: false,
        isFallback,
      };

      setAlertHistory((prev) => [alertItem, ...prev].slice(0, 25));
      showIslandAlert(alertItem);
      void dispatchNativeLowBalancePush(alertItem, pushAlertsEnabled);
    })();
  };

  const handleAddParsedTransactions = (
    items: ParsedExpenseDraft[],
    source: TransactionSource
  ) => {
    const nowIso = new Date().toISOString();
    const newTransactions: Transaction[] = items.map((item) => {
      const targetCard =
        (item.cardId ? state.cards.find((c) => c.id === item.cardId) : null) ??
        findMatchingCardForCategory(state.cards, item.category);
      return {
        id: createId('tx'),
        title: item.title,
        amount: item.amount,
        category: item.category,
        isImpulse: item.isImpulse,
        timestamp: item.timestamp ?? nowIso,
        source,
        cardId: targetCard?.id,
        vpa: item.vpa,
        ...(item.splitOwed && item.splitOwed > 0
          ? { splitOwed: Math.round(item.splitOwed), splitSettled: false }
          : {}),
      };
    });

    const xpReward =
      source === 'bank-statement'
        ? 100
        : source === 'ai-receipt'
          ? 40
          : source === 'ai-text' || source === 'order-paste'
            ? 25
            : source === 'upi-scan-pay'
              ? 20
              : 10;

    const totalAdded = newTransactions.reduce((sum, t) => sum + t.amount, 0);

    let levelUpNotice: string | null = null;
    setState((prev) => {
      const xpResult = applyXpGain(prev.profile, xpReward);
      if (xpResult.leveledUp) {
        levelUpNotice = `Level Up! You are now a ${xpResult.newTitle}.`;
      }
      const nextMemory = { ...prev.merchantMemory };
      for (const tx of newTransactions) {
        if (tx.vpa && tx.cardId) {
          nextMemory[tx.vpa.toLowerCase()] = tx.cardId;
        }
      }
      return {
        ...prev,
        profile: xpResult.profile,
        merchantMemory: nextMemory,
        transactions: [...newTransactions, ...prev.transactions],
      };
    });

    const summaryList = newTransactions
      .slice(0, 2)
      .map((t) => `${t.title} (${formatINR(t.amount)})`)
      .join(', ');
    const extraCount = newTransactions.length > 2 ? ` +${newTransactions.length - 2} more` : '';

    if (source === 'bank-statement') {
      showToast(
        `Imported ${newTransactions.length} bank debits (${formatINR(totalAdded)}) · +${xpReward} XP`,
        levelUpNotice ?? 'Auto-deducted across your Salary Cards.'
      );
    } else if (source === 'upi-scan-pay') {
      const cardName =
        state.cards.find((c) => c.id === newTransactions[0]?.cardId)?.name ?? 'Salary Card';
      showToast(
        `Paid ${formatINR(totalAdded)} via ${cardName} · +${xpReward} XP`,
        levelUpNotice ?? `${summaryList} saved to VPA memory.`
      );
    } else if (source === 'ai-text' || source === 'order-paste') {
      showToast(
        `AI logged ${newTransactions.length} ${newTransactions.length === 1 ? 'expense' : 'expenses'} · +${xpReward} XP`,
        levelUpNotice ?? `${summaryList}${extraCount}`
      );
    } else if (source === 'ai-receipt') {
      showToast(
        `Receipt saved (${formatINR(totalAdded)}) · +${xpReward} XP`,
        levelUpNotice ?? summaryList
      );
    } else {
      showToast(`Logged ${summaryList} · +${xpReward} XP`, levelUpNotice ?? undefined);
    }

    const affectedCardIds = new Set<string>(
      newTransactions
        .map((t) => t.cardId)
        .filter((id): id is string => typeof id === 'string' && Boolean(id))
    );
    triggerLowBalanceNudgeIfNeeded([...newTransactions, ...state.transactions], affectedCardIds);
  };

  const handleCompleteScanPay = (payload: {
    title: string;
    amount: number;
    category: ExpenseCategory;
    cardId: string;
    vpa: string;
    isImpulse: boolean;
    splitOwed?: number;
  }) => {
    handleAddParsedTransactions([payload], 'upi-scan-pay');
  };

  const handleDeleteTransaction = (id: string) => {
    const target = state.transactions.find((t) => t.id === id);
    if (!target) return;
    const prevSnapshot = state;
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((t) => t.id !== id),
    }));
    showToast(
      `Removed ${target.title}`,
      `${formatINR(target.amount)} restored to your Salary Card.`,
      {
        undoLabel: 'Undo',
        durationMs: 5000,
        onUndo: () => {
          setState(prevSnapshot);
          showToast(`Restored ${target.title}`, 'Your previous balance is back.');
        },
      }
    );
  };

  const handleToggleTransactionImpulse = (id: string) => {
    const target = state.transactions.find((t) => t.id === id);
    if (!target) return;
    const nextImpulse = !target.isImpulse;
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) =>
        t.id === id ? { ...t, isImpulse: nextImpulse } : t
      ),
    }));
    showToast(
      `Marked "${target.title}" as ${nextImpulse ? 'Impulse' : 'Need'}`,
      nextImpulse ? 'Added to your Impulse filter & Roast insights.' : 'Moved out of impulse spends.'
    );
  };

  const handleUpdateTransactionSplit = (id: string, owedAmount: number) => {
    const target = state.transactions.find((t) => t.id === id);
    if (!target) return;
    const res = applyTransactionSplit(target, owedAmount);
    if (!res.ok || !res.transaction) {
      showToast('Split failed', res.error);
      return;
    }
    const updatedTx = res.transaction;
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) => (t.id === id ? updatedTx : t)),
    }));
    if (owedAmount === 0) {
      showToast(`Removed split on ${target.title}`, `Full ${formatINR(updatedTx.amount)} charged to your card.`);
    } else {
      showToast(
        `Split saved · Udhaar ${formatINR(owedAmount)}`,
        `Only your ${formatINR(updatedTx.amount)} share counts against your card.`
      );
    }
  };

  const handleSettleUdhaar = (id: string) => {
    const target = state.transactions.find((t) => t.id === id && (t.splitOwed ?? 0) > 0 && !t.splitSettled);
    if (!target) return;
    const xpResult = applyXpGain(state.profile, 15);
    setState((prev) => ({
      ...prev,
      profile: xpResult.profile,
      transactions: prev.transactions.map((t) =>
        t.id === id ? { ...t, splitSettled: true } : t
      ),
    }));
    showToast(
      `Udhaar settled (${formatINR(target.splitOwed ?? 0)}) · +15 XP`,
      xpResult.leveledUp
        ? `Level Up! You are now a ${xpResult.newTitle}.`
        : `${target.title} marked paid back.`
    );
  };

  const handleFreezeImpulse = (
    query: string,
    verdict: 'Yes' | 'Tight' | 'No',
    recommendedCardName: string
  ) => {
    const item = createCoolOffItem(query, verdict, recommendedCardName);
    setState((prev) => ({
      ...prev,
      coolOffItems: [item, ...prev.coolOffItems],
    }));
    showToast(
      `Frozen for 24h: ${item.title}`,
      `Resist spending ${formatINR(item.amount)} and tap "Skipped!" to claim +50 XP.`
    );
  };

  const handleResolveCoolOff = (id: string, skipped: boolean) => {
    const item = state.coolOffItems.find((c) => c.id === id);
    if (!item) return;
    if (skipped) {
      const xpResult = applyXpGain(state.profile, 50);
      setState((prev) => ({
        ...prev,
        profile: xpResult.profile,
        coolOffItems: prev.coolOffItems.filter((c) => c.id !== id),
      }));
      showToast(
        `Impulse resisted! Saved ${formatINR(item.amount)} · +50 XP`,
        xpResult.leveledUp
          ? `Level Up! You are now a ${xpResult.newTitle}.`
          : `${item.title} cleared from your 24h Cool-Off Vault.`
      );
    } else {
      setState((prev) => ({
        ...prev,
        coolOffItems: prev.coolOffItems.filter((c) => c.id !== id),
      }));
      showToast(`Removed ${item.title} from Cool-Off`, 'Log it via Scan & Pay or AI Drop if you bought it.');
    }
  };

  const handleCardTransfer = (fromCardId: string, toCardId: string, amount: number) => {
    const res = transferBetweenCards(state.cards, fromCardId, toCardId, amount);
    if (!res.ok || !res.cards) {
      showToast('Transfer failed', res.error);
      return;
    }
    const fromName = state.cards.find((c) => c.id === fromCardId)?.name ?? 'Card';
    const toName = state.cards.find((c) => c.id === toCardId)?.name ?? 'Card';
    setState((prev) => ({
      ...prev,
      cards: res.cards!,
    }));
    // Reset low-balance cooldown flags for the topped-up card so future dips alert fresh
    const resetCycles = clearCardAlertCooldown(
      alertedCyclesRef.current,
      toCardId,
      getCycleMonthKey()
    );
    alertedCyclesRef.current = resetCycles;
    saveAlertedCycles(resetCycles);
    showToast(
      `Moved ${formatINR(amount)} to ${toName}`,
      `Covered from ${fromName} without breaking your monthly budget.`
    );
  };

  const handleSimulatePaydayRollover = () => {
    const res = simulatePaydayRollover(state.profile, state.cards, state.transactions);
    if (!res.didRollover || res.sweptAmount <= 0) {
      showToast(
        'Nothing left to roll over for this cycle',
        'All unspent card balances have already been swept into your Savings Vault.'
      );
      return;
    }
    const prevSnapshot = state;
    setState((prev) => ({
      ...prev,
      profile: res.profile,
    }));
    showToast(
      `Payday Rollover! Swept ${formatINR(res.sweptAmount)} · +300 XP`,
      res.leveledUp
        ? `Level Up! You are now a ${res.newTitle}.`
        : `Savings Vault is now ${formatINR(res.profile.savingsVault)}.`,
      {
        undoLabel: 'Undo',
        durationMs: 5000,
        onUndo: () => {
          setState(prevSnapshot);
          showToast('Payday Rollover undone', 'Unspent card balances and XP restored.');
        },
      }
    );
  };

  const handleCompleteOnboarding = (result: {
    name: string;
    monthlyAllowance: number;
    savingsGoal: number;
    cards: SalaryCard[];
  }) => {
    const monthKey = getCycleMonthKey();
    setState((prev) => {
      const nextRolledOver = { ...(prev.profile.rolledOverByMonth ?? {}) };
      delete nextRolledOver[monthKey];
      return {
        ...prev,
        profile: {
          ...prev.profile,
          name: result.name,
          monthlyAllowance: result.monthlyAllowance,
          savingsGoal: result.savingsGoal,
          hasCompletedOnboarding: true,
          rolledOverByMonth: nextRolledOver,
        },
        cards: result.cards,
      };
    });
    setIsCardSetupOpen(false);
    showToast(
      `Salary Cards ready (${result.cards.length} envelopes)`,
      `Monthly Salary ${formatINR(result.monthlyAllowance)} · Goal ${formatINR(result.savingsGoal)}`
    );
  };

  const handleSkipLoadDemo = () => {
    setState(createRichMultiMonthDemoState(new Date(), true));
    setIsCardSetupOpen(false);
    showToast('Demo Salary Loaded (₹50,000)', '6 Salary Cards + 3 months of realistic UPI data ready.');
  };

  const handleUpdateQuestProgress = (questId: string, delta: number) => {
    setState((prev) => ({
      ...prev,
      quests: prev.quests.map((q) => {
        if (q.id !== questId || q.completed) return q;
        const nextProgress = Math.max(0, Math.min(q.target, q.progress + delta));
        return { ...q, progress: nextProgress };
      }),
    }));
  };

  const handleClaimQuest = (questId: string) => {
    const target = state.quests.find((q) => q.id === questId && !q.completed && q.progress >= q.target);
    if (!target) return;

    const xpResult = applyXpGain(state.profile, target.xpReward);
    setState((prev) => ({
      ...prev,
      profile: {
        ...xpResult.profile,
        streakDays: prev.profile.streakDays + 1,
      },
      quests: prev.quests.map((q) =>
        q.id === questId ? { ...q, completed: true, progress: q.target } : q
      ),
    }));

    showToast(
      `Quest claimed! +${target.xpReward} XP`,
      xpResult.leveledUp
        ? `Level Up! Welcome to ${xpResult.newTitle}.`
        : `Streak boosted to ${state.profile.streakDays + 1} days.`
    );
  };

  const handleAcceptSuggestedQuest = (suggestion: CustomQuestSuggestion) => {
    const exists = state.quests.some(
      (q) => q.title.trim().toLowerCase() === suggestion.title.trim().toLowerCase()
    );
    if (exists) return;

    setState((prev) => ({
      ...prev,
      quests: [
        {
          id: createId('q'),
          title: suggestion.title,
          description: suggestion.description,
          xpReward: suggestion.xpReward,
          targetCategory: suggestion.targetCategory,
          progress: 0,
          target: suggestion.target,
          completed: false,
          isAiGenerated: true,
        },
        ...prev.quests,
      ],
    }));

    showToast('Quest added to your active list', `${suggestion.title} (+${suggestion.xpReward} XP)`);
  };

  const handleRefreshAiAnalysis = async () => {
    setAiCoachError(null);
    setIsAnalyzingAi(true);
    try {
      const analysis = await analyzeFinancesWithAi({
        profile: state.profile,
        transactions: currentMonthTransactions,
        stats,
      });
      setState((prev) => ({
        ...prev,
        aiAnalysis: analysis,
      }));
      showToast(
        'Fresh AI Analysis Ready',
        `New archetype: ${analysis.personaTitle} + ${analysis.customQuests.length} custom quests.`
      );
    } catch (err) {
      const message =
        err instanceof GeminiServiceError
          ? err.message
          : 'Could not reach the AI coach right now. Please try again shortly.';
      setAiCoachError(message);
    } finally {
      setIsAnalyzingAi(false);
    }
  };

  const handleSaveProfileSettings = (updates: {
    name: string;
    monthlyAllowance: number;
    savingsGoal: number;
  }) => {
    setState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        ...updates,
      },
    }));
    showToast(
      'Salary settings saved',
      `Salary ${formatINR(updates.monthlyAllowance)} · Goal ${formatINR(updates.savingsGoal)}`
    );
  };

  const handleTogglePushAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushPermission('unsupported');
      showToast('Phone push alerts unavailable', 'In-app Dynamic Island alerts remain active.');
      return;
    }

    if (pushAlertsEnabled && window.Notification.permission === 'granted') {
      setPushAlertsEnabled(false);
      savePushOptIn(false);
      showToast('Phone push alerts paused', 'You will still see in-app Dynamic Island nudges.');
      return;
    }

    try {
      const permission =
        window.Notification.permission === 'granted'
          ? 'granted'
          : await window.Notification.requestPermission();
      setPushPermission(permission);
      if (permission === 'granted') {
        setPushAlertsEnabled(true);
        savePushOptIn(true);
        showToast(
          'Phone Push Alerts Enabled',
          'Your AI bestie will ping you when any Salary Card runs critically low.'
        );
      } else {
        setPushAlertsEnabled(false);
        savePushOptIn(false);
        showToast(
          'Notification permission declined',
          'You can re-enable browser notifications anytime in Settings.'
        );
      }
    } catch {
      setPushAlertsEnabled(false);
      savePushOptIn(false);
    }
  };

  const handleOpenNudges = () => {
    setIsNudgesOpen(true);
    setAlertHistory((prev) => prev.map((item) => (item.read ? item : { ...item, read: true })));
  };

  const handleResetSampleData = () => {
    setState(createRichMultiMonthDemoState(new Date(), true));
    setAiCoachError(null);
    alertedCyclesRef.current = {};
    saveAlertedCycles({});
    showToast('Rich multi-month demo loaded', '3 months of history + 6 Salary Cards ready.');
  };

  const handleExportBackup = () => {
    const payload = createBackupExportPayload(state);
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement('a');
    link.href = url;
    link.download = `brokenomore-backup-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Backup exported (.json)', 'Includes all Salary Cards, VPA memory, transactions & XP.');
  };

  const handleRestoreBackup = (rawJson: string): { ok: boolean; error?: string } => {
    try {
      const parsed = JSON.parse(rawJson) as unknown;
      const validated = validateBackupPayload(parsed);
      if (!validated.ok || !validated.state) {
        return { ok: false, error: validated.error ?? 'Invalid BrokeNoMore backup file.' };
      }
      setState(validated.state);
      setAiCoachError(null);
      showToast(
        'Backup restored successfully',
        `${validated.state.cards.length} cards · ${validated.state.transactions.length} transactions · ${validated.state.profile.xp} XP.`
      );
      return { ok: true };
    } catch {
      return { ok: false, error: 'Selected file is not valid JSON.' };
    }
  };

  const handleClearTransactions = () => {
    setState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        rolledOverByMonth: {},
      },
      transactions: [],
    }));
    alertedCyclesRef.current = {};
    saveAlertedCycles({});
    showToast('Transactions cleared', 'Start fresh with Scan & Pay or Import Bank Statement.');
  };

  const isAnyModalOpen =
    isSettingsOpen ||
    isCardSetupOpen ||
    isScanPayOpen ||
    Boolean(coverTargetCardId) ||
    isStatementModalOpen ||
    isNudgesOpen;

  return (
    <div className="min-h-[100dvh] studio-canvas flex justify-center overflow-x-hidden transition-colors duration-300">
      <div className="w-full max-w-[430px] mx-auto min-h-[100dvh] overflow-x-hidden relative studio-canvas sm:border-x sm:border-[var(--hw-border)] sm:shadow-[0_0_60px_rgba(42,27,40,0.06)] dark:sm:shadow-[0_0_70px_rgba(0,0,0,0.5)] flex flex-col [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] transition-colors duration-300">
        <OfflineIndicator />

        <LowBalanceIslandAlert
          alert={activeIslandAlert}
          onDismiss={() => {
            if (islandAlertTimerRef.current) {
              window.clearTimeout(islandAlertTimerRef.current);
            }
            setActiveIslandAlert(null);
          }}
          onTopUpCard={(cardId) => setCoverTargetCardId(cardId)}
        />

        <div
          className={`flex flex-col flex-1 transition-all duration-300 ease-out origin-top ${
            isAnyModalOpen ? 'scale-[0.98] opacity-90 pointer-events-none select-none' : 'scale-100 opacity-100'
          }`}
        >
          <HeaderBar
            profile={state.profile}
            levelInfo={levelInfo}
            activeTab={activeTab}
            theme={theme}
            unreadNudgesCount={unreadNudgesCount}
            onToggleTheme={toggleTheme}
            onOpenRoast={() => setActiveTab('roast')}
            onOpenNudges={handleOpenNudges}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />

          <main className="flex-1 pb-32 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
            {activeTab === 'dashboard' && (
              <DashboardTab
                profile={state.profile}
                cards={state.cards}
                cardBalances={cardBalances}
                transactions={currentMonthTransactions}
                allTransactions={state.transactions}
                stats={stats}
                coolOffItems={state.coolOffItems}
                onDeleteTransaction={handleDeleteTransaction}
                onToggleTransactionImpulse={handleToggleTransactionImpulse}
                onUpdateTransactionSplit={handleUpdateTransactionSplit}
                onSettleUdhaar={handleSettleUdhaar}
                onFreezeImpulse={handleFreezeImpulse}
                onResolveCoolOff={handleResolveCoolOff}
                onNavigateAiDrop={() => setActiveTab('ai-drop')}
                onOpenCardSetup={() => setIsCardSetupOpen(true)}
                onOpenScanPayForCard={(cardId) => {
                  setScanPayCardId(cardId);
                  setIsScanPayOpen(true);
                }}
                onOpenCoverTransfer={(cardId) => setCoverTargetCardId(cardId)}
                onOpenStatementImport={() => setIsStatementModalOpen(true)}
                onSimulatePaydayRollover={handleSimulatePaydayRollover}
                unspentRolloverPreview={unspentRolloverPreview}
              />
            )}

            {activeTab === 'summary' && (
              <SummaryTab
                profile={state.profile}
                cards={state.cards}
                cardBalances={cardBalances}
                transactions={state.transactions}
                currentMonthStats={stats}
                coolOffItems={state.coolOffItems}
                onFreezeImpulse={handleFreezeImpulse}
                onResolveCoolOff={handleResolveCoolOff}
                onOpenRoastCard={() => setActiveTab('roast')}
              />
            )}

            {activeTab === 'ai-drop' && (
              <AiDropTab
                cards={state.cards}
                sharedReceiptFile={sharedReceiptFile}
                sharedTextPayload={sharedTextPayload}
                onConsumeSharedPayload={() => {
                  setSharedReceiptFile(null);
                  setSharedTextPayload(null);
                }}
                onOpenStatementImport={() => setIsStatementModalOpen(true)}
                onAddParsedTransactions={handleAddParsedTransactions}
              />
            )}

            {activeTab === 'quests' && (
              <QuestsTab
                quests={state.quests}
                suggestedQuests={state.aiAnalysis?.customQuests ?? []}
                isGeneratingAi={isAnalyzingAi}
                aiError={aiCoachError}
                onGenerateAiQuests={handleRefreshAiAnalysis}
                onAcceptSuggestedQuest={handleAcceptSuggestedQuest}
                onUpdateQuestProgress={handleUpdateQuestProgress}
                onClaimQuest={handleClaimQuest}
              />
            )}

            {activeTab === 'roast' && (
              <RoastCardTab
                profile={state.profile}
                stats={stats}
                levelInfo={levelInfo}
                analysis={state.aiAnalysis}
                existingQuests={state.quests}
                theme={theme}
                isRefreshing={isAnalyzingAi}
                aiError={aiCoachError}
                onRefreshAnalysis={handleRefreshAiAnalysis}
                onAcceptSuggestedQuest={handleAcceptSuggestedQuest}
                onNotify={showToast}
              />
            )}
          </main>
        </div>

        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

        <BottomNav
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onOpenScanPay={() => {
            setScanPayCardId(null);
            setIsScanPayOpen(true);
          }}
          readyQuestsCount={readyQuestsCount}
        />

        <OnboardingWizardModal
          key={`onboard-${isCardSetupOpen}-${state.cards.length}`}
          isOpen={isCardSetupOpen}
          isFirstVisit={!state.profile.hasCompletedOnboarding}
          initialProfile={state.profile}
          initialCards={state.cards}
          onClose={() => setIsCardSetupOpen(false)}
          onSkipLoadDemo={handleSkipLoadDemo}
          onComplete={handleCompleteOnboarding}
        />

        <ScanPayModal
          key={`scanpay-${isScanPayOpen}-${scanPayCardId ?? 'global'}`}
          isOpen={isScanPayOpen}
          preselectedCardId={scanPayCardId}
          cards={state.cards}
          cardBalances={cardBalances}
          merchantMemory={state.merchantMemory}
          onClose={() => {
            setIsScanPayOpen(false);
            setScanPayCardId(null);
          }}
          onCompletePayment={handleCompleteScanPay}
        />

        <CoverTransferModal
          key={`cover-${coverTargetCardId ?? 'none'}`}
          isOpen={Boolean(coverTargetCardId)}
          targetCardId={coverTargetCardId}
          cardBalances={cardBalances}
          onClose={() => setCoverTargetCardId(null)}
          onTransfer={handleCardTransfer}
        />

        <StatementImportModal
          isOpen={isStatementModalOpen}
          cards={state.cards}
          onClose={() => setIsStatementModalOpen(false)}
          onConfirmImport={(items) => handleAddParsedTransactions(items, 'bank-statement')}
        />

        <NotificationsDrawer
          isOpen={isNudgesOpen}
          alerts={alertHistory}
          onClose={() => setIsNudgesOpen(false)}
          onTopUpCard={(cardId) => setCoverTargetCardId(cardId)}
          onClearAll={() => {
            setAlertHistory([]);
            showToast('Alert history cleared', 'Future low-balance bestie nudges will appear here.');
          }}
        />

        <SettingsModal
          key={`${state.profile.name}-${state.profile.monthlyAllowance}-${state.profile.savingsGoal}-${isSettingsOpen}`}
          isOpen={isSettingsOpen}
          profile={state.profile}
          unspentRolloverPreview={unspentRolloverPreview}
          pushAlertsEnabled={pushAlertsEnabled}
          pushPermission={pushPermission}
          onTogglePushAlerts={handleTogglePushAlerts}
          onClose={() => setIsSettingsOpen(false)}
          onSaveProfile={handleSaveProfileSettings}
          onOpenCardSetup={() => setIsCardSetupOpen(true)}
          onSimulatePaydayRollover={handleSimulatePaydayRollover}
          onExportBackup={handleExportBackup}
          onRestoreBackup={handleRestoreBackup}
          onResetSampleData={handleResetSampleData}
          onClearTransactions={handleClearTransactions}
        />
      </div>
    </div>
  );
}
