'use client';

import React, { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { tripsApi } from '@/api/trips';
import { queryKeys } from '@/hooks/queryKeys';
import { useTrip } from '@/hooks/useTrips';
import { formatCurrency } from '@/lib/formatters';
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
import { Typography } from '@/design-system/components/Typography';

interface NativeTripInsightsRaw {
  totalSpent?: number;
  dailyAverage?: number;
  topCategory?: string;
  predictions?: {
    estimatedFinalCost?: number;
    budgetStatus?: string;
    daysRemaining?: number;
  };
  spendingPatterns?: {
    averageDailySpend?: number;
    peakSpendingDay?: string;
    mostExpensiveDay?: { amount?: number; date?: string };
  };
  categoryInsights?: {
    topCategory?: string;
    categoryRanking?: Array<{
      category: string;
      amount: number;
      percent?: number;
      percentage?: number;
      count?: number;
    }>;
  };
  memberInsights?: {
    payerFrequency?: Array<{
      userId?: string;
      displayName?: string;
      count?: number;
      totalAmount?: number;
    }>;
    memberRanking?: Array<{
      userId?: string;
      displayName?: string;
      totalPaid?: number;
      totalSpend?: number;
    }>;
  };
  categories?: Array<{ category: string; amount: number; percentage: number }>;
  recommendations?: Array<{
    priority?: 'high' | 'medium' | 'low';
    title?: string;
    message?: string;
    detail?: string;
    description?: string;
    text?: string;
  }>;
  funFacts?: Array<string | { title?: string; text?: string; message?: string }>;
}

export function TripInsightsClient({ tripId }: { tripId: string }) {
  const router = useRouter();
  const { data: trip } = useTrip(tripId);
  const { data: raw, isLoading, isError, error, refetch } = useQuery<NativeTripInsightsRaw>({
    queryKey: queryKeys.insights.trip(tripId),
    queryFn: async () => {
      const res = await tripsApi.getInsights(tripId);
      const body = res.data as
        | { insights?: NativeTripInsightsRaw }
        | NativeTripInsightsRaw
        | undefined;
      if (body && 'insights' in body && body.insights) {
        return body.insights;
      }
      return (body as NativeTripInsightsRaw) || {};
    },
    enabled: Boolean(tripId),
  });

  const baseCurrency = trip?.baseCurrency || 'INR';

  const normalized = useMemo(() => {
    if (!raw) return null;
    const rawCats = raw.categoryInsights?.categoryRanking || raw.categories || [];
    const sumCatAmount = rawCats.reduce((sum, c) => sum + Number(c.amount || 0), 0);
    const totalCatAmount = sumCatAmount || 1;
    const categories = rawCats.map((c) => {
      const pct =
        'percent' in c && typeof c.percent === 'number'
          ? c.percent
          : typeof c.percentage === 'number'
            ? c.percentage
            : sumCatAmount > 0
              ? (Number(c.amount || 0) / totalCatAmount) * 100
              : 0;
      return {
        category: c.category,
        amount: Number(c.amount || 0),
        percentage: pct,
      };
    });

    const members =
      raw.memberInsights?.payerFrequency && raw.memberInsights.payerFrequency.length > 0
        ? raw.memberInsights.payerFrequency.slice(0, 6).map((m) => ({
            userId: m.userId,
            displayName: m.displayName,
            totalPaid: Number(m.totalAmount || 0),
            totalSpend: Number(m.totalAmount || 0),
          }))
        : (raw.memberInsights?.memberRanking || []).slice(0, 6);
    const averageDailySpend =
      raw.spendingPatterns?.averageDailySpend ?? raw.dailyAverage ?? 0;
    const totalSpent = raw.totalSpent ?? trip?.totalSpentBase ?? sumCatAmount;
    const estimatedFinalCost = raw.predictions?.estimatedFinalCost ?? totalSpent;
    const isOverBudget = raw.predictions?.budgetStatus === 'over';
    const recs = raw.recommendations || [];

    const totalBudget = Number(trip?.budget || 0);
    let score = 100;
    if (isOverBudget) {
      const ratio =
        totalBudget > 0 ? (estimatedFinalCost - totalBudget) / totalBudget : 0.25;
      score -= Math.min(50, Math.floor(Math.max(0, ratio) * 100));
    }
    if (recs.some((r) => r.priority === 'high')) score -= 15;
    if (recs.some((r) => r.priority === 'medium')) score -= 5;
    score = Math.max(0, Math.min(100, score));

    const generatedFacts: string[] = [];
    if (Array.isArray(raw.funFacts) && raw.funFacts.length > 0) {
      raw.funFacts.forEach((f) => {
        if (typeof f === 'string') generatedFacts.push(f);
        else generatedFacts.push(f.message || f.text || f.title || '');
      });
    } else {
      if (categories[0]) {
        generatedFacts.push(
          `Most spending went to ${categories[0].category} (${Math.round(categories[0].percentage)}%).`,
        );
      }
      if (raw.spendingPatterns?.peakSpendingDay) {
        generatedFacts.push(
          `${raw.spendingPatterns.peakSpendingDay} is your peak spending day of the week.`,
        );
      }
      if (members[0]) {
        generatedFacts.push(
          `${members[0].displayName || 'Top contributor'} has funded the largest share so far.`,
        );
      }
    }

    return {
      totalSpent,
      averageDailySpend,
      estimatedFinalCost,
      daysRemaining: raw.predictions?.daysRemaining ?? 0,
      isOverBudget: Boolean(isOverBudget),
      healthScore: score,
      healthLabel: score >= 80 ? 'Excellent' : score >= 50 ? 'Fair' : 'Needs Attention',
      topCategory: raw.categoryInsights?.topCategory || raw.topCategory || categories[0]?.category || 'Mixed',
      categories,
      members,
      recommendations: recs,
      funFacts: generatedFacts.filter(Boolean),
    };
  }, [raw, trip?.totalSpentBase, trip?.budget]);

  return (
    <div className="space-y-6 pt-2 sm:pt-3">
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
            Trip Insights
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Smart intelligence &amp; spending forecast for {trip?.title || 'this trip'}
          </Typography>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Skeleton height={96} />
            <Skeleton height={96} />
            <Skeleton height={96} />
            <Skeleton height={96} />
          </div>
          <Skeleton height={220} />
        </div>
      ) : isError ? (
        <RetryErrorState
          title="Could not load trip insights"
          message={
            error instanceof Error
              ? error.message
              : 'Check your connection and retry.'
          }
          onRetry={() => void refetch()}
        />
      ) : !normalized ? (
        <EmptyState
          icon="sparkles"
          title="No insights yet"
          description="Log expenses across your trip days to generate insights."
        />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
            <Card variant="soft" padding="md">
              <Typography variant="caption" color="textTertiary">
                BUDGET HEALTH SCORE
              </Typography>
              <div className="mt-1 flex items-center gap-2">
                <Typography variant="h2" weight="bold" color="textPrimary">
                  {normalized.healthScore}/100
                </Typography>
                <Badge
                  variant={
                    normalized.healthScore >= 80
                      ? 'success'
                      : normalized.healthScore >= 50
                        ? 'warning'
                        : 'danger'
                  }
                  size="sm"
                >
                  {normalized.healthLabel}
                </Badge>
              </div>
            </Card>

            <Card variant="soft" padding="md">
              <Typography variant="caption" color="textTertiary">
                TOTAL SPENT
              </Typography>
              <Typography variant="h2" weight="bold" color="textPrimary">
                {formatCurrency(normalized.totalSpent, baseCurrency)}
              </Typography>
            </Card>

            <Card variant="soft" padding="md">
              <Typography variant="caption" color="textTertiary">
                ESTIMATED FINAL COST
              </Typography>
              <Typography
                variant="h2"
                weight="bold"
                color={normalized.isOverBudget ? 'danger' : 'success'}
              >
                {formatCurrency(normalized.estimatedFinalCost, baseCurrency)}
              </Typography>
            </Card>

            <Card variant="soft" padding="md">
              <Typography variant="caption" color="textTertiary">
                DAILY AVERAGE ({normalized.topCategory})
              </Typography>
              <Typography variant="h2" weight="bold" color="primary">
                {formatCurrency(normalized.averageDailySpend, baseCurrency)}
              </Typography>
            </Card>
          </div>

          {normalized.categories.length > 0 && (
            <GlassCard padding="lg" className="space-y-4">
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Category Ranking
              </Typography>
              <div className="space-y-3">
                {normalized.categories.map((cat, idx) => (
                  <div key={cat.category} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <Typography variant="caption" weight="semibold" color="textPrimary">
                        #{idx + 1} {cat.category}
                      </Typography>
                      <Typography variant="caption" weight="bold" color="textPrimary">
                        {formatCurrency(cat.amount, baseCurrency)} ({Math.round(cat.percentage)}%)
                      </Typography>
                    </div>
                    <ProgressBar progress={cat.percentage / 100} variant="accent" />
                  </div>
                ))}
              </div>
            </GlassCard>
          )}

          {normalized.members.length > 0 && (
            <GlassCard padding="lg" className="space-y-3">
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Top Contributors
              </Typography>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {normalized.members.map((m, i) => (
                  <Card key={m.userId || i} variant="soft" padding="sm">
                    <div className="flex items-center justify-between">
                      <Typography variant="bodySm" weight="semibold" color="textPrimary">
                        {m.displayName || 'Traveler'}
                      </Typography>
                      <Typography variant="bodySm" weight="bold" color="primary" className="tabular-nums">
                        {formatCurrency(m.totalPaid ?? m.totalSpend ?? 0, baseCurrency)}
                      </Typography>
                    </div>
                  </Card>
                ))}
              </div>
            </GlassCard>
          )}

          {normalized.recommendations.length > 0 && (
            <GlassCard padding="lg" className="space-y-3">
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Recommendations
              </Typography>
              <div className="space-y-2.5">
                {normalized.recommendations.map((rec, i) => (
                  <Card key={i} variant="soft" padding="sm" className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          rec.priority === 'high'
                            ? 'danger'
                            : rec.priority === 'medium'
                              ? 'warning'
                              : 'success'
                        }
                        size="sm"
                      >
                        {(rec.priority || 'tip').toUpperCase()}
                      </Badge>
                      <Typography variant="bodySm" weight="semibold" color="textPrimary">
                        {rec.message || rec.title || 'Budget Tip'}
                      </Typography>
                    </div>
                    {(rec.detail || rec.description || rec.text) && (
                      <Typography variant="caption" color="textSecondary">
                        {rec.detail || rec.description || rec.text}
                      </Typography>
                    )}
                  </Card>
                ))}
              </div>
            </GlassCard>
          )}

          {normalized.funFacts.length > 0 && (
            <GlassCard padding="lg" className="space-y-3">
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Trip Highlights
              </Typography>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {normalized.funFacts.map((fact, idx) => (
                  <Card key={idx} variant="soft" padding="sm">
                    <Typography variant="bodySm" color="textPrimary">
                      {fact}
                    </Typography>
                  </Card>
                ))}
              </div>
            </GlassCard>
          )}
        </div>
      )}
    </div>
  );
}
