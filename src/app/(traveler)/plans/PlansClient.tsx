'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { subscriptionApi } from '@/api/subscription';
import { useEntitlements, usePublicPlans } from '@/hooks/useEntitlements';
import { formatCurrency } from '@/lib/formatters';
import { useTranslation } from '@/lib/i18n';
import { showConfirmDialog } from '@/stores/dialog.store';
import { getRegionMeta, useRegionStore } from '@/stores/region.store';
import { showToast } from '@/stores/toast.store';
import {
  ENFORCED_FEATURE_CATALOG,
  ENFORCED_LIMIT_CATALOG,
  type IPlan,
} from '@/types/subscription.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { ProgressBar, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/components/Table';
import { Typography } from '@/design-system/components/Typography';

const PLAN_CURRENCIES = ['INR', 'USD', 'EUR', 'SGD'] as const;
type PlanCurrency = (typeof PLAN_CURRENCIES)[number];

const FEATURE_LABELS: Record<string, string> = {
  trip_creation: 'Collaborative Trip Workspaces',
  advanced_analytics: 'Advanced Trip & Finance Analytics',
  receipt_ocr: 'AI Receipt Scanner & Line-Item OCR',
  expense_export: 'CSV, JSON & PDF Settlement Exports',
  recurring_expenses: 'Automated Recurring Bills & Splits',
  custom_trip_cover: 'Custom Trip Covers & Galleries',
  priority_support: 'Priority Concierge Support',
};

const LIMIT_LABELS: Record<string, string> = {
  trips: 'Active Trips',
  peoplePerTrip: 'Members per Trip',
  stopsPerTrip: 'Stops per Trip',
  expensesPerTrip: 'Expenses per Trip',
  monthlyReceiptOCR: 'Monthly Receipt Scans',
  monthlyExports: 'Monthly Report Exports',
};

export function PlansClient() {
  const router = useRouter();
  const { t } = useTranslation();
  const regionCode = useRegionStore((s) => s.regionCode);
  const regionCurrency = getRegionMeta(regionCode).currency;

  const {
    planKey: currentPlanKey,
    planName: currentPlanName,
    isPaid,
    getLimitStatus,
    refetchEntitlements,
  } = useEntitlements();
  const { data: plans = [], isLoading } = usePublicPlans();

  const defaultPlanCurr: PlanCurrency = PLAN_CURRENCIES.includes(
    regionCurrency as PlanCurrency,
  )
    ? (regionCurrency as PlanCurrency)
    : 'INR';

  const [billingCycle, setBillingCycle] = useState<'month' | 'year'>('month');
  const [selectedCurrency, setSelectedCurrency] = useState<PlanCurrency | null>(null);
  const currency = selectedCurrency ?? defaultPlanCurr;
  const [isCanceling, setIsCanceling] = useState(false);

  const sortedPlans = useMemo(
    () =>
      [...plans].sort(
        (a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0),
      ),
    [plans],
  );

  const getPlanPrice = (plan: IPlan): { amount: number; currency: string } => {
    const tier = plan.pricing?.tiers?.[currency];
    if (tier) {
      return {
        amount:
          billingCycle === 'year'
            ? (tier.yearlyAmount ?? tier.amount * 12)
            : tier.amount,
        currency,
      };
    }
    const baseCurrency = (plan.pricing?.currency || 'INR').toUpperCase();
    const baseAmount =
      billingCycle === 'year'
        ? (plan.pricing?.yearlyAmount ?? (plan.pricing?.amount ?? 0) * 12)
        : (plan.pricing?.amount ?? 0);
    return { amount: baseAmount, currency: baseCurrency };
  };

  const getEnabledFeatures = (plan: IPlan): string[] => {
    if (Array.isArray(plan.features)) {
      return (plan.features as unknown[]).map((f) => String(f));
    }
    const featureMap = plan.features || {};
    return ENFORCED_FEATURE_CATALOG.filter((key) => Boolean(featureMap[key])).map(
      (key) => FEATURE_LABELS[key] || key.replace(/_/g, ' '),
    );
  };

  const formatLimitValue = (cfg?: { value?: number | null; unlimited?: boolean }) => {
    if (!cfg) return '—';
    if (cfg.unlimited || cfg.value === null || cfg.value === undefined || cfg.value < 0) {
      return 'Unlimited';
    }
    return String(cfg.value);
  };

  const tripsStatus = getLimitStatus('trips');

  const handleCancelSubscription = () => {
    showConfirmDialog({
      title: 'Cancel Subscription?',
      message: 'Your paid entitlements stay active through the end of the current billing period.',
      confirmLabel: 'Cancel Subscription',
      destructive: true,
      onConfirm: async () => {
        setIsCanceling(true);
        try {
          await subscriptionApi.cancelSubscription();
          await refetchEntitlements();
          showToast.info('Cancelled', 'Auto-renewal disabled for your subscription.');
        } finally {
          setIsCanceling(false);
        }
      },
    });
  };

  if (isLoading && plans.length === 0) {
    return (
      <div className="w-full space-y-4">
        <Skeleton height={48} />
        <Skeleton height={280} />
      </div>
    );
  }

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-2 sm:items-center sm:gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.back()}
            leftIcon={<AppIcon name="arrow-left" size={18} />}
          >
            {t('common.back')}
          </Button>
          <div className="min-w-0">
            <Typography variant="h1" weight="bold" color="textPrimary">
              {t('plans.title')}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Compare membership plans and manage your current subscription. New online purchases are deferred.
            </Typography>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {PLAN_CURRENCIES.map((curr) => (
            <Button
              key={curr}
              size="sm"
              variant={currency === curr ? 'primary' : 'outline'}
              onClick={() => setSelectedCurrency(curr)}
            >
              {curr}
            </Button>
          ))}
          {isPaid && (
            <Button
              size="sm"
              variant="danger"
              isLoading={isCanceling}
              onClick={handleCancelSubscription}
            >
              Cancel Plan
            </Button>
          )}
        </div>
      </div>

      {/* Current Plan & Usage Summary Banner */}
      <GlassCard variant="prominent" padding="md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant={isPaid ? 'success' : 'info'} size="sm">
                CURRENT PLAN
              </Badge>
              <Typography variant="body" weight="bold" color="textPrimary">
                {currentPlanName || currentPlanKey || 'Free'}
              </Typography>
            </div>
            <Typography variant="caption" color="textSecondary">
              Region currency: {currency} · Trips used: {tripsStatus.used} /{' '}
              {tripsStatus.total === null || tripsStatus.total < 0
                ? 'Unlimited'
                : tripsStatus.total}
            </Typography>
          </div>
          {tripsStatus.total !== null && tripsStatus.total > 0 ? (
            <div className="w-full max-w-xs space-y-1">
              <ProgressBar
                progress={Math.min(1, tripsStatus.used / tripsStatus.total)}
                variant={tripsStatus.isReached ? 'danger' : 'accent'}
              />
            </div>
          ) : null}
        </div>
      </GlassCard>

      <GlassCard variant="subtle" padding="md">
        <Typography variant="body" weight="bold" color="textPrimary">
          Online purchases are unavailable in this release.
        </Typography>
        <Typography variant="caption" color="textSecondary">
          Your existing plan and benefits are unchanged. Plan pricing below is for comparison only.
        </Typography>
      </GlassCard>

      <SegmentedTabs<'month' | 'year'>
        tabs={[
          { key: 'month', label: t('plans.monthly') },
          { key: 'year', label: t('plans.annual') },
        ]}
        activeKey={billingCycle}
        onChange={setBillingCycle}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 2xl:gap-5">
        {sortedPlans.map((plan) => {
          const isCurrent = plan.key === currentPlanKey;
          const isPopular = plan.key === 'pro' || plan.key === 'explorer';
          const priceInfo = getPlanPrice(plan);
          const features = getEnabledFeatures(plan);

          return (
            <GlassCard
              key={plan.key}
              variant={isCurrent ? 'prominent' : 'subtle'}
              padding="lg"
            >
              <div className="flex h-full flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <Typography variant="h2" weight="bold" color="textPrimary">
                      {plan.name}
                    </Typography>
                    <div className="flex items-center gap-1.5">
                      {isPopular && !isCurrent ? (
                        <Badge variant="info" size="sm">
                          Popular
                        </Badge>
                      ) : null}
                      {isCurrent && (
                        <Badge variant="success" size="sm">
                          Current Plan
                        </Badge>
                      )}
                    </div>
                  </div>

                  <p className="text-3xl font-extrabold tabular-nums text-text-primary">
                    {priceInfo.amount === 0
                      ? t('plans.free')
                      : formatCurrency(priceInfo.amount, priceInfo.currency)}
                    {priceInfo.amount > 0 && (
                      <span className="text-sm font-normal text-text-secondary">
                        /{billingCycle}
                      </span>
                    )}
                  </p>

                  {plan.description && (
                    <Typography variant="caption" color="textSecondary">
                      {plan.description}
                    </Typography>
                  )}

                  {plan.limits && Object.keys(plan.limits).length > 0 ? (
                    <div
                      className="grid grid-cols-2 gap-1.5 rounded-xl border p-2.5 text-xs"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-light)',
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      {ENFORCED_LIMIT_CATALOG.slice(0, 4).map((limitKey) => {
                        const rawVal = plan.limits?.[limitKey];
                        if (!rawVal) return null;
                        return (
                          <div key={limitKey} className="truncate">
                            <span style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                              {LIMIT_LABELS[limitKey] || limitKey}:{' '}
                            </span>
                            <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                              {rawVal.unlimited || rawVal.value === null || rawVal.value < 0
                                ? '∞'
                                : rawVal.value}
                            </strong>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  <ul className="space-y-2 pt-2 text-sm text-text-primary">
                    {features.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <AppIcon
                          name="check"
                          size={16}
                          color="var(--token-semantic-colors-feedback-success-text)"
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Badge variant={isCurrent ? 'success' : 'info'} size="sm">
                  {isCurrent ? 'Active Plan' : 'Purchases unavailable'}
                </Badge>
              </div>
            </GlassCard>
          );
        })}
      </div>

      {/* Detailed Feature & Limit Matrix */}
      {sortedPlans.length > 0 ? (
        <Card variant="outlined" padding="lg" className="space-y-4">
          <Typography variant="h3" weight="bold" color="textPrimary">
            Plan Limits & Feature Comparison
          </Typography>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Capability</TableHead>
                {sortedPlans.map((p) => (
                  <TableHead key={p.key} className="text-center">
                    {p.name}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {ENFORCED_LIMIT_CATALOG.map((limitKey) => (
                <TableRow key={limitKey}>
                  <TableCell className="font-medium">
                    {LIMIT_LABELS[limitKey] || limitKey}
                  </TableCell>
                  {sortedPlans.map((p) => (
                    <TableCell key={p.key} className="text-center tabular-nums">
                      {formatLimitValue(p.limits?.[limitKey])}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
              {ENFORCED_FEATURE_CATALOG.map((featKey) => (
                <TableRow key={featKey}>
                  <TableCell className="font-medium">
                    {FEATURE_LABELS[featKey] || featKey}
                  </TableCell>
                  {sortedPlans.map((p) => {
                    const enabled = Boolean(p.features?.[featKey]);
                    return (
                      <TableCell key={p.key} className="text-center">
                        {enabled ? '✓' : '—'}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : null}
    </div>
  );
}
