'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useBudget,
  useBudgetCategories,
  useDeleteBudget,
  useFinanceBudgetSummary,
  useSetBudget,
  useUpdateBudgetEntry,
} from '@/hooks/useFinance';
import { formatCurrency } from '@/lib/formatters';
import { getBudgetCategoryActivity, type BudgetCategoryActivity } from '@/lib/budgetCategoryActivity';
import { useRegionStore } from '@/stores/region.store';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Typography } from '@/design-system/components/Typography';

const CATEGORIES = [
  { id: 'food', name: 'Food & Dining' },
  { id: 'stay', name: 'Accommodation' },
  { id: 'transport', name: 'Transportation' },
  { id: 'shopping', name: 'Shopping' },
  { id: 'entertainment', name: 'Entertainment' },
  { id: 'bills', name: 'Bills & Utilities' },
  { id: 'healthcare', name: 'Healthcare' },
  { id: 'education', name: 'Education' },
  { id: 'travel', name: 'Travel' },
  { id: 'other', name: 'Other' },
] as const;

interface DashboardCategoryBreakdown {
  category: string;
  spent?: number;
  budget?: number;
}

interface BudgetFormInnerProps {
  budgetId?: string;
  currency: string;
  currentMonth: string;
  formattedMonth: string;
  initialTotalBudget: string;
  initialCategoryBudgets: Record<string, string>;
  currentSpent: number;
  categoryMap: Record<string, { spent: number; budget: number }>;
  categoriesList: Array<{ id: string; name: string; activity?: BudgetCategoryActivity | null }>;
  onSaved: () => void;
}

function FinanceBudgetInner({
  budgetId,
  currency,
  currentMonth,
  formattedMonth,
  initialTotalBudget,
  initialCategoryBudgets,
  currentSpent,
  categoryMap,
  categoriesList,
  onSaved,
}: BudgetFormInnerProps) {
  const router = useRouter();
  const setBudgetMutation = useSetBudget();
  const updateBudgetMutation = useUpdateBudgetEntry();
  const deleteBudgetMutation = useDeleteBudget();

  const [totalBudget, setTotalBudget] = useState<string>(initialTotalBudget);
  const [categoryBudgets, setCategoryBudgets] = useState<Record<string, string>>(
    initialCategoryBudgets,
  );

  const parsedTotal = Number.parseFloat(totalBudget) || 0;
  const remaining = parsedTotal - currentSpent;
  const usedPercent = parsedTotal > 0 ? (currentSpent / parsedTotal) * 100 : 0;

  let healthLabel = 'Healthy';
  let healthVariant: 'success' | 'warning' | 'danger' = 'success';
  if (usedPercent > 100) {
    healthLabel = 'Over Budget';
    healthVariant = 'danger';
  } else if (usedPercent > 85) {
    healthLabel = 'Near Limit';
    healthVariant = 'warning';
  }

  const topCategories = useMemo(
    () =>
      categoriesList
        .map((cat) => ({
          ...cat,
          spent: categoryMap[cat.id]?.spent || 0,
        }))
        .sort((a, b) => b.spent - a.spent)
        .slice(0, 2)
        .filter((cat) => cat.spent > 0),
    [categoriesList, categoryMap],
  );

  const isSaving = setBudgetMutation.isPending || updateBudgetMutation.isPending;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!totalBudget || parsedTotal <= 0) {
      showToast.warning('Invalid Budget', 'Please enter a valid total budget amount.');
      return;
    }

    const categoryBudgetArray = Object.entries(categoryBudgets)
      .filter(([, amt]) => Boolean(amt) && Number.parseFloat(amt) > 0)
      .map(([category, amt]) => ({
        category,
        amount: Number.parseFloat(amt),
      }));

    const sumOfCategories = categoryBudgetArray.reduce((sum, item) => sum + item.amount, 0);
    if (sumOfCategories > parsedTotal) {
      showToast.warning(
        'Budget Exceeded',
        `Category budgets total ${formatCurrency(sumOfCategories, currency)}, exceeding your overall budget of ${formatCurrency(parsedTotal, currency)}.`,
      );
      return;
    }

    const onSuccess = () => {
      showToast.success('Saved', 'Monthly budget updated successfully.');
      onSaved();
      router.back();
    };
    const onError = (err: unknown) => {
      showToast.error(
        'Update Failed',
        err instanceof Error ? err.message : 'Failed to update budget.',
      );
    };

    if (budgetId) {
      updateBudgetMutation.mutate(
        {
          id: budgetId,
          data: {
            totalBudget: parsedTotal,
            categoryBudgets: categoryBudgetArray.map((item) => ({
              ...item,
              spent: categoryMap[item.category.toLowerCase()]?.spent || 0,
            })),
          },
        },
        { onSuccess, onError },
      );
      return;
    }

    setBudgetMutation.mutate(
      {
        month: currentMonth,
        totalBudget: parsedTotal,
        categoryBudgets: categoryBudgetArray,
      },
      { onSuccess, onError },
    );
  };

  const handleDeleteBudget = () => {
    if (!budgetId) return;
    showConfirmDialog({
      title: 'Delete Monthly Budget?',
      message: `Remove the ${formattedMonth} budget ceiling and category limits? Transactions are not affected.`,
      confirmLabel: 'Delete Budget',
      destructive: true,
      onConfirm: () => {
        deleteBudgetMutation.mutate(budgetId, {
          onSuccess: () => {
            showToast.success('Budget Deleted', `Cleared budget for ${formattedMonth}.`);
            onSaved();
          },
          onError: (err: unknown) => {
            showToast.error(
              'Delete Failed',
              err instanceof Error ? err.message : 'Failed to delete budget.',
            );
          },
        });
      },
    });
  };

  return (
    <form onSubmit={handleSave} className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => router.back()}
            leftIcon={<AppIcon name="arrow-left" size={18} />}
          >
            Back
          </Button>
          <div>
            <Typography variant="h1" weight="bold" color="textPrimary">
              Monthly Budget ({formattedMonth})
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Set an overall monthly ceiling and per-category allocations.
            </Typography>
          </div>
        </div>

        {parsedTotal > 0 && (
          <Badge variant={healthVariant} size="sm">
            {healthLabel}
          </Badge>
        )}
      </div>

      {/* Hero Budget Card */}
      <GlassCard variant="prominent" padding="lg">
        <div className="space-y-4">
          <Input
            label={`Overall Monthly Budget (${currency})`}
            type="number"
            step="100"
            min="0"
            placeholder="50000"
            value={totalBudget}
            onChangeText={setTotalBudget}
            className="text-2xl font-bold tabular-nums"
          />

          {parsedTotal > 0 && (
            <>
              <div className="grid grid-cols-2 gap-4 tabular-nums">
                <div>
                  <Typography variant="caption" color="textSecondary">
                    SPENT
                  </Typography>
                  <Typography variant="h3" weight="bold" color="textPrimary">
                    {formatCurrency(currentSpent, currency)}
                  </Typography>
                </div>
                <div>
                  <Typography variant="caption" color="textSecondary">
                    {remaining < 0 ? 'OVER BY' : 'REMAINING'}
                  </Typography>
                  <p
                    className="text-lg font-bold"
                    style={{
                      color:
                        remaining < 0
                          ? 'var(--token-semantic-colors-negative)'
                          : 'var(--token-semantic-colors-positive)',
                    }}
                  >
                    {formatCurrency(Math.abs(remaining), currency)}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <Typography variant="caption" color="textSecondary">
                    Overall Progress
                  </Typography>
                  <Typography variant="caption" weight="bold" color="textPrimary" className="tabular-nums">
                    {Math.min(usedPercent, 100).toFixed(0)}% Used
                  </Typography>
                </div>
                <div
                  className="h-2 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--token-semantic-colors-surface-muted)' }}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(usedPercent, 100)}%`,
                      backgroundColor:
                        healthVariant === 'danger'
                          ? 'var(--token-semantic-colors-negative)'
                          : healthVariant === 'warning'
                            ? 'var(--token-semantic-colors-warning)'
                            : 'var(--token-semantic-colors-positive)',
                    }}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </GlassCard>

      {topCategories.length > 0 && (
        <Card variant="outlined" padding="md" className="space-y-3">
          <Typography variant="h3" weight="bold" color="textPrimary">
            Top Spending Categories
          </Typography>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {topCategories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between rounded-xl border p-3"
                style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
              >
                <div>
                  <Typography variant="body" weight="semibold" color="textPrimary">
                    {cat.name}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    {currentSpent > 0 ? `${((cat.spent / currentSpent) * 100).toFixed(0)}% of total` : '0%'}
                  </Typography>
                </div>
                <Typography variant="body" weight="bold" color="textPrimary" className="tabular-nums">
                  {formatCurrency(cat.spent, currency)}
                </Typography>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Per-category allocations */}
      <Card variant="outlined" padding="md" className="space-y-4">
        <Typography variant="h3" weight="bold" color="textPrimary">
          Category Budgets
        </Typography>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {categoriesList.map((cat) => {
            const spent = categoryMap[cat.id]?.spent || 0;
            const limitVal = Number.parseFloat(categoryBudgets[cat.id] || '0') || 0;
            const isOver = limitVal > 0 && spent > limitVal;

            return (
              <div
                key={cat.id}
                className="space-y-2 rounded-xl border p-3"
                style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <Typography variant="body" weight="semibold" color="textPrimary">
                      {cat.name}
                    </Typography>
                    {cat.activity ? (
                      <Typography variant="caption" color="textTertiary">
                        {cat.activity.count} tx · {cat.activity.currency} {formatCurrency(cat.activity.spent, cat.activity.currency)} · This UTC month
                      </Typography>
                    ) : null}
                  </div>
                  {spent > 0 && (
                    <Typography variant="caption" color="textSecondary" className="tabular-nums">
                      Spent {formatCurrency(spent, currency)}
                    </Typography>
                  )}
                </div>

                <Input
                  type="number"
                  min="0"
                  step="100"
                  placeholder="No limit"
                  value={categoryBudgets[cat.id] || ''}
                  onChangeText={(val) =>
                    setCategoryBudgets((prev) => ({ ...prev, [cat.id]: val }))
                  }
                />

                {limitVal > 0 && (
                  <p
                    className="text-xs font-medium tabular-nums"
                    style={{
                      color: isOver
                        ? 'var(--token-semantic-colors-negative)'
                        : 'var(--token-semantic-colors-positive)',
                    }}
                  >
                    {isOver
                      ? `${formatCurrency(spent - limitVal, currency)} over limit`
                      : `${formatCurrency(limitVal - spent, currency)} remaining`}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {budgetId ? (
            <Button
              type="button"
              variant="danger"
              isLoading={deleteBudgetMutation.isPending}
              onClick={handleDeleteBudget}
              leftIcon={<AppIcon name="trash-2" size={16} />}
            >
              Delete Budget
            </Button>
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          <Button type="button" variant="outline" onClick={() => router.back()}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            isLoading={isSaving}
            leftIcon={<AppIcon name="check" size={16} />}
          >
            Save Budget
          </Button>
        </div>
      </div>
    </form>
  );
}

export function FinanceBudgetClient() {
  const regionCurrency = useRegionStore((s) => s.currency);
  const [monthKey] = useState(() => new Date().toISOString().slice(0, 7));
  const formattedMonth = new Date(`${monthKey}-01T00:00:00.000Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone:'UTC' });
  const currentUtcMonth = new Date().toISOString().slice(0, 7);

  const { data: dashboardData, isLoading, isError, refetch } = useFinanceBudgetSummary({
    month: monthKey,
  });
  const { data: currentBudget, refetch: refetchBudget } = useBudget({ month: monthKey });
  const { data: budgetCategories, isError: budgetCategoriesError } = useBudgetCategories(monthKey);

  const dashboard = (dashboardData as {
    data?: {
      monthlyOverview?: { budget?: number; totalExpense?: number; currency?: string };
      categoryBreakdown?: DashboardCategoryBreakdown[];
    };
    monthlyOverview?: { budget?: number; totalExpense?: number; currency?: string };
    categoryBreakdown?: DashboardCategoryBreakdown[];
  } | undefined);

  const payload = dashboard?.data || dashboard;
  const monthlyOverview = payload?.monthlyOverview;
  const categoryBreakdown = useMemo(
    () => payload?.categoryBreakdown || [],
    [payload],
  );

  const categoriesList = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; activity?: BudgetCategoryActivity | null }
    >();
    CATEGORIES.forEach((c) => map.set(c.id, { id: c.id, name: c.name }));
    (budgetCategories || []).forEach((bc) => {
      const raw = String(bc.category || '').trim();
      if (!raw) return;
      const key = raw.toLowerCase();
      const existing = map.get(key);
      map.set(key, {
        id: key,
        name: existing?.name || raw,
        activity: budgetCategoriesError ? null : getBudgetCategoryActivity(bc,monthKey,currentUtcMonth),
      });
    });
    return Array.from(map.values());
  }, [budgetCategories,budgetCategoriesError,monthKey,currentUtcMonth]);

  const categoryMap = useMemo(() => {
    const map: Record<string, { spent: number; budget: number }> = {};
    categoryBreakdown.forEach((cat) => {
      map[cat.category.toLowerCase()] = {
        spent: cat.spent || 0,
        budget: cat.budget || 0,
      };
    });
    (currentBudget?.categoryBudgets || []).forEach((cb) => {
      const key = cb.category.toLowerCase();
      map[key] = {
        spent: cb.spent ?? map[key]?.spent ?? 0,
        budget: cb.amount ?? map[key]?.budget ?? 0,
      };
    });
    return map;
  }, [categoryBreakdown, currentBudget]);

  const initialCategoryBudgets = useMemo(() => {
    const map: Record<string, string> = {};
    Object.entries(categoryMap).forEach(([cat, stats]) => {
      if ((stats.budget || 0) > 0) {
        map[cat] = String(stats.budget);
      }
    });
    return map;
  }, [categoryMap]);

  const hasCached = Boolean(dashboardData);

  if (isLoading && !hasCached) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Skeleton height={48} />
        <Skeleton height={180} />
        <Skeleton height={300} />
      </div>
    );
  }

  if (isError && !dashboardData) {
    return (
      <RetryErrorState
        title="Unable to Load Budget"
        message="Could not fetch your monthly budget summary."
        onRetry={() => void refetch()}
      />
    );
  }

  const resolvedBudgetCap =
    currentBudget?.totalBudget && currentBudget.totalBudget > 0
      ? currentBudget.totalBudget
      : monthlyOverview?.budget || 0;
  const initialTotalBudget =
    resolvedBudgetCap > 0 ? String(resolvedBudgetCap) : '';

  const budgetCurrency =
    currentBudget?.currency ||
    monthlyOverview?.currency ||
    regionCurrency ||
    'INR';

  return (
    <FinanceBudgetInner
      key={`${monthKey}_${currentBudget?._id || 'new'}_${initialTotalBudget}_${Object.keys(initialCategoryBudgets).length}`}
      budgetId={currentBudget?._id}
      currency={budgetCurrency}
      currentMonth={monthKey}
      formattedMonth={formattedMonth}
      initialTotalBudget={initialTotalBudget}
      initialCategoryBudgets={initialCategoryBudgets}
      currentSpent={currentBudget?.totalSpent ?? monthlyOverview?.totalExpense ?? 0}
      categoryMap={categoryMap}
      categoriesList={categoriesList}
      onSaved={() => {
        void refetch();
        void refetchBudget();
      }}
    />
  );
}
