'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { useTripSummary, useTripSpendReconciliation } from '@/hooks/useTrips';
import { useAuth } from '@/features/auth/AuthContext';
import { SpendReconciliationPanel } from '../SpendReconciliationPanel';
import { formatCurrency, formatDateRange } from '@/lib/formatters';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  RetryErrorState,
  Skeleton,
} from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Typography } from '@/design-system/components/Typography';

interface SummaryPayload {
  title?: string;
  baseCurrency?: string;
  startDate?: string;
  endDate?: string;
  totalSpentBase?: number;
  stopCount?: number;
  memberCount?: number;
  stops?: Array<{
    _id?: string;
    name?: string;
    emoji?: string;
    totalSpentBase?: number;
    totalBase?: number;
    expenseCount?: number;
    budgetHealth?: string;
    currency?: string;
  }>;
  members?: Array<{
    userId?: string;
    displayName?: string;
    name?: string;
    totalPaid?: number;
    totalPaidBase?: number;
    totalShare?: number;
    netBalance?: number;
  }>;
}

export function TripSummaryClient({ tripId }: { tripId: string }) {
  const router = useRouter();
  const { isAuthenticated, isInitialized } = useAuth();
  const reconciliation = useTripSpendReconciliation(tripId);
  const { data: rawSummary, isLoading, isError, error, refetch } = useTripSummary(tripId);
  const summary = (rawSummary ?? null) as SummaryPayload | null;

  if (!isInitialized || (isLoading && !summary)) {
    return (
      <div className="space-y-4">
        <Skeleton height={48} />
        <Skeleton height={160} />
        <Skeleton height={220} />
      </div>
    );
  }

  if (!isAuthenticated || isError || !summary) {
    return (
      <RetryErrorState
        title="Failed to Load Summary"
        message={
          error instanceof Error
            ? error.message
            : 'Please check your network connection and try again.'
        }
        onRetry={() => void refetch()}
      />
    );
  }

  const baseCurrency = summary.baseCurrency || 'INR';
  const stops = summary.stops ?? [];
  const members = summary.members ?? [];

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push(`/trips/${tripId}`)}
            leftIcon={<AppIcon name="arrow-left" size={18} />}
          >
            Back to Trip
          </Button>
          <div>
            <Typography variant="h1" weight="bold" color="textPrimary">
              {summary.title || 'Trip Summary'}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              {formatDateRange(summary.startDate, summary.endDate)}
            </Typography>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => typeof window !== 'undefined' && window.print()}
          leftIcon={<AppIcon name="download" size={16} />}
        >
          Print / Save PDF
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card variant="outlined" padding="md">
          <Typography variant="caption" color="textTertiary">
            REPORTED TRIP SPENT
          </Typography>
          <Typography variant="h2" weight="bold" color="primary">
            {typeof summary.totalSpentBase === 'number' && Number.isFinite(summary.totalSpentBase) && summary.baseCurrency ? formatCurrency(summary.totalSpentBase, baseCurrency) : 'Unavailable'}
          </Typography>
        </Card>
        <Card variant="outlined" padding="md">
          <Typography variant="caption" color="textTertiary">
            STOPS VISITED
          </Typography>
          <Typography variant="h2" weight="bold" color="textPrimary">
            {summary.stopCount ?? stops.length}
          </Typography>
        </Card>
        <Card variant="outlined" padding="md">
          <Typography variant="caption" color="textTertiary">
            CREW MEMBERS
          </Typography>
          <Typography variant="h2" weight="bold" color="textPrimary">
            {summary.memberCount ?? members.length}
          </Typography>
        </Card>
      </div>

      <SpendReconciliationPanel state={reconciliation.state} stops={stops} onRetry={() => void reconciliation.refetch()} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard padding="lg" className="space-y-3">
          <Typography variant="subtitle" weight="bold" color="textPrimary">
            Member Ledger Summary
          </Typography>
          <div className="space-y-2.5">
            {members.map((m, idx) => {
              const net = m.netBalance ?? 0;
              return (
                <Card
                  key={m.userId || idx}
                  variant="outlined"
                  padding="sm"
                  className="flex items-center justify-between gap-2"
                >
                  <div>
                    <Typography variant="bodySm" weight="bold" color="textPrimary">
                      {m.displayName || m.name || 'Member'}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      Paid {formatCurrency(m.totalPaidBase ?? m.totalPaid ?? 0, baseCurrency)} · Share{' '}
                      {formatCurrency(m.totalShare ?? 0, baseCurrency)}
                    </Typography>
                  </div>
                  <Badge
                    variant={net >= 0 ? 'success' : 'danger'}
                    label={`${net >= 0 ? '+' : ''}${formatCurrency(net, baseCurrency)}`}
                  />
                </Card>
              );
            })}
          </div>
        </GlassCard>

        <GlassCard padding="lg" className="space-y-3">
          <Typography variant="subtitle" weight="bold" color="textPrimary">
            Reported Stop Spend (Base Currency)
          </Typography>
          <div className="space-y-2.5">
            {stops.map((s, idx) => (
              <Card
                key={s._id || idx}
                variant="outlined"
                padding="sm"
                className="flex items-center justify-between gap-2"
              >
                <div>
                  <Typography variant="bodySm" weight="semibold" color="textPrimary">
                    {s.emoji || '📍'} {s.name || 'Stop'}
                  </Typography>
                  {(s.expenseCount !== undefined || s.budgetHealth) && (
                    <Typography variant="caption" color="textSecondary">
                      {s.expenseCount !== undefined ? `${s.expenseCount} expenses` : ''}
                      {s.budgetHealth ? ` · ${s.budgetHealth}` : ''}
                    </Typography>
                  )}
                </div>
                <Typography variant="bodySm" weight="bold" color="textPrimary">
                  {typeof (s.totalSpentBase ?? s.totalBase) === 'number' && Number.isFinite(s.totalSpentBase ?? s.totalBase) && summary.baseCurrency
                    ? formatCurrency((s.totalSpentBase ?? s.totalBase)!, baseCurrency) : 'Unavailable'}
                </Typography>
              </Card>
            ))}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
