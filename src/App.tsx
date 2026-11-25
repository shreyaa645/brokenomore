import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppState,
  CustomQuestSuggestion,
  ExpenseCategory,
  ParsedExpenseDraft,
  SalaryCard,
  TabId,
  Transaction,
  TransactionSource,
} from './types';
import {
  applyXpGain,
  calculateBudgetStats,
  calculateCardBalances,
  createId,
  createRichMultiMonthDemoState,
  formatINR,
  getCurrentMonthTransactions,
  getCycleMonthKey,
  getLevelInfo,
  simulatePaydayRollover,
  transferBetweenCards,
} from './utils/finance';
import { findMatchingCardForCategory } from './utils/upi';
import { loadAppState, saveAppState } from './utils/storage';
import { analyzeFinancesWithAi, GeminiServiceError } from './services/geminiService';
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

  // Incoming PWA Share-Sheet payloads
  const [sharedReceiptFile, setSharedReceiptFile] = useState<File | null>(null);
  const [sharedTextPayload, setSharedTextPayload] = useState<string | null>(null);

  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [aiCoachError, setAiCoachError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    saveAppState(state);
  }, [state]);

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

  const showToast = (title: string, detail?: string) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: createId('toast'), title, detail });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4400);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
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
  };

  const handleCompleteScanPay = (payload: {
    title: string;
    amount: number;
    category: ExpenseCategory;
    cardId: string;
    vpa: string;
    isImpulse: boolean;
  }) => {
    handleAddParsedTransactions([payload], 'upi-scan-pay');
  };

  const handleDeleteTransaction = (id: string) => {
    const target = state.transactions.find((t) => t.id === id);
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((t) => t.id !== id),
    }));
    if (target) {
      showToast(`Removed ${target.title}`, `${formatINR(target.amount)} restored to your Salary Card.`);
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
    setState((prev) => ({
      ...prev,
      profile: res.profile,
    }));
    showToast(
      `Payday Rollover! Swept ${formatINR(res.sweptAmount)} · +300 XP`,
      res.leveledUp
        ? `Level Up! You are now a ${res.newTitle}.`
        : `Savings Vault is now ${formatINR(res.profile.savingsVault)}.`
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

  const handleResetSampleData = () => {
    setState(createRichMultiMonthDemoState(new Date(), true));
    setAiCoachError(null);
    showToast('Rich multi-month demo loaded', '3 months of history + 6 Salary Cards ready.');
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
    showToast('Transactions cleared', 'Start fresh with Scan & Pay or Import Bank Statement.');
  };

  const isAnyModalOpen =
    isSettingsOpen ||
    isCardSetupOpen ||
    isScanPayOpen ||
    Boolean(coverTargetCardId) ||
    isStatementModalOpen;

  return (
    <div className="min-h-[100dvh] studio-canvas flex justify-center overflow-x-hidden transition-colors duration-300">
      <div className="w-full max-w-[430px] mx-auto min-h-[100dvh] overflow-x-hidden relative studio-canvas sm:border-x sm:border-[var(--hw-border)] sm:shadow-[0_0_60px_rgba(42,27,40,0.06)] dark:sm:shadow-[0_0_70px_rgba(0,0,0,0.5)] flex flex-col [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] transition-colors duration-300">
        <OfflineIndicator />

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
            onToggleTheme={toggleTheme}
            onOpenRoast={() => setActiveTab('roast')}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />

          <main className="flex-1 pb-32 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
            {activeTab === 'dashboard' && (
              <DashboardTab
                profile={state.profile}
                cards={state.cards}
                cardBalances={cardBalances}
                transactions={currentMonthTransactions}
                stats={stats}
                onDeleteTransaction={handleDeleteTransaction}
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

        <SettingsModal
          key={`${state.profile.name}-${state.profile.monthlyAllowance}-${state.profile.savingsGoal}-${isSettingsOpen}`}
          isOpen={isSettingsOpen}
          profile={state.profile}
          unspentRolloverPreview={unspentRolloverPreview}
          onClose={() => setIsSettingsOpen(false)}
          onSaveProfile={handleSaveProfileSettings}
          onOpenCardSetup={() => setIsCardSetupOpen(true)}
          onSimulatePaydayRollover={handleSimulatePaydayRollover}
          onResetSampleData={handleResetSampleData}
          onClearTransactions={handleClearTransactions}
        />
      </div>
    </div>
  );
}
