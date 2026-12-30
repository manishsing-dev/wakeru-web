'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SimpleBarChart, SimpleDonut } from '@/components/charts/Charts';
import {
  useBills,
  useBudget,
  useContributeToGoal,
  useCreateBill,
  useCreateGoal,
  useCreateLending,
  useDeleteBudget,
  useFinanceAnalytics,
  useFinanceDashboard,
  useGoals,
  useLendingList,
  usePayBill,
  useSetBudget,
  useSkipBill,
  useSpendingStreak,
  useSyncTripExpenses,
  useUpdateBudgetEntry,
} from '@/hooks/useFinance';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { dedupeClientFinanceTransactions } from '@/lib/financeDedupe';
import { HeroHorizonBackdrop } from '@/components/dashboard/DashboardArtwork';
import { BackgroundPattern } from '@/components/background-patterns';
import { showConfirmDialog } from '@/stores/dialog.store';
import { useRegionStore } from '@/stores/region.store';
import { showToast } from '@/stores/toast.store';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button, IconButton } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  EmptyState,
  ProgressBar,
  RetryErrorState,
  Skeleton,
} from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import {
  ScrollableTabs,
  SegmentedTabs,
} from '@/design-system/components/SegmentedControl';
import { TransactionTimeline } from '@/design-system/components/TransactionTimeline';
import { Typography } from '@/design-system/components/Typography';
import {
  BillEditModal,
  GoalEditModal,
} from './_components/FinanceBillGoalModals';
import { FinanceDebtsPanel } from './_components/FinanceDebtsPanel';
import { FinanceReportsPanel } from './_components/FinanceReportsPanel';

type FinanceTabId =
  | 'Overview'
  | 'Analytics'
  | 'Budget'
  | 'Bills'
  | 'Goals'
  | 'Debts';

const FINANCE_TABS: Array<{
  key: FinanceTabId;
  label: string;
  icon: AppIconName;
}> = [
  { key: 'Overview', label: 'Overview', icon: 'home' },
  { key: 'Analytics', label: 'Analytics', icon: 'bar-chart-2' },
  { key: 'Budget', label: 'Budget', icon: 'pie-chart' },
  { key: 'Bills', label: 'Bills', icon: 'file-text' },
  { key: 'Goals', label: 'Goals', icon: 'sparkles' },
  { key: 'Debts', label: 'Debts', icon: 'users' },
];

const PERIOD_TABS = new Set<FinanceTabId>(['Overview', 'Analytics', 'Budget']);

function currentYM(): string {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const total = y * 12 + (m - 1) + delta;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
  });
}

const CHART_PALETTE = [
  'var(--token-domain-colors-expense-category-food)',
  'var(--token-domain-colors-expense-category-stay)',
  'var(--token-domain-colors-expense-category-transport)',
  'var(--token-domain-colors-expense-category-activity)',
  'var(--token-domain-colors-expense-category-shopping)',
  'var(--token-domain-colors-expense-category-other)',
];

export function FinanceClient() {
  const router = useRouter();
  const regionCurrency = useRegionStore((s) => s.currency) || 'INR';
  const [activeTab, setActiveTab] = useState<FinanceTabId>('Overview');
  const [includeTripExpenses, setIncludeTripExpenses] = useState(false);
  const [month, setMonth] = useState<string>(currentYM);
  const [billSearch, setBillSearch] = useState('');

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [budgetInput, setBudgetInput] = useState('50000');

  const [billModalOpen, setBillModalOpen] = useState(false);
  const [billTitle, setBillTitle] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billDueDate, setBillDueDate] = useState(() =>
    new Date().toISOString().split('T')[0],
  );

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');

  const [contributeTarget, setContributeTarget] = useState<{
    id: string;
    title: string;
    currency: string;
  } | null>(null);
  const [contributeAmount, setContributeAmount] = useState('1000');

  const [lendingModalOpen, setLendingModalOpen] = useState(false);
  const [lendingType, setLendingType] = useState<'lent' | 'borrowed'>('lent');
  const [lendingPerson, setLendingPerson] = useState('');
  const [lendingAmount, setLendingAmount] = useState('');

  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);

  const {
    data: dashboard,
    isLoading,
    isError,
    error,
    isFetching,
    refetch,
  } = useFinanceDashboard({ month, includeTripExpenses });

  const { data: analytics } = useFinanceAnalytics({
    period: 'month',
    includeTripExpenses,
  });
  const { data: streak } = useSpendingStreak();
  const { data: budget } = useBudget({ month, includeTripExpenses });
  const { data: bills = [] } = useBills();
  const { data: goals = [] } = useGoals();
  const { data: lendingData } = useLendingList({ limit: 50 });

  const syncTripsMutation = useSyncTripExpenses();
  const setBudgetMutation = useSetBudget();
  const updateBudgetMutation = useUpdateBudgetEntry();
  const deleteBudgetMutation = useDeleteBudget();
  const createBillMutation = useCreateBill();
  const payBillMutation = usePayBill();
  const skipBillMutation = useSkipBill();
  const createGoalMutation = useCreateGoal();
  const contributeGoalMutation = useContributeToGoal();
  const createLendingMutation = useCreateLending();

  const lendingRecords = useMemo(() => {
    if (!lendingData) return [];
    const obj = lendingData as unknown as Record<string, unknown>;
    if (Array.isArray(obj.records)) return obj.records as Array<Record<string, unknown>>;
    if (Array.isArray(obj.lending)) return obj.lending as Array<Record<string, unknown>>;
    if (Array.isArray(obj.items)) return obj.items as Array<Record<string, unknown>>;
    return [];
  }, [lendingData]);

  const mo = dashboard?.monthlyOverview;
  const budgetCurrency = mo?.currency || regionCurrency;
  const spent = Number(mo?.totalExpense ?? 0);
  const income = Number(mo?.totalIncome ?? 0);
  const budgetCap = Number(mo?.budget ?? budget?.totalBudget ?? 0);
  const dailyAvg = Number(mo?.averageDailyExpense ?? 0);
  const hasBudget = budgetCap > 0;
  const isOver = hasBudget && spent > budgetCap;
  const left = Math.max(budgetCap - spent, 0);
  const over = Math.max(spent - budgetCap, 0);
  const percent = hasBudget ? (spent / budgetCap) * 100 : 0;
  const rawTxCount = Number(dashboard?.stats?.transactionCount ?? 0);
  const filteredRecentCount = (dashboard?.recentTransactions ?? []).length;
  const txCount =
    !includeTripExpenses && filteredRecentCount < 10
      ? filteredRecentCount
      : rawTxCount;
  const pendingDebtsCount = Number(
    dashboard?.stats?.pendingDebtsCount ?? dashboard?.debts?.length ?? 0,
  );
  const manualExpensesAmt = Number(mo?.manualExpenses ?? 0);
  const tripExpensesAmt = Number(mo?.tripExpenses ?? 0);
  const recentTransactionItems = (() => {
    const dedupedRecent = dedupeClientFinanceTransactions(
      (dashboard?.recentTransactions ?? []) as Array<
        NonNullable<typeof dashboard>['recentTransactions'][number] & {
          expenseId?: string;
          isAutoGenerated?: boolean;
          myShare?: number;
          settlementId?: string | null;
        }
      >,
    );
    return dedupedRecent.slice(0, 8).map((transaction, index) => {
      const isIncome =
        transaction.type === 'income' ||
        transaction.type === 'settlement_received';
      const isTripShare = transaction.type === 'trip_expense';
      const category = transaction.category || 'other';
      const displayAmount = isTripShare
        ? (transaction.myShare ?? transaction.amount ?? 0)
        : (transaction.amount ?? 0);
      return {
        id: transaction._id || `${transaction.title}-${transaction.date}-${index}`,
        source: transaction,
        title: transaction.title || 'Transaction',
        date: transaction.date,
        amount: displayAmount,
        currency: transaction.currency || regionCurrency,
        category: category.toLowerCase(),
        categoryLabel: isTripShare ? `Trip share · ${category}` : `Personal · ${category}`,
        detail: [
          transaction.paymentMethod,
          transaction.tripName,
        ]
          .filter(Boolean)
          .join(' · '),
        direction: isIncome ? ('credit' as const) : ('debit' as const),
      };
    });
  })();

  // Sparse months work better as a full-width ledger followed by compact summaries.
  // Never stretch the cards to fill empty space or invent transactions.
  const sparseOverview = Boolean(dashboard && recentTransactionItems.length <= 2);
  const showPeriodControls = PERIOD_TABS.has(activeTab);

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(budgetInput);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      showToast.warning('Invalid Amount', 'Enter a positive monthly budget amount.');
      return;
    }
    try {
      if (budget?._id) {
        await updateBudgetMutation.mutateAsync({
          id: budget._id,
          data: {
            totalBudget: numeric,
            categoryBudgets: budget.categoryBudgets || [],
          },
        });
      } else {
        await setBudgetMutation.mutateAsync({
          month,
          totalBudget: numeric,
          categoryBudgets: budget?.categoryBudgets || [],
        });
      }
      showToast.success('Budget Saved', `Monthly cap updated for ${monthLabel(month)}.`);
      setBudgetModalOpen(false);
    } catch (err) {
      showToast.fromError(err, 'Budget Update Failed');
    }
  };

  const handleDeleteCurrentBudget = () => {
    if (!budget?._id) return;
    showConfirmDialog({
      title: `Delete ${monthLabel(month)} Budget?`,
      message: 'Remove the monthly budget ceiling and category limits for this month?',
      confirmLabel: 'Delete Budget',
      destructive: true,
      onConfirm: () => {
        deleteBudgetMutation.mutate(budget._id, {
          onSuccess: () => showToast.success('Deleted', `Cleared budget for ${monthLabel(month)}.`),
          onError: (err) => showToast.fromError(err, 'Delete Failed'),
        });
      },
    });
  };

  const handleCreateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(billAmount);
    if (!billTitle.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      showToast.warning('Required Fields', 'Enter bill title and amount.');
      return;
    }
    try {
      await createBillMutation.mutateAsync({
        title: billTitle.trim(),
        amount: numeric,
        currency: regionCurrency,
        dueDate: billDueDate,
        frequency: 'monthly',
        category: 'bills',
        autoPay: false,
        reminderDays: 3,
      });
      showToast.success('Bill Added', `${billTitle.trim()} scheduled.`);
      setBillTitle('');
      setBillAmount('');
      setBillModalOpen(false);
    } catch (err) {
      showToast.fromError(err, 'Bill Creation Failed');
    }
  };

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(goalTarget);
    if (!goalTitle.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      showToast.warning('Required Fields', 'Enter goal title and target amount.');
      return;
    }
    try {
      await createGoalMutation.mutateAsync({
        title: goalTitle.trim(),
        targetAmount: numeric,
        currency: regionCurrency,
        targetDate: new Date(Date.now() + 90 * 86_400_000).toISOString(),
        category: 'travel',
      });
      showToast.success('Goal Created', `${goalTitle.trim()} added to savings goals.`);
      setGoalTitle('');
      setGoalTarget('');
      setGoalModalOpen(false);
    } catch (err) {
      showToast.fromError(err, 'Goal Creation Failed');
    }
  };

  const handleCreateLending = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(lendingAmount);
    if (!lendingPerson.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      showToast.warning('Required Fields', 'Enter person name and amount.');
      return;
    }
    try {
      await createLendingMutation.mutateAsync({
        type: lendingType,
        personName: lendingPerson.trim(),
        amount: numeric,
        date: new Date().toISOString(),
      });
      showToast.success('Entry Saved', 'Lending record logged cleanly.');
      setLendingPerson('');
      setLendingAmount('');
      setLendingModalOpen(false);
    } catch (err) {
      showToast.fromError(err, 'Lending Entry Failed');
    }
  };

  return (
    <div className="space-y-6">
      {mo?.excludedCurrencies?.length ? (
        <p role="status" className="text-sm">
          Budget totals include {budgetCurrency} only. Transactions in {mo.excludedCurrencies.join(', ')} remain in your history.
        </p>
      ) : null}
      <section
        className="workspace-page-hero relative isolate overflow-hidden border"
        style={{
          borderRadius: 'var(--token-semantic-radii-card)',
          backgroundColor:
            'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 88%, transparent)',
          borderColor: 'var(--token-semantic-colors-border-subtle)',
          boxShadow: 'var(--token-semantic-shadows-card)',
        }}
      >
        <HeroHorizonBackdrop />
        <BackgroundPattern
          variant="hero"
          density="subtle"
          className="absolute inset-0 z-0"
        />

        <div className="workspace-page-hero-body relative z-10">
          <div className="workspace-page-hero-copy">
            <Typography
              variant="caption"
              weight="bold"
              style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
            >
              PERSONAL FINANCE
            </Typography>
            <Typography variant="h1" weight="bold" color="textPrimary" style={{ fontSize: 'var(--workspace-hero-title-size)' }}>
              Regular Expenses
            </Typography>
            <Typography variant="bodySm" color="textSecondary">
              Track monthly spending, budgets, bills, savings goals, and IOUs.
            </Typography>
          </div>

          <div className="workspace-page-hero-actions">
            <IconButton
              variant="glass"
              size="sm"
              className="shrink-0"
              label="Refresh finance data"
              icon={<AppIcon name="refresh-cw" size={16} />}
              loading={isFetching}
              onClick={() => void refetch()}
              style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
            />
            <Button
              variant="primary"
              size="sm"
              onClick={() => router.push('/finance/add')}
              leftIcon={<AppIcon name="plus" size={16} />}
              style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
            >
              Log Expense
            </Button>
          </div>
        </div>
      </section>

      {/* Period & Lens Controls */}
      <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <ScrollableTabs
            tabs={FINANCE_TABS}
            activeKey={activeTab}
            onChange={setActiveTab}
            size="sm"
            compact
            ariaLabel="Finance views"
          />
        </div>

        {showPeriodControls ? (
          <div className="flex flex-nowrap items-center gap-2 shrink-0 self-start lg:self-auto">
            <SegmentedTabs<'personal' | 'trips'>
              tabs={[
                { key: 'personal', label: 'Personal' },
                { key: 'trips', label: 'Include trips' },
              ]}
              activeKey={includeTripExpenses ? 'trips' : 'personal'}
              onChange={(key) => setIncludeTripExpenses(key === 'trips')}
              size="sm"
              compact
            />

            <div
              className="inline-flex items-center gap-1 rounded-xl border px-2"
              style={{
                backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                borderColor: 'var(--token-semantic-colors-border-default)',
                boxShadow: 'var(--token-semantic-shadows-card)',
                minHeight: 'var(--token-semantic-sizes-control-md)',
              }}
            >
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => setMonth((prev) => shiftMonth(prev, -1))}
                className="p-1.5 rounded-lg cursor-pointer"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                <AppIcon name="chevron-left" size={15} />
              </button>
              <button
                type="button"
                onClick={() => setMonth(currentYM())}
                className="px-2 text-xs font-bold whitespace-nowrap cursor-pointer"
                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
              >
                {monthLabel(month)}
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => setMonth((prev) => shiftMonth(prev, 1))}
                className="p-1.5 rounded-lg cursor-pointer"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                <AppIcon name="chevron-right" size={15} />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* 4 KPI Quick Stats */}
      {isLoading && !dashboard ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Skeleton height={100} />
          <Skeleton height={100} />
          <Skeleton height={100} />
          <Skeleton height={100} />
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <Card
            variant="medium"
            padding="md"
            interactive
            onPress={() => setActiveTab('Analytics')}
            className="space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <Typography variant="caption" color="textTertiary">
                SPENT
              </Typography>
              {hasBudget ? (
                <Badge
                  variant={isOver ? 'danger' : 'neutral'}
                  label={`${Math.round(percent)}%`}
                />
              ) : null}
            </div>
            <Typography
              variant="h3"
              weight="bold"
              color={isOver ? 'danger' : 'textPrimary'}
            >
              {formatCurrency(spent, budgetCurrency)}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              {includeTripExpenses && (tripExpensesAmt > 0 || manualExpensesAmt > 0)
                ? `Personal ${formatCurrency(manualExpensesAmt, budgetCurrency)} · Trip shares ${formatCurrency(tripExpensesAmt, budgetCurrency)}`
                : hasBudget
                  ? `of ${formatCurrency(budgetCap, budgetCurrency)} limit`
                  : `Avg ${formatCurrency(dailyAvg, budgetCurrency)}/day`}
            </Typography>
            {hasBudget ? (
              <ProgressBar
                progress={percent / 100}
                variant={isOver ? 'danger' : 'accent'}
              />
            ) : null}
          </Card>

          <Card
            variant="medium"
            padding="md"
            interactive
            onPress={() =>
              hasBudget ? setActiveTab('Budget') : setBudgetModalOpen(true)
            }
            className="space-y-1.5"
          >
            <Typography variant="caption" color="textTertiary">
              {isOver ? 'OVER BUDGET' : hasBudget ? 'LEFT TO SPEND' : 'BUDGET'}
            </Typography>
            <Typography
              variant="h3"
              weight="bold"
              color={
                hasBudget ? (isOver ? 'danger' : 'success') : 'primary'
              }
            >
              {hasBudget
                ? formatCurrency(isOver ? over : left, budgetCurrency)
                : 'Set cap'}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              {hasBudget
                ? isOver
                  ? 'Above monthly cap'
                  : 'Remaining this month'
                : 'Click to configure'}
            </Typography>
          </Card>

          <Card
            variant="medium"
            padding="md"
            interactive
            onPress={() => setActiveTab('Analytics')}
            className="space-y-1.5"
          >
            <Typography variant="caption" color="textTertiary">
              {income > 0 ? 'INCOME' : 'TRANSACTIONS'}
            </Typography>
            <Typography
              variant="h3"
              weight="bold"
              color={income > 0 ? 'success' : 'textPrimary'}
            >
              {income > 0 ? formatCurrency(income, budgetCurrency) : String(txCount)}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              {txCount} logged entr{txCount === 1 ? 'y' : 'ies'}
            </Typography>
          </Card>

          <Card
            variant="medium"
            padding="md"
            interactive
            onPress={() => setActiveTab('Debts')}
            className="space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <Typography variant="caption" color="textTertiary">
                SPLITS &amp; DEBTS
              </Typography>
              {pendingDebtsCount > 0 ? (
                <Badge variant="warning" label="Pending" />
              ) : null}
            </div>
            <Typography
              variant="h3"
              weight="bold"
              color={pendingDebtsCount > 0 ? 'warning' : 'success'}
            >
              {pendingDebtsCount > 0 ? String(pendingDebtsCount) : 'Settled'}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              {pendingDebtsCount > 0
                ? 'Awaiting settlement'
                : 'No pending balances'}
            </Typography>
          </Card>
        </div>
      )}

      {isError ? (
        <RetryErrorState
          title="Could not load Finance Dashboard"
          message={
            error instanceof Error
              ? error.message
              : 'Check your connection and retry.'
          }
          onRetry={() => void refetch()}
        />
      ) : null}

      {/* Tab Content */}
      {isError ? null : activeTab === 'Overview' ? (
        <div data-testid="finance-overview" className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className={sparseOverview ? "min-w-0 lg:col-span-12" : "min-w-0 lg:col-span-7"}>
            <GlassCard padding="lg" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  Recent Transactions
                </Typography>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    loading={syncTripsMutation.isPending}
                    onClick={() => void syncTripsMutation.mutateAsync(undefined)}
                  >
                    Sync Trip Expenses
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => router.push('/finance/timeline')}
                  >
                    Timeline
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => router.push('/finance/transactions')}
                  >
                    View All
                  </Button>
                </div>
              </div>

              {isLoading && !dashboard ? (
                <div className="space-y-3 py-2" aria-busy="true" aria-label="Loading transactions">
                  <Skeleton height={54} />
                  <Skeleton height={54} />
                  <Skeleton height={54} />
                </div>
              ) : recentTransactionItems.length === 0 ? (
                <EmptyState
                  icon="wallet"
                  title="No transactions recorded"
                  description={
                    includeTripExpenses
                      ? `No personal entries or synced trip shares found for ${monthLabel(month)}. Use Sync Trip Expenses to pull missing trip shares.`
                      : `No personal entries logged for ${monthLabel(month)}. Switch to Include trips to include your trip shares.`
                  }
                  actionLabel="Add Transaction"
                  onAction={() => router.push('/finance/transaction/create')}
                />
              ) : (
                <TransactionTimeline
                  items={recentTransactionItems}
                  newestFirst
                  contained={false}
                  onItemClick={(transaction) =>
                    router.push(`/finance/transaction/${transaction._id}`)
                  }
                />
              )}
            </GlassCard>
          </div>

          <div className={sparseOverview ? "min-w-0 lg:col-span-12 grid grid-cols-1 gap-5 items-start md:grid-cols-2" : "min-w-0 lg:col-span-5 flex flex-col gap-5"}>
            {streak ? (
              <Card variant="outlined" padding="md" className="flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <Typography variant="caption" weight="bold" color="textTertiary">
                    UNDER-BUDGET STREAK
                  </Typography>
                  <Typography variant="h3" weight="bold" color="textPrimary">
                    {streak.currentStreak} day{streak.currentStreak === 1 ? '' : 's'}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    Longest streak: {streak.longestStreak} day{streak.longestStreak === 1 ? '' : 's'}
                  </Typography>
                </div>
                <Badge
                  variant={streak.isActive ? 'success' : 'neutral'}
                  label={streak.isActive ? 'Active' : 'Paused'}
                />
              </Card>
            ) : null}

            <Card variant="outlined" padding="lg" className={sparseOverview && !streak ? "space-y-4 md:col-span-2" : "space-y-4"}>
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Category Breakdown
              </Typography>
              {isLoading && !dashboard ? (
                <div className="space-y-3 py-1" aria-busy="true" aria-label="Loading categories">
                  <Skeleton height={28} />
                  <Skeleton height={28} />
                </div>
              ) : (dashboard?.categoryBreakdown ?? []).length === 0 ? (
                <Typography variant="bodySm" color="textSecondary">
                  No category spend recorded for {monthLabel(month)}.
                </Typography>
              ) : (
                <div className="space-y-3">
                  {(dashboard?.categoryBreakdown ?? []).map((item, idx) => (
                    <div key={item.category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <Typography variant="caption" weight="semibold" color="textPrimary">
                          {item.category}
                        </Typography>
                        <Typography
                          variant="caption"
                          weight="bold"
                          color={item.isOverBudget ? 'danger' : 'textPrimary'}
                        >
                          {formatCurrency(item.spent, budgetCurrency)}
                        </Typography>
                      </div>
                      <ProgressBar
                        progress={Math.min((item.percentOfTotal || 0) / 100, 1)}
                        variant={item.isOverBudget ? 'danger' : idx === 0 ? 'accent' : 'default'}
                      />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      ) : null}

      {activeTab === 'Analytics' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <GlassCard padding="lg" className="space-y-4">
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Category Share
              </Typography>
              {(dashboard?.categoryBreakdown ?? []).length === 0 ? (
                <EmptyState
                  icon="pie-chart"
                  title="No analytics yet"
                  description="Add expenses for this period to view category breakdowns."
                />
              ) : (
                <SimpleDonut
                  data={(dashboard?.categoryBreakdown ?? []).slice(0, 6).map((c, idx) => ({
                    label: c.category,
                    value: c.spent,
                    percentage: c.percentOfTotal || 0,
                    color: CHART_PALETTE[idx % CHART_PALETTE.length],
                  }))}
                  totalValue={formatCurrency(spent, budgetCurrency)}
                  totalLabel="Total Spend"
                  size={216}
                  balanced
                />
              )}
            </GlassCard>

            <GlassCard padding="lg" className="space-y-4">
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Income vs Expense Summary
              </Typography>
              <SimpleBarChart
                data={[
                  {
                    label: 'Income',
                    value: income,
                    color: 'var(--token-semantic-colors-feedback-success)',
                  },
                  {
                    label: 'Expense',
                    value: spent,
                    color: 'var(--token-semantic-colors-interaction-primary-default)',
                  },
                  {
                    label: 'Budget',
                    value: budgetCap,
                    color: 'var(--token-semantic-colors-feedback-warning)',
                  },
                ]}
                height={180}
              />
              {analytics ? (
                <Typography variant="caption" color="textSecondary">
                  Includes {includeTripExpenses ? 'personal + trip' : 'personal only'} entries.
                </Typography>
              ) : null}
            </GlassCard>
          </div>

          <FinanceReportsPanel month={month} currency={regionCurrency} />
        </div>
      ) : null}

      {activeTab === 'Budget' ? (
        <GlassCard padding="lg" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Monthly Budget — {monthLabel(month)}
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Monitor total cap &amp; category limits.
              </Typography>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {budget?._id ? (
                <Button
                  variant="danger"
                  size="sm"
                  loading={deleteBudgetMutation.isPending}
                  onClick={handleDeleteCurrentBudget}
                >
                  Delete
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push('/finance/budget')}
              >
                Full Budget Editor
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setBudgetInput(String(budgetCap || 50000));
                  setBudgetModalOpen(true);
                }}
              >
                Update Cap
              </Button>
            </div>
          </div>

          <ProgressBar
            progress={hasBudget ? percent / 100 : 0}
            showLabel
            label={`${formatCurrency(spent, budgetCurrency)} spent of ${formatCurrency(budgetCap, budgetCurrency)}`}
            variant={isOver ? 'danger' : 'accent'}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(budget?.categoryBudgets ?? []).map((cb) => {
              const ratio = cb.amount > 0 ? cb.spent / cb.amount : 0;
              return (
                <Card key={cb.category} variant="outlined" padding="md" className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Typography variant="bodySm" weight="bold" color="textPrimary">
                      {cb.category}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {formatCurrency(cb.spent, budgetCurrency)} / {formatCurrency(cb.amount, budgetCurrency)}
                    </Typography>
                  </div>
                  <ProgressBar
                    progress={ratio}
                    variant={ratio > 1 ? 'danger' : ratio > 0.8 ? 'warning' : 'success'}
                  />
                </Card>
              );
            })}
          </div>
        </GlassCard>
      ) : null}

      {activeTab === 'Bills' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Typography variant="subtitle" weight="bold" color="textPrimary">
              Recurring Bills ({bills.length})
            </Typography>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setBillModalOpen(true)}
              leftIcon={<AppIcon name="plus" size={16} />}
            >
              Add Bill
            </Button>
          </div>

          {bills.length > 0 && (
            <Input
              placeholder="Search recurring bills..."
              value={billSearch}
              onChangeText={setBillSearch}
              leftIcon={<AppIcon name="search" size={16} />}
            />
          )}

          {bills.length === 0 ? (
            <EmptyState
              icon="file-text"
              title="No recurring bills"
              description="Track rent, subscriptions, or recurring EMIs with due-date reminders."
              actionLabel="Add First Bill"
              onAction={() => setBillModalOpen(true)}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {bills
                .filter((bill) =>
                  !billSearch.trim()
                    ? true
                    : (bill.title || '')
                        .toLowerCase()
                        .includes(billSearch.trim().toLowerCase()),
                )
                .map((bill) => (
                <Card key={bill._id} variant="outlined" padding="md" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <Typography variant="subtitle" weight="bold" color="textPrimary">
                        {bill.title}
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        {bill.frequency} · Due{' '}
                        {bill.dueDate ? formatDate(bill.dueDate) : '--'}
                      </Typography>
                    </div>
                    <Badge
                      variant={bill.paidThisMonth || bill.isPaid ? 'success' : 'warning'}
                      label={bill.paidThisMonth || bill.isPaid ? 'Paid' : 'Upcoming'}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Typography variant="h3" weight="bold" color="textPrimary">
                      {formatCurrency(bill.amount, bill.currency || regionCurrency)}
                    </Typography>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingBillId(bill._id)}
                      >
                        Edit
                      </Button>
                      {!(bill.paidThisMonth || bill.isPaid) ? (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void skipBillMutation.mutateAsync(bill._id)}
                          >
                            Skip
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() =>
                              void payBillMutation.mutateAsync({
                                id: bill._id,
                                data: { paidAmount: bill.amount },
                              })
                            }
                          >
                            Mark Paid
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {activeTab === 'Goals' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <Typography variant="subtitle" weight="bold" color="textPrimary">
              Savings Goals ({goals.length})
            </Typography>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setGoalModalOpen(true)}
              leftIcon={<AppIcon name="plus" size={16} />}
            >
              New Goal
            </Button>
          </div>

          {goals.length === 0 ? (
            <EmptyState
              icon="sparkles"
              title="No savings goals yet"
              description="Set savings milestones for your upcoming international or group trip."
              actionLabel="Create Savings Goal"
              onAction={() => setGoalModalOpen(true)}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {goals.map((goal) => {
                const pct =
                  goal.targetAmount > 0 ? goal.savedAmount / goal.targetAmount : 0;
                return (
                  <Card key={goal._id} variant="outlined" padding="md" className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <Typography variant="subtitle" weight="bold" color="textPrimary">
                        {goal.title}
                      </Typography>
                      <Badge
                        variant={goal.isCompleted ? 'success' : 'info'}
                        label={`${Math.round(pct * 100)}%`}
                      />
                    </div>
                    <ProgressBar progress={pct} variant="accent" />
                    <div className="flex items-center justify-between gap-2">
                      <Typography variant="caption" color="textSecondary">
                        {formatCurrency(goal.savedAmount, goal.currency || regionCurrency)} of{' '}
                        {formatCurrency(goal.targetAmount, goal.currency || regionCurrency)}
                      </Typography>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingGoalId(goal._id)}
                        >
                          Edit
                        </Button>
                        {!goal.isCompleted ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setContributeAmount('1000');
                              setContributeTarget({
                                id: goal._id,
                                title: goal.title,
                                currency: goal.currency || regionCurrency,
                              });
                            }}
                          >
                            Contribute
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {activeTab === 'Debts' ? (
        <FinanceDebtsPanel
          currency={regionCurrency}
          lendingRecords={lendingRecords}
          onOpenAddIou={() => setLendingModalOpen(true)}
        />
      ) : null}

      {/* Budget Modal */}
      <Modal
        isOpen={budgetModalOpen}
        onClose={() => setBudgetModalOpen(false)}
        title={`Set Budget (${monthLabel(month)})`}
        size="sm"
      >
        <form onSubmit={(e) => void handleSaveBudget(e)} className="space-y-4">
          <Input
            label="Monthly Budget Limit (INR)"
            type="number"
            min="1"
            value={budgetInput}
            onChangeText={setBudgetInput}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setBudgetModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={setBudgetMutation.isPending || updateBudgetMutation.isPending}
            >
              Save Budget
            </Button>
          </div>
        </form>
      </Modal>

      {/* Bill Modal */}
      <Modal
        isOpen={billModalOpen}
        onClose={() => setBillModalOpen(false)}
        title="Add Recurring Bill"
        size="sm"
      >
        <form onSubmit={(e) => void handleCreateBill(e)} className="space-y-4">
          <Input label="Bill Name" value={billTitle} onChangeText={setBillTitle} required />
          <Input label="Amount (INR)" type="number" value={billAmount} onChangeText={setBillAmount} required />
          <Input label="Due Date" type="date" value={billDueDate} onChangeText={setBillDueDate} required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setBillModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={createBillMutation.isPending}>
              Create Bill
            </Button>
          </div>
        </form>
      </Modal>

      {/* Goal Modal */}
      <Modal
        isOpen={goalModalOpen}
        onClose={() => setGoalModalOpen(false)}
        title="Create Savings Goal"
        size="sm"
      >
        <form onSubmit={(e) => void handleCreateGoal(e)} className="space-y-4">
          <Input label="Goal Title" value={goalTitle} onChangeText={setGoalTitle} required />
          <Input
            label={`Target Amount (${regionCurrency})`}
            type="number"
            value={goalTarget}
            onChangeText={setGoalTarget}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setGoalModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={createGoalMutation.isPending}>
              Create Goal
            </Button>
          </div>
        </form>
      </Modal>

      {/* Custom Goal Contribution Modal */}
      <Modal
        isOpen={Boolean(contributeTarget)}
        onClose={() => setContributeTarget(null)}
        title={`Contribute · ${contributeTarget?.title || 'Savings Goal'}`}
        size="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!contributeTarget) return;
            const numeric = Number(contributeAmount);
            if (!Number.isFinite(numeric) || numeric <= 0) {
              showToast.warning('Invalid Amount', 'Enter a positive contribution amount.');
              return;
            }
            void contributeGoalMutation
              .mutateAsync({
                id: contributeTarget.id,
                data: { amount: numeric },
              })
              .then(() => {
                setContributeTarget(null);
                showToast.success('Added', 'Goal contribution saved.');
              })
              .catch((err) => {
                showToast.fromError(err, 'Contribution Failed');
              });
          }}
          className="space-y-4"
        >
          <Input
            label={`Amount (${contributeTarget?.currency || regionCurrency})`}
            type="number"
            min="1"
            value={contributeAmount}
            onChangeText={setContributeAmount}
            required
          />
          <div className="flex flex-wrap gap-2">
            {[500, 1000, 5000].map((preset) => (
              <Button
                key={preset}
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setContributeAmount(String(preset))}
              >
                +{formatCurrency(preset, contributeTarget?.currency || regionCurrency)}
              </Button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setContributeTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={contributeGoalMutation.isPending}
            >
              Add Contribution
            </Button>
          </div>
        </form>
      </Modal>

      {/* Lending IOU Modal */}
      <Modal
        isOpen={lendingModalOpen}
        onClose={() => setLendingModalOpen(false)}
        title="Record Personal IOU"
        size="sm"
      >
        <form onSubmit={(e) => void handleCreateLending(e)} className="space-y-4">
          <SegmentedTabs<'lent' | 'borrowed'>
            tabs={[
              { key: 'lent', label: 'I Lent' },
              { key: 'borrowed', label: 'I Borrowed' },
            ]}
            activeKey={lendingType}
            onChange={setLendingType}
            size="sm"
          />
          <Input label="Friend Name" value={lendingPerson} onChangeText={setLendingPerson} required />
          <Input label="Amount (INR)" type="number" value={lendingAmount} onChangeText={setLendingAmount} required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setLendingModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={createLendingMutation.isPending}>
              Save IOU
            </Button>
          </div>
        </form>
      </Modal>
      <BillEditModal billId={editingBillId} onClose={() => setEditingBillId(null)} />
      <GoalEditModal goalId={editingGoalId} onClose={() => setEditingGoalId(null)} />
    </div>
  );
}
