'use client';

import React, { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { subscriptionApi } from '@/api/subscription';
import { formatDate } from '@/lib/formatters';
import { showToast } from '@/stores/toast.store';
import {
  ENFORCED_FEATURE_CATALOG,
  ENFORCED_LIMIT_CATALOG,
  type ICurrencyTier,
  type ILimitConfig,
  type IPlan,
  type IPlanInput,
} from '@/types/subscription.types';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Typography } from '@/design-system/components/Typography';
import { ADMIN_PLANS_QUERY_KEY } from '../queryKey';

const LIMIT_METADATA: Record<
  (typeof ENFORCED_LIMIT_CATALOG)[number],
  { label: string; unit: string }
> = {
  trips: { label: 'Active Trips Limit', unit: 'trips' },
  peoplePerTrip: { label: 'Members Per Trip', unit: 'travelers' },
  stopsPerTrip: { label: 'Itinerary Stops Per Trip', unit: 'stops' },
  expensesPerTrip: { label: 'Expenses Per Trip', unit: 'expenses' },
  monthlyReceiptOCR: { label: 'Monthly Receipt Scans', unit: 'scans' },
  monthlyExports: { label: 'Monthly Data Exports', unit: 'exports' },
};

const FEATURE_LABELS: Record<(typeof ENFORCED_FEATURE_CATALOG)[number], string> = {
  trip_creation: 'Allow Trip Creation',
  advanced_analytics: 'Trip & Spend Analytics',
  receipt_ocr: 'Receipt OCR Scanning',
  expense_export: 'CSV / Data Export',
  recurring_expenses: 'Recurring Expenses',
  custom_trip_cover: 'Custom Trip Covers',
  priority_support: 'Priority Concierge Support',
};

const REGIONAL_CURRENCIES = ['INR', 'USD', 'EUR', 'SGD'] as const;

function PlanEditorInner({
  isNew,
  existingPlan,
}: {
  isNew: boolean;
  existingPlan?: IPlan | null;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [keyStr, setKeyStr] = useState(existingPlan?.key || '');
  const [name, setName] = useState(existingPlan?.name || '');
  const [description, setDescription] = useState(existingPlan?.description || '');
  const [status, setStatus] = useState<'active' | 'draft' | 'archived'>(
    existingPlan?.status || 'active',
  );
  const [amount, setAmount] = useState(String(existingPlan?.pricing?.amount ?? 0));
  const [yearlyAmount, setYearlyAmount] = useState(
    String(existingPlan?.pricing?.yearlyAmount ?? 0),
  );
  const [currency, setCurrency] = useState(existingPlan?.pricing?.currency || 'INR');
  const [billingInterval, setBillingInterval] = useState<'free' | 'month' | 'year' | 'lifetime'>(
    existingPlan?.pricing?.billingInterval || 'month',
  );
  const [displayOrder, setDisplayOrder] = useState(
    String(existingPlan?.displayOrder ?? 0),
  );
  const [isDefault, setIsDefault] = useState(Boolean(existingPlan?.isDefault));
  const [isPublic, setIsPublic] = useState(
    existingPlan?.isPublic !== undefined ? Boolean(existingPlan.isPublic) : true,
  );
  const [auditReason, setAuditReason] = useState('');

  const [tiers, setTiers] = useState<Record<string, ICurrencyTier>>(() => {
    const initial: Record<string, ICurrencyTier> = {};
    REGIONAL_CURRENCIES.forEach((code) => {
      const existing = existingPlan?.pricing?.tiers?.[code];
      initial[code] = {
        currency: code,
        amount: Number(existing?.amount ?? 0),
        yearlyAmount: Number(existing?.yearlyAmount ?? 0),
      };
    });
    return initial;
  });

  const [features, setFeatures] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    ENFORCED_FEATURE_CATALOG.forEach((key) => {
      map[key] = existingPlan?.features?.[key] ?? true;
    });
    return map;
  });

  const [limits, setLimits] = useState<Record<string, ILimitConfig>>(() => {
    const map: Record<string, ILimitConfig> = {};
    ENFORCED_LIMIT_CATALOG.forEach((key) => {
      const meta = LIMIT_METADATA[key];
      map[key] = existingPlan?.limits?.[key] || {
        value: 10,
        unlimited: false,
        unit: meta.unit,
      };
    });
    return map;
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: IPlanInput) => {
      if (isNew) {
        return subscriptionApi.adminCreatePlan(payload);
      }
      if (!isNew && !(existingPlan?.id || existingPlan?._id)) {
        throw new Error('Plan record must be loaded before saving changes.');
      }
      return subscriptionApi.adminUpdatePlan(
        existingPlan?.id || existingPlan?._id || '',
        payload,
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_PLANS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ['subscription'] });
      showToast.success('Saved', 'Subscription plan configuration saved.');
      router.push('/admin/plans');
    },
    onError: (err: unknown) => {
      showToast.error(
        'Save Failed',
        err instanceof Error ? err.message : 'Unable to save subscription plan.',
      );
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyStr.trim() || !name.trim()) {
      showToast.warning('Missing Info', 'Plan key and display name are required.');
      return;
    }

    const cleanTiers: Record<string, ICurrencyTier> = {};
    REGIONAL_CURRENCIES.forEach((code) => {
      const t = tiers[code];
      if (t && (t.amount > 0 || t.yearlyAmount > 0 || code === currency.trim().toUpperCase())) {
        cleanTiers[code] = {
          currency: code,
          amount: Number.isFinite(t.amount) ? Math.max(0, t.amount) : 0,
          yearlyAmount: Number.isFinite(t.yearlyAmount) ? Math.max(0, t.yearlyAmount) : 0,
        };
      }
    });

    saveMutation.mutate({
      key: keyStr.trim().toLowerCase(),
      name: name.trim(),
      description: description.trim(),
      status,
      pricing: {
        amount: Number.parseFloat(amount || '0') || 0,
        yearlyAmount: Number.parseFloat(yearlyAmount || '0') || 0,
        currency: currency.trim().toUpperCase() || 'INR',
        billingInterval,
        tiers: cleanTiers,
      },
      features,
      limits,
      displayOrder: Number.parseInt(displayOrder || '0', 10) || 0,
      isDefault,
      isPublic,
      auditReason: auditReason.trim() || undefined,
      expectedUpdatedAt:
        !isNew && existingPlan?.updatedAt
          ? new Date(existingPlan.updatedAt).toISOString()
          : undefined,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-4xl space-y-4">
      <PageHeader
        eyebrow="Subscription Plan"
        title={isNew ? 'Create Subscription Plan' : `Edit Plan · ${existingPlan?.name || ''}`}
        subtitle={
          existingPlan?.updatedAt ? `Last updated ${formatDate(existingPlan.updatedAt)}` : undefined
        }
        backLabel="Plans"
        onBack={() => router.back()}
        actions={
          !isNew && existingPlan?.isDefault ? (
            <Badge variant="info" size="sm">
              DEFAULT FALLBACK
            </Badge>
          ) : undefined
        }
      />

      {/* Core Metadata */}
      <Card variant="outlined" padding="md" className="space-y-3">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Plan Key *"
            placeholder="pro_monthly"
            value={keyStr}
            disabled={!isNew}
            onChangeText={setKeyStr}
          />
          <Input
            label="Plan Name *"
            placeholder="TripSplit Pro"
            value={name}
            onChangeText={setName}
          />
        </div>

        <Input
          label="Description"
          value={description}
          onChangeText={setDescription}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <Input
            label="Monthly / Base Price"
            type="number"
            min="0"
            value={amount}
            onChangeText={setAmount}
          />
          <Input
            label="Yearly Total Price"
            type="number"
            min="0"
            value={yearlyAmount}
            onChangeText={setYearlyAmount}
          />
          <Input
            label="Currency Code"
            value={currency}
            onChangeText={(val) => setCurrency(val.toUpperCase())}
          />
          <Input
            label="Display Order"
            type="number"
            min="0"
            value={displayOrder}
            onChangeText={setDisplayOrder}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-text-secondary">
              Billing Interval
            </label>
            <select
              value={billingInterval}
              onChange={(e) =>
                setBillingInterval(e.target.value as 'free' | 'month' | 'year' | 'lifetime')
              }
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                borderColor: 'var(--token-semantic-colors-border)',
                backgroundColor: 'var(--token-semantic-colors-surface)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              <option value="free">Free</option>
              <option value="month">Monthly</option>
              <option value="year">Yearly</option>
              <option value="lifetime">Lifetime</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-text-secondary">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'active' | 'draft' | 'archived')}
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                borderColor: 'var(--token-semantic-colors-border)',
                backgroundColor: 'var(--token-semantic-colors-surface)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              <option value="active">Active</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
          <div
            className="flex items-center justify-between rounded-xl border p-3"
            style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
          >
            <div>
              <Typography variant="body" weight="semibold" color="textPrimary">
                Default Plan Fallback
              </Typography>
              <Typography variant="caption" color="textSecondary">
                {!isNew && existingPlan?.isDefault
                  ? 'Assign another active plan as default to change the fallback.'
                  : 'Assigned automatically when a subscription ends or downgrades'}
              </Typography>
            </div>
            <Button
              type="button"
              size="sm"
              variant={isDefault ? 'primary' : 'outline'}
              disabled={!isNew && Boolean(existingPlan?.isDefault)}
              onClick={() => setIsDefault((v) => !v)}
            >
              {isDefault ? 'Default' : 'Standard'}
            </Button>
          </div>

          <div
            className="flex items-center justify-between rounded-xl border p-3"
            style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
          >
            <div>
              <Typography variant="body" weight="semibold" color="textPrimary">
                Public Storefront Visibility
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Show on traveler /plans pricing page
              </Typography>
            </div>
            <Button
              type="button"
              size="sm"
              variant={isPublic ? 'primary' : 'outline'}
              onClick={() => setIsPublic((v) => !v)}
            >
              {isPublic ? 'Public' : 'Hidden'}
            </Button>
          </div>
        </div>
      </Card>

      {/* Regional Currency Tiers */}
      <Card variant="outlined" padding="lg" className="space-y-4">
        <div>
          <Typography variant="h3" weight="bold" color="textPrimary">
            Regional Currency Tiers
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Exact monthly and annual prices by currency code (major units).
          </Typography>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {REGIONAL_CURRENCIES.map((code) => {
            const tier = tiers[code] || { currency: code, amount: 0, yearlyAmount: 0 };
            return (
              <div
                key={code}
                className="space-y-3 rounded-xl border p-3"
                style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
              >
                <div className="flex items-center justify-between">
                  <Typography variant="body" weight="bold" color="textPrimary">
                    {code}
                  </Typography>
                  <Badge variant="neutral" size="sm">
                    {code} Tier
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Monthly"
                    type="number"
                    min="0"
                    value={String(tier.amount)}
                    onChangeText={(val) =>
                      setTiers((prev) => ({
                        ...prev,
                        [code]: {
                          ...tier,
                          amount: Number.parseFloat(val || '0') || 0,
                        },
                      }))
                    }
                  />
                  <Input
                    label="Yearly"
                    type="number"
                    min="0"
                    value={String(tier.yearlyAmount)}
                    onChangeText={(val) =>
                      setTiers((prev) => ({
                        ...prev,
                        [code]: {
                          ...tier,
                          yearlyAmount: Number.parseFloat(val || '0') || 0,
                        },
                      }))
                    }
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Capabilities */}
      <Card variant="outlined" padding="lg" className="space-y-4">
        <Typography variant="h3" weight="bold" color="textPrimary">
          Enforced Feature Flags ({ENFORCED_FEATURE_CATALOG.length})
        </Typography>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ENFORCED_FEATURE_CATALOG.map((key) => {
            const enabled = Boolean(features[key]);
            return (
              <div
                key={key}
                className="flex items-center justify-between rounded-xl border p-3"
                style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
              >
                <div>
                  <Typography variant="body" color="textPrimary">
                    {FEATURE_LABELS[key]}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    {key}
                  </Typography>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={enabled ? 'primary' : 'outline'}
                  onClick={() =>
                    setFeatures((prev) => ({ ...prev, [key]: !enabled }))
                  }
                >
                  {enabled ? 'Enabled' : 'Disabled'}
                </Button>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Quota Limits */}
      <Card variant="outlined" padding="lg" className="space-y-4">
        <Typography variant="h3" weight="bold" color="textPrimary">
          Quota Limits
        </Typography>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {ENFORCED_LIMIT_CATALOG.map((limKey) => {
            const meta = LIMIT_METADATA[limKey];
            const cfg = limits[limKey] || { value: 0, unlimited: false, unit: meta.unit };
            return (
              <div
                key={limKey}
                className="space-y-2 rounded-xl border p-3"
                style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
              >
                <div className="flex items-center justify-between">
                  <Typography variant="body" weight="semibold" color="textPrimary">
                    {meta.label}
                  </Typography>
                  <Button
                    type="button"
                    size="sm"
                    variant={cfg.unlimited ? 'primary' : 'outline'}
                    onClick={() =>
                      setLimits((prev) => ({
                        ...prev,
                        [limKey]: { ...cfg, unlimited: !cfg.unlimited },
                      }))
                    }
                  >
                    {cfg.unlimited ? 'Unlimited' : 'Capped'}
                  </Button>
                </div>

                {!cfg.unlimited && (
                  <Input
                    type="number"
                    min="0"
                    value={String(cfg.value ?? 0)}
                    onChangeText={(val) =>
                      setLimits((prev) => ({
                        ...prev,
                        [limKey]: {
                          ...cfg,
                          value: Number.parseInt(val || '0', 10) || 0,
                        },
                      }))
                    }
                  />
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {!isNew && (
        <Card variant="outlined" padding="md">
          <Input
            label="Audit Reason (Optional)"
            placeholder="Describe why this plan configuration is changing..."
            value={auditReason}
            onChangeText={setAuditReason}
          />
        </Card>
      )}

      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isLoading={saveMutation.isPending}>
          {isNew ? 'Create Plan' : 'Save Plan Changes'}
        </Button>
      </div>
    </form>
  );
}

export default function AdminPlanDetailPage() {
  const params = useParams();
  const planId = typeof params.id === 'string' ? params.id : '';
  const isNew = planId === 'new';

  const {
    data: plan,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin', 'plan', planId],
    queryFn: async () => {
      const res = await subscriptionApi.adminGetPlan(planId);
      return res.data ?? null;
    },
    enabled: Boolean(planId) && !isNew,
  });

  if (!isNew && isLoading && !plan) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Skeleton height={48} />
        <Skeleton height={280} />
      </div>
    );
  }

  if (!isNew && isError) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <RetryErrorState
          title="Could not load subscription plan"
          message={
            error instanceof Error && error.message
              ? error.message
              : 'Failed to load this subscription plan. Please retry.'
          }
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  if (!isNew && !plan) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <EmptyState
          compact
          contained={false}
          icon="award"
          title="Plan Not Found"
          description="The requested subscription plan could not be found."
        />
      </div>
    );
  }

  return (
    <PlanEditorInner
      key={isNew ? 'new' : plan?.id || plan?._id || planId}
      isNew={isNew}
      existingPlan={plan}
    />
  );
}
