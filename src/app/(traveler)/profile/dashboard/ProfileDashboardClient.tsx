'use client';

import React, { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useDashboard } from '@/hooks/useDashboard';
import { useSpendingTrends } from '@/hooks/useInsights';
import { useMyTrips } from '@/hooks/useTrips';
import { formatCurrency } from '@/lib/formatters';
import { useRegionStore } from '@/stores/region.store';
import { SimpleBarChart } from '@/components/charts/Charts';
import { CurrencyBalances } from '@/components/finance/CurrencyBalances';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Typography } from '@/design-system/components/Typography';

export function ProfileDashboardClient() {
  const router = useRouter();
  const regionCurrency = useRegionStore((s) => s.currency);
  const { data: dashboard, isLoading, isError, refetch } = useDashboard();
  const { data: tripsPages } = useMyTrips();
  const { data: trendsRaw } = useSpendingTrends();

  const activeTrips = useMemo(
    () =>
      (tripsPages?.pages.flatMap((p) => p?.trips || []) ?? []).filter(
        (t) => t.status === 'active' || t.status === 'planning',
      ),
    [tripsPages],
  );

  const monthlyTrendData = useMemo(() => {
    type TrendItem = {
      label?: string;
      month?: string;
      totalSpent?: number;
      amount?: number;
      totalAmount?: number;
      total?: number;
    };
    const raw = (trendsRaw as { data?: { trends?: TrendItem[]; monthly?: TrendItem[] } } | undefined)?.data;
    const pts = raw?.trends || raw?.monthly || [];
    return pts.slice(-6).map((p) => ({
      label: String(p.label || p.month || '').slice(0, 8),
      value: Number(p.totalSpent ?? p.amount ?? p.totalAmount ?? p.total ?? 0),
    }));
  }, [trendsRaw]);

  const barData = useMemo(
    () =>
      (dashboard?.categories || []).slice(0, 6).map((c) => ({
        label: c.category,
        value: c.totalAmount ?? 0,
      })),
    [dashboard],
  );

  const hasCached = Boolean(dashboard);

  if (isLoading && !hasCached) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <Skeleton height={48} />
        <Skeleton height={160} />
        <Skeleton height={240} />
      </div>
    );
  }

  if (isError && !dashboard) {
    return (
      <RetryErrorState
        title="Unable to Load Personal Dashboard"
        message="Could not fetch your consolidated balances and activity."
        onRetry={() => void refetch()}
      />
    );
  }

  const net = dashboard?.balances?.netBalance ?? 0;
  const receivable = dashboard?.balances?.totalLent ?? 0;
  const payable = dashboard?.balances?.totalOwed ?? 0;
  const currency = dashboard?.balances?.baseCurrency || regionCurrency || 'INR';
  const mixed = dashboard?.balances?.status === 'mixed' || (dashboard?.balances?.byCurrency?.length ?? 0) > 1;
  const pendingActions = dashboard?.pendingActions || [];
  const completedTrips = dashboard?.recentlyCompleted || [];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.back()}
            leftIcon={<AppIcon name="arrow-left" size={18} />}
          >
            Back
          </Button>
          <div>
            <Typography variant="h1" weight="bold" color="textPrimary">
              Executive Snapshot
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Consolidated balances, pending action items, and category velocity.
            </Typography>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
          leftIcon={<AppIcon name="refresh-cw" size={14} />}
        >
          Refresh
        </Button>
      </div>

      {/* Balances KPI */}
      {mixed ? <CurrencyBalances groups={dashboard?.balances?.byCurrency ?? []} /> : <GlassCard variant="prominent" padding="lg">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 tabular-nums">
          <div>
            <Typography variant="caption" color="textSecondary">
              NET BALANCE
            </Typography>
            <p
              className="mt-1 text-2xl font-extrabold"
              style={{
                color:
                  net >= 0
                    ? 'var(--token-semantic-colors-positive)'
                    : 'var(--token-semantic-colors-negative)',
              }}
            >
              {net >= 0 ? '+' : '−'}
              {formatCurrency(Math.abs(net), currency)}
            </p>
          </div>
          <div>
            <Typography variant="caption" color="textSecondary">
              YOU&apos;RE OWED
            </Typography>
            <p
              className="mt-1 text-2xl font-bold"
              style={{ color: 'var(--token-semantic-colors-positive)' }}
            >
              {formatCurrency(receivable, currency)}
            </p>
          </div>
          <div>
            <Typography variant="caption" color="textSecondary">
              YOU OWE
            </Typography>
            <p
              className="mt-1 text-2xl font-bold"
              style={{ color: 'var(--token-semantic-colors-negative)' }}
            >
              {formatCurrency(payable, currency)}
            </p>
          </div>
        </div>
      </GlassCard>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Category Velocity */}
        <Card variant="outlined" padding="md" className="space-y-4">
          <Typography variant="h3" weight="bold" color="textPrimary">
            Top Categories
          </Typography>
          {mixed || barData.length === 0 ? (
            <EmptyState
              icon="bar-chart-2"
              title="No Category Spend Yet"
              description="Expense breakdown appears here once you record spending."
            />
          ) : (
            <SimpleBarChart data={barData} height={210} showValues />
          )}
        </Card>

        {/* Action Items */}
        <Card variant="outlined" padding="md" className="space-y-4">
          <Typography variant="h3" weight="bold" color="textPrimary">
            Action Queue
          </Typography>
          {pendingActions.length === 0 ? (
            <EmptyState
              icon="check-circle"
              title="All Caught Up"
              description="No pending friend requests, invites, or overdue balances."
            />
          ) : (
            <div className="space-y-2.5">
              {pendingActions.map((act, idx) => (
                <div
                  key={act.actionType + idx}
                  className="flex items-center justify-between rounded-xl border p-3"
                  style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                >
                  <div>
                    <Typography variant="body" weight="semibold" color="textPrimary">
                      {act.title}
                    </Typography>
                    {act.message && (
                      <Typography variant="caption" color="textSecondary">
                        {act.message}
                      </Typography>
                    )}
                  </div>
                  <Badge variant="warning" size="sm">
                    {act.count ?? 0}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Active Trips & Monthly Trend */}
      {(activeTrips.length > 0 || monthlyTrendData.length > 0) && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {!mixed && monthlyTrendData.length > 0 && (
            <Card variant="outlined" padding="md" className="space-y-4">
              <Typography variant="h3" weight="bold" color="textPrimary">
                Monthly Spend Trend
              </Typography>
              <SimpleBarChart data={monthlyTrendData} height={190} showValues />
            </Card>
          )}

          {activeTrips.length > 0 && (
            <Card variant="outlined" padding="md" className="space-y-3">
              <Typography variant="h3" weight="bold" color="textPrimary">
                Active Trips ({activeTrips.length})
              </Typography>
              <div className="space-y-2">
                {activeTrips.slice(0, 4).map((t) => (
                  <button
                    key={t._id}
                    type="button"
                    onClick={() => router.push(`/trips/${t._id}`)}
                    className="flex w-full items-center justify-between rounded-xl border p-3 text-left"
                    style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                  >
                    <div>
                      <Typography variant="bodySm" weight="bold" color="textPrimary">
                        {t.title}
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        {t.destination} · {t.status}
                      </Typography>
                    </div>
                    <Badge variant="info" size="sm">
                      Open
                    </Badge>
                  </button>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Recently Completed Trips */}
      {completedTrips.length > 0 && (
        <Card variant="outlined" padding="md" className="space-y-3">
          <Typography variant="h3" weight="bold" color="textPrimary">
            Recently Completed Trips
          </Typography>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {completedTrips.map((t) => (
              <Card key={t._id} variant="outlined" padding="sm">
                <button
                  type="button"
                  onClick={() => router.push(`/trips/${t._id}`)}
                  className="flex w-full items-center justify-between p-1 text-left"
                >
                  <div>
                    <Typography variant="body" weight="bold" color="textPrimary">
                      {t.title}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      Total: {formatCurrency(t.totalSpent ?? 0, t.baseCurrency || currency)}
                    </Typography>
                  </div>
                  <Badge variant="success" size="sm">
                    Settled
                  </Badge>
                </button>
              </Card>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
