'use client';

import React, { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { subscriptionApi } from '@/api/subscription';
import {
  useAdminRegions,
  useAdminUpdatePlatformFlags,
  useAdminUpdateRegionFlags,
  usePlatformFlags,
} from '@/hooks/usePlatformFlags';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { IPlan } from '@/types/subscription.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { KpiStrip, type KpiStripItem } from '@/design-system/components/StatCard';
import { Typography } from '@/design-system/components/Typography';

import { ADMIN_PLANS_QUERY_KEY } from './queryKey';

function FlagSwitch({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
}) {
  return (
    <div
      className="flex items-center justify-between gap-4 py-1"
      style={{ minHeight: 'var(--token-semantic-sizes-touch-target-min)' }}
    >
      <Typography variant="body" color="textPrimary">
        {label}
      </Typography>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onToggle(!checked)}
        className="inline-flex shrink-0 items-center justify-center px-1"
        style={{ minHeight: 'var(--token-semantic-sizes-touch-target-min)' }}
      >
        <span
          className="relative inline-flex h-6 w-11 items-center rounded-full transition-colors"
          style={{
            backgroundColor: checked
              ? 'var(--token-semantic-colors-accent)'
              : 'var(--token-semantic-colors-surface-muted)',
          }}
        >
          <span
            className="inline-block h-4 w-4 rounded-full transition-transform"
            style={{
              transform: checked ? 'translateX(1.375rem)' : 'translateX(0.25rem)',
              backgroundColor: 'var(--token-semantic-colors-surface)',
            }}
          />
        </span>
      </button>
    </div>
  );
}

export default function AdminPlansPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { adsEnabled, marketplaceEnabled } = usePlatformFlags();
  const updateFlags = useAdminUpdatePlatformFlags();
  const { data: regions = [], isError: regionsIsError } = useAdminRegions();
  const updateRegion = useAdminUpdateRegionFlags();

  const {
    data: plans = [],
    isLoading,
    isError: plansIsError,
    error: plansError,
    refetch,
  } = useQuery<IPlan[]>({
    queryKey: ADMIN_PLANS_QUERY_KEY,
    queryFn: async () => {
      const res = await subscriptionApi.adminListPlans();
      return res.data || [];
    },
  });

  const auditLogsQuery = useQuery<Array<Record<string, unknown>>>({
    queryKey: ['admin', 'plans', 'audit-logs'],
    queryFn: async () => {
      const res = await subscriptionApi.adminGetAuditLogs(20);
      return Array.isArray(res.data) ? res.data : [];
    },
    retry: false,
  });

  const archiveMutation = useMutation({
    mutationFn: (planId: string) =>
      subscriptionApi.adminArchivePlan(
        planId,
        'Archived by administrator from admin portal',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_PLANS_QUERY_KEY });
      showToast.info('Plan Archived', 'Plan removed from public storefront.');
    },
    onError: (err: unknown) => {
      showToast.error(
        'Archive Failed',
        err instanceof Error ? err.message : 'Could not archive plan.',
      );
    },
  });

  const handleArchive = (plan: IPlan) => {
    if (plan.isDefault) {
      showToast.warning('Action Prohibited', 'The default plan cannot be archived.');
      return;
    }

    showConfirmDialog({
      title: 'Archive Plan',
      message: `Archive "${plan.name}"? Existing subscribers retain access, while new signups stop.`,
      confirmLabel: 'Archive',
      destructive: true,
      onConfirm: () => archiveMutation.mutate(plan.id || plan._id || ''),
    });
  };

  const totalSubscribers = plans.reduce((acc, p) => acc + (p.activeSubscribers || 0), 0);
  const activePlansCount = plans.filter((p) => p.status === 'active').length;

  const kpis = useMemo<KpiStripItem[]>(
    () => [
      {
        label: 'Total Plans',
        value: plansIsError ? '—' : isLoading ? '…' : plans.length,
        hint: plansIsError ? 'Read failed' : isLoading ? 'Loading…' : `${activePlansCount} active`,
        tone: 'neutral',
      },
      {
        label: 'Subscribers',
        value: plansIsError ? '—' : isLoading ? '…' : totalSubscribers,
        tone: plansIsError ? 'neutral' : 'success',
      },
      {
        label: 'Region Shards',
        value: regionsIsError ? '—' : regions.length,
        tone: regionsIsError ? 'neutral' : 'accent',
      },
    ],
    [plansIsError, isLoading, plans.length, activePlansCount, totalSubscribers, regionsIsError, regions.length],
  );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Entitlements & Rollout"
        title="Plans & Feature Flags"
        subtitle="Configure subscription tiers, capability limits, and regional marketplace flags."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              leftIcon={<AppIcon name="refresh-cw" size={14} />}
            >
              Refresh
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => router.push('/admin/plans/new')}
              leftIcon={<AppIcon name="plus" size={14} />}
            >
              Create Plan
            </Button>
          </div>
        }
      />

      <KpiStrip items={kpis} columnsClass="grid-cols-1 sm:grid-cols-3" ariaLabel="Plan metrics" />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card variant="outlined" padding="md" className="space-y-2">
          <Typography variant="h3" weight="bold" color="textPrimary">
            Global Feature Flags
          </Typography>
          <FlagSwitch
            label="Marketplace & Local Discovery Enabled"
            checked={marketplaceEnabled}
            onToggle={(next) => updateFlags.mutate({ marketplaceEnabled: next })}
          />
          <FlagSwitch
            label="Sponsor Placements / Ads Enabled"
            checked={adsEnabled}
            onToggle={(next) => updateFlags.mutate({ adsEnabled: next })}
          />
        </Card>

        <Card variant="outlined" padding="md" className="space-y-2">
          <Typography variant="h3" weight="bold" color="textPrimary">
            Regional Launch Toggles
          </Typography>
          {regions.length === 0 ? (
            <Typography variant="caption" color="textSecondary">
              No region launch overrides configured.
            </Typography>
          ) : (
            <div className="space-y-1">
              {regions.map((reg) => (
                <FlagSwitch
                  key={reg.regionCode}
                  label={`${reg.regionCode} · Marketplace Live`}
                  checked={Boolean(reg.marketplaceEnabled)}
                  onToggle={(next) =>
                    updateRegion.mutate({
                      regionCode: reg.regionCode,
                      updates: { marketplaceEnabled: next },
                    })
                  }
                />
              ))}
            </div>
          )}
        </Card>
      </div>

      {isLoading && plans.length === 0 ? (
        <Skeleton height={180} />
      ) : plansIsError ? (
        <RetryErrorState
          title="Could not load subscription plans"
          message={
            plansError instanceof Error && plansError.message
              ? plansError.message
              : 'Failed to load subscription plans. Please retry.'
          }
          onRetry={() => void refetch()}
        />
      ) : plans.length === 0 ? (
        <Card variant="outlined" padding="md">
          <EmptyState
            compact
            contained={false}
            icon="award"
            title="No Plans Configured"
            description="Create a subscription tier to manage entitlements."
            actionLabel="Create Plan"
            onAction={() => router.push('/admin/plans/new')}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {plans.map((plan) => {
            const pid = plan.id || plan._id || plan.key;
            return (
              <Card key={pid} variant="outlined" padding="sm" className="flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge
                      variant={
                        plan.status === 'active'
                          ? 'success'
                          : plan.status === 'archived'
                            ? 'danger'
                            : 'warning'
                      }
                      size="sm"
                    >
                      {plan.status.toUpperCase()}
                    </Badge>
                    <div className="flex items-center gap-1">
                      {!plan.isPublic ? (
                        <Badge variant="neutral" size="sm">
                          HIDDEN
                        </Badge>
                      ) : null}
                      {plan.isDefault ? (
                        <Badge variant="info" size="sm">
                          DEFAULT
                        </Badge>
                      ) : null}
                    </div>
                  </div>

                  <Typography variant="h3" weight="bold" color="textPrimary">
                    {plan.name}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    {plan.key} · #{plan.displayOrder ?? 0} · {plan.activeSubscribers ?? 0} subscribers
                  </Typography>
                  <Typography variant="body" weight="bold" color="textPrimary" className="tabular-nums">
                    {formatCurrency(plan.pricing?.amount ?? 0, plan.pricing?.currency || 'INR')} /{' '}
                    {plan.pricing?.billingInterval || 'month'}
                    {Number(plan.pricing?.yearlyAmount || 0) > 0
                      ? ` · ${formatCurrency(plan.pricing?.yearlyAmount ?? 0, plan.pricing?.currency || 'INR')}/yr`
                      : ''}
                  </Typography>
                </div>

                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1"
                    onClick={() => router.push(`/admin/plans/${encodeURIComponent(pid)}`)}
                  >
                    Configure
                  </Button>
                  {!plan.isDefault && plan.status !== 'archived' ? (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => handleArchive(plan)}
                    >
                      Archive
                    </Button>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Card variant="outlined" padding="md" className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <Typography variant="h3" weight="bold" color="textPrimary">
              Plan Audit Trail
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Subscription tier mutations and pricing change history
            </Typography>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void auditLogsQuery.refetch()}
            leftIcon={<AppIcon name="refresh-cw" size={14} />}
          >
            Reload
          </Button>
        </div>

        {auditLogsQuery.isLoading ? (
          <Skeleton height={80} />
        ) : auditLogsQuery.isError ? (
          <RetryErrorState
            title="Could not load plan audit trail"
            message={
              auditLogsQuery.error instanceof Error && auditLogsQuery.error.message
                ? auditLogsQuery.error.message
                : 'Failed to fetch plan audit logs. Please retry.'
            }
            onRetry={() => void auditLogsQuery.refetch()}
          />
        ) : !auditLogsQuery.data || auditLogsQuery.data.length === 0 ? (
          <Typography variant="caption" color="textSecondary">
            No plan audit records returned yet.
          </Typography>
        ) : (
          <div className="divide-y divide-border-light">
            {auditLogsQuery.data.map((entry, idx) => {
              const id = String(entry.id || entry._id || idx);
              const action = String(entry.action || entry.event || 'PLAN_UPDATE');
              const reason = String(entry.reason || entry.auditReason || '');
              const actor = String(entry.actorEmail || entry.adminId || entry.actor || 'Admin');
              const createdAt = typeof entry.createdAt === 'string' ? entry.createdAt : '';
              return (
                <div key={id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <Typography variant="body" weight="semibold" color="textPrimary">
                      {action}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {actor}
                      {reason ? ` · ${reason}` : ''}
                    </Typography>
                  </div>
                  {createdAt ? (
                    <Typography variant="caption" color="textSecondary">
                      {formatDate(createdAt)}
                    </Typography>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
