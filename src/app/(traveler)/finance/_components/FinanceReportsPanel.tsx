'use client';

import React, { useMemo, useState } from 'react';
import { SimpleBarChart } from '@/components/charts/Charts';
import {
  useExportTransactions,
  useMonthlyReport,
  useYearlyReport,
} from '@/hooks/useFinance';
import { formatCurrency } from '@/lib/formatters';
import { reportPeriod, selectReport } from '@/lib/financeReports';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  EmptyState,
  ProgressBar,
  RetryErrorState,
  Skeleton,
} from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function FinanceReportsPanel({
  month,
  currency: defaultCurrency,
}: {
  month: string;
  currency: string;
}) {
  const [scope, setScope] = useState<'monthly' | 'yearly'>('monthly');
  const [year, setYear] = useState(() => month.slice(0, 4));

  const [preferred, setPreferred] = useState(defaultCurrency);
  const monthly = useMonthlyReport(month);
  const yearly = useYearlyReport(year);
  const monthlyQuery = { ...monthly, data: selectReport(monthly.data, preferred) };
  const yearlyQuery = { ...yearly, data: selectReport(yearly.data, preferred) };
  const groups = (scope === 'monthly' ? monthly : yearly).data?.byCurrency ?? [];
  const currency = (scope === 'monthly' ? monthlyQuery : yearlyQuery).data?.currency || defaultCurrency;
  const exportMutation = useExportTransactions();

  const yearlyBars = useMemo(() => {
    const reports = yearlyQuery.data?.monthlyReports ?? [];
    return reports.map((r, idx) => ({
      label: SHORT_MONTHS[Number(r.month.slice(5)) - 1] || SHORT_MONTHS[idx],
      value: r.summary?.totalExpense ?? 0,
      color: 'var(--token-semantic-colors-interaction-primary-default)',
    }));
  }, [yearlyQuery.data]);

  const handleExport = async (format: 'csv' | 'excel') => {
    try {
      const { period, startDate, endDate } = reportPeriod(scope, month, year);
      const blob = await exportMutation.mutateAsync({
        startDate,
        endDate,
        format,
        type: 'all',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `finance-report-${period}.${format === 'csv' ? 'csv' : 'json'}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast.success('Export Ready', `Downloaded ${format.toUpperCase()} report for ${period}.`);
    } catch (err) {
      showToast.fromError(err, 'Export Failed');
    }
  };

  return (
    <GlassCard padding="lg" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography variant="subtitle" weight="bold" color="textPrimary">
            Financial Reports &amp; Exports
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Detailed monthly statements, annual cashflow trends, and downloadable ledgers.
          </Typography>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedTabs<'monthly' | 'yearly'>
            tabs={[
              { key: 'monthly', label: `Month (${month})` },
              { key: 'yearly', label: `Year (${year})` },
            ]}
            activeKey={scope}
            onChange={setScope}
            size="sm"
            compact
          />
          <Button
            variant="outline"
            size="sm"
            loading={exportMutation.isPending}
            onClick={() => void handleExport('csv')}
            leftIcon={<AppIcon name="download" size={15} />}
          >
            Export CSV (all currencies)
          </Button>
        </div>
      </div>

      {groups.length > 0 && (
        <label className="flex items-center gap-2">
          Report currency
          <select value={currency} onChange={(event) => setPreferred(event.target.value)}>
            {groups.map((group) => <option key={group.currency} value={group.currency}>{group.currency}</option>)}
          </select>
        </label>
      )}
      {scope === 'monthly' ? (
        monthlyQuery.isLoading ? (
          <Skeleton height={160} />
        ) : monthlyQuery.isError ? (
          <RetryErrorState
            title="Monthly report unavailable"
            message="Could not generate the monthly financial statement."
            onRetry={() => void monthlyQuery.refetch()}
          />
        ) : !monthlyQuery.data ? (
          <EmptyState
            icon="file-text"
            title="No monthly statement"
            description="Record transactions during this month to generate your statement."
          />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 tabular-nums">
              <Card variant="outlined" padding="sm">
                <Typography variant="caption" color="textSecondary">
                  NET SAVINGS
                </Typography>
                <Typography
                  variant="h3"
                  weight="bold"
                  color={monthlyQuery.data.summary.netSavings >= 0 ? 'success' : 'danger'}
                >
                  {formatCurrency(monthlyQuery.data.summary.netSavings, currency)}
                </Typography>
              </Card>
              <Card variant="outlined" padding="sm">
                <Typography variant="caption" color="textSecondary">
                  TRANSACTIONS
                </Typography>
                <Typography variant="h3" weight="bold" color="textPrimary">
                  {monthlyQuery.data.transactionCount}
                </Typography>
              </Card>
              <Card variant="outlined" padding="sm">
                <Typography variant="caption" color="textSecondary">
                  DAILY AVG
                </Typography>
                <Typography variant="h3" weight="bold" color="textPrimary">
                  {formatCurrency(monthlyQuery.data.averageDaily, currency)}
                </Typography>
              </Card>
              <Card variant="outlined" padding="sm">
                <Typography variant="caption" color="textSecondary">
                  ACTIVE GOALS SAVED
                </Typography>
                <Typography variant="h3" weight="bold" color="primary">
                  {formatCurrency(monthlyQuery.data.goals.totalSaved, currency)}
                </Typography>
              </Card>
            </div>

            {monthlyQuery.data.categoryBreakdown.length > 0 && (
              <div className="space-y-2">
                <Typography variant="caption" weight="semibold" color="textSecondary">
                  Statement Category Breakdown
                </Typography>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {monthlyQuery.data.categoryBreakdown.slice(0, 6).map((item) => (
                    <div
                      key={item.category}
                      className="rounded-xl border p-3 space-y-1.5"
                      style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <Typography variant="caption" weight="semibold" color="textPrimary">
                          {item.category}
                        </Typography>
                        <Typography variant="caption" weight="bold" color="textSecondary" className="tabular-nums">
                          {formatCurrency(item.amount, currency)} ({item.percent}%)
                        </Typography>
                      </div>
                      <ProgressBar progress={Math.min(item.percent / 100, 1)} variant="accent" />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setYear((prev) => String(Number(prev) - 1))}
            >
              Prev Year
            </Button>
            <Badge variant="neutral" label={year} />
            <Button
              variant="outline"
              size="sm"
              onClick={() => setYear((prev) => String(Number(prev) + 1))}
            >
              Next Year
            </Button>
          </div>

          {yearlyQuery.isLoading ? (
            <Skeleton height={200} />
          ) : yearlyQuery.isError ? (
            <RetryErrorState
              title="Yearly report unavailable"
              message="Could not load annual financial summary."
              onRetry={() => void yearlyQuery.refetch()}
            />
          ) : !yearlyQuery.data ? (
            <EmptyState
              icon="bar-chart-2"
              title="No yearly report"
              description={`No data available for ${year}.`}
            />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 tabular-nums">
                <Card variant="outlined" padding="sm">
                  <Typography variant="caption" color="textSecondary">
                    ANNUAL INCOME
                  </Typography>
                  <Typography variant="h3" weight="bold" color="success">
                    {formatCurrency(yearlyQuery.data.summary.totalIncome, currency)}
                  </Typography>
                </Card>
                <Card variant="outlined" padding="sm">
                  <Typography variant="caption" color="textSecondary">
                    ANNUAL EXPENSE
                  </Typography>
                  <Typography variant="h3" weight="bold" color="danger">
                    {formatCurrency(yearlyQuery.data.summary.totalExpense, currency)}
                  </Typography>
                </Card>
                <Card variant="outlined" padding="sm">
                  <Typography variant="caption" color="textSecondary">
                    NET SAVINGS
                  </Typography>
                  <Typography
                    variant="h3"
                    weight="bold"
                    color={yearlyQuery.data.summary.netSavings >= 0 ? 'success' : 'danger'}
                  >
                    {formatCurrency(yearlyQuery.data.summary.netSavings, currency)}
                  </Typography>
                </Card>
                <Card variant="outlined" padding="sm">
                  <Typography variant="caption" color="textSecondary">
                    AVG / MONTH
                  </Typography>
                  <Typography variant="h3" weight="bold" color="textPrimary">
                    {formatCurrency(yearlyQuery.data.summary.averageMonthlyExpense, currency)}
                  </Typography>
                </Card>
              </div>

              <SimpleBarChart data={yearlyBars} height={190} />

              {(yearlyQuery.data.summary.bestMonth || yearlyQuery.data.summary.worstMonth) && (
                <div className="flex flex-wrap gap-2">
                  {yearlyQuery.data.summary.bestMonth && (
                    <Badge
                      variant="success"
                      label={`Best: ${yearlyQuery.data.summary.bestMonth.month} (${formatCurrency(yearlyQuery.data.summary.bestMonth.summary.netSavings, currency)})`}
                    />
                  )}
                  {yearlyQuery.data.summary.worstMonth && (
                    <Badge
                      variant="warning"
                      label={`Tightest: ${yearlyQuery.data.summary.worstMonth.month} (${formatCurrency(yearlyQuery.data.summary.worstMonth.summary.netSavings, currency)})`}
                    />
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </GlassCard>
  );
}
