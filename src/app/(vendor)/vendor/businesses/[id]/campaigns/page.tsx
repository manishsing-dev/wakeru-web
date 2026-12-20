'use client';

import React, { useCallback, useEffect, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import { vendorApi } from '@/api/vendor';
import { formatMinorCurrency } from '@/lib/formatters';
import { toMinorUnits } from '@/lib/money';
import { useRegionStore } from '@/stores/region.store';
import { showToast } from '@/stores/toast.store';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/design-system/components/Table';
import { Button } from '@/design-system/components/Button';
import { Badge, type BadgeVariant } from '@/design-system/components/Badge';
import { Input } from '@/design-system/components/Input';
import { Card, CardHeader, CardTitle, CardContent } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { RetryErrorState } from '@/design-system/components/Feedback';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';

interface CampaignItem {
  id: string;
  name?: string;
  title?: string;
  status: string;
  dailyBudgetMinor?: number;
  totalBudgetMinor?: number;
  budgetMinor?: number;
  currency?: string;
  startAt?: string;
  endAt?: string;
  impressions?: number;
  clicks?: number;
  conversions?: number;
}

type CampaignActionTarget = 'paused' | 'active' | 'pending_review';

function formatDateInput(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateInputUtc(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getCampaignBadgeVariant(status: string): BadgeVariant {
  switch (status.toLowerCase()) {
    case 'active':
      return 'success';
    case 'paused':
    case 'pending_review':
    case 'pending_approval':
      return 'warning';
    case 'rejected':
    case 'budget_exhausted':
      return 'danger';
    default:
      return 'neutral';
  }
}

function getCampaignAction(status: string): { target: CampaignActionTarget; label: string } | null {
  switch (status.toLowerCase()) {
    case 'active':
      return { target: 'paused', label: 'Pause' };
    case 'paused':
      return { target: 'active', label: 'Resume' };
    case 'draft':
      return { target: 'pending_review', label: 'Submit for Review' };
    default:
      return null;
  }
}

export default function VendorCampaignsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const id = resolvedParams.id;
  const router = useRouter();
  const regionCurrency = useRegionStore((s) => s.currency);
  const currency = regionCurrency || 'INR';

  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [dailyBudget, setDailyBudget] = useState('500');
  const [totalBudget, setTotalBudget] = useState('3500');
  const [startDate, setStartDate] = useState(() => formatDateInput(0));
  const [endDate, setEndDate] = useState(() => formatDateInput(7));
  const [isCreating, setIsCreating] = useState(false);
  const [reviewingCost, setReviewingCost] = useState(false);
  const [updatingCampaignId, setUpdatingCampaignId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const costPreview = (() => {
    const startAt = parseDateInputUtc(startDate);
    const endAt = parseDateInputUtc(endDate);
    const durationDays =
      startAt && endAt && endAt > startAt
        ? Math.round((endAt.getTime() - startAt.getTime()) / 86_400_000)
        : 0;
    const dailyNum = Number(dailyBudget);
    const totalNum = Number(totalBudget);
    const dailyMinor =
      dailyBudget.trim() && Number.isFinite(dailyNum) && dailyNum > 0
        ? toMinorUnits(dailyNum, currency)
        : null;
    const totalMinor =
      totalBudget.trim() && Number.isFinite(totalNum) && totalNum > 0
        ? toMinorUnits(totalNum, currency)
        : null;
    const maxChargeMinor =
      dailyMinor !== null && totalMinor !== null && durationDays > 0
        ? Math.min(totalMinor, dailyMinor * durationDays)
        : null;
    return { durationDays, dailyMinor, totalMinor, maxChargeMinor };
  })();

  const reloadCampaigns = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await vendorApi.getCampaigns(id);
      const list =
        res && typeof res === 'object' && 'data' in res
          ? (res as { data?: CampaignItem[] }).data
          : undefined;
      setCampaigns(Array.isArray(list) ? list : []);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not fetch campaigns.';
      setLoadError(message);
      showToast.error('Load Failed', message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    vendorApi
      .getCampaigns(id)
      .then((res) => {
        if (!active) return;
        setLoadError(null);
        const list =
          res && typeof res === 'object' && 'data' in res
            ? (res as { data?: CampaignItem[] }).data
            : undefined;
        setCampaigns(Array.isArray(list) ? list : []);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message = err instanceof Error ? err.message : 'Could not fetch campaigns.';
        setLoadError(message);
        showToast.error('Load Failed', message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setFormError('Campaign name must be at least 2 characters.');
      return;
    }

    const dailyVal = Number(dailyBudget);
    const totalVal = Number(totalBudget);
    if (!dailyBudget.trim() || !Number.isFinite(dailyVal) || dailyVal <= 0) {
      setFormError('Enter a positive daily budget amount.');
      return;
    }
    if (!totalBudget.trim() || !Number.isFinite(totalVal) || totalVal <= 0) {
      setFormError('Enter a positive total budget cap.');
      return;
    }

    const dailyBudgetMinor = toMinorUnits(dailyVal, currency);
    const totalBudgetMinor = toMinorUnits(totalVal, currency);
    if (dailyBudgetMinor < 100) {
      setFormError('Daily budget must be at least 100 minor units.');
      return;
    }
    if (totalBudgetMinor < 100) {
      setFormError('Total budget cap must be at least 100 minor units.');
      return;
    }
    if (totalBudgetMinor < dailyBudgetMinor) {
      setFormError('Total budget cap cannot be less than the daily budget.');
      return;
    }

    const startAt = parseDateInputUtc(startDate);
    const endAt = parseDateInputUtc(endDate);
    if (!startAt || !endAt) {
      setFormError('Select valid start and end dates.');
      return;
    }
    if (endAt <= startAt) {
      setFormError('Campaign end date must be after the start date.');
      return;
    }

    if (!reviewingCost) {
      setReviewingCost(true);
      return;
    }

    setIsCreating(true);
    try {
      const res = await vendorApi.createCampaign(id, {
        name: trimmedName,
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        dailyBudgetMinor,
        totalBudgetMinor,
      });
      const created =
        res && typeof res === 'object' && 'data' in res
          ? (res as { data?: CampaignItem }).data
          : undefined;
      const returnedStatus = String(created?.status || 'draft').toLowerCase();

      setName('');
      setReviewingCost(false);
      setShowForm(false);
      setFormError(null);
      if (returnedStatus === 'active') {
        showToast.success('Campaign Active', 'Promoted placement is now active.');
      } else if (returnedStatus === 'draft') {
        showToast.success(
          'Campaign Draft Saved',
          'Campaign created as draft and is not live until approved.',
        );
      } else {
        showToast.success(
          'Campaign Created',
          `Campaign saved with status: ${returnedStatus.replace(/_/g, ' ')}.`,
        );
      }
      await reloadCampaigns();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to create campaign.';
      setFormError(message);
      showToast.error('Create Failed', message);
    } finally {
      setIsCreating(false);
    }
  };

  const handleToggleStatus = async (campaignId: string, nextStatus: CampaignActionTarget) => {
    setActionError(null);
    setUpdatingCampaignId(campaignId);
    try {
      await vendorApi.updateCampaignStatus(campaignId, nextStatus);
      showToast.success(
        'Updated',
        `Campaign status updated to ${nextStatus.replace(/_/g, ' ')}.`,
      );
      await reloadCampaigns();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Could not update campaign status.';
      setActionError(message);
      showToast.error('Update Failed', message);
    } finally {
      setUpdatingCampaignId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Growth"
        title="Advertising & Promoted Placements"
        subtitle="Target active traveler search sessions, itinerary recommendations, and destination guides."
        backLabel="Businesses"
        onBack={() => router.push('/vendor')}
        actions={
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              setFormError(null);
              setShowForm(!showForm);
            }}
            className="gap-1.5 text-xs font-semibold"
          >
            <span>{showForm ? 'Close Form' : '+ New Ad Campaign'}</span>
          </Button>
        }
      />

      <BusinessNavTabs businessId={id} activeTab="campaigns" />

      {actionError ? (
        <p
          role="alert"
          className="rounded-lg border border-feedback-error bg-feedback-error px-3 py-2 text-xs text-error"
        >
          {actionError}
        </p>
      ) : null}

      {showForm && (
        <Card className="border-default shadow-md">
          <CardHeader>
            <CardTitle className="text-lg">Create Discovery Campaign Draft</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateCampaign} noValidate className="space-y-4">
              {formError ? (
                <p
                  role="alert"
                  className="rounded-lg border border-feedback-error bg-feedback-error px-3 py-2 text-xs text-error"
                >
                  {formError}
                </p>
              ) : null}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Input
                  id="campaign-name"
                  label="Campaign Name"
                  placeholder="e.g. Peak Weekend Reach"
                  value={name}
                  onChangeText={(value) => {
                    setName(value);
                    setReviewingCost(false);
                    if (formError) setFormError(null);
                  }}
                  required
                />
                <Input
                  id="campaign-daily-budget"
                  label={`Daily Budget (${currency})`}
                  type="number"
                  min="1"
                  step="0.01"
                  value={dailyBudget}
                  onChangeText={(value) => {
                    setDailyBudget(value);
                    setReviewingCost(false);
                    if (formError) setFormError(null);
                  }}
                  required
                />
                <Input
                  id="campaign-total-budget"
                  label={`Total Budget Cap (${currency})`}
                  type="number"
                  min="1"
                  step="0.01"
                  value={totalBudget}
                  onChangeText={(value) => {
                    setTotalBudget(value);
                    setReviewingCost(false);
                    if (formError) setFormError(null);
                  }}
                  required
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    id="campaign-start-date"
                    label="Start Date"
                    type="date"
                    value={startDate}
                    onChangeText={(value) => {
                      setStartDate(value);
                      setReviewingCost(false);
                      if (formError) setFormError(null);
                    }}
                    required
                  />
                  <Input
                    id="campaign-end-date"
                    label="End Date"
                    type="date"
                    value={endDate}
                    onChangeText={(value) => {
                      setEndDate(value);
                      setReviewingCost(false);
                      if (formError) setFormError(null);
                    }}
                    required
                  />
                </div>
              </div>

              <div
                role="status"
                aria-label="Campaign cost estimate summary"
                className="space-y-1.5 rounded-xl border border-default bg-surface-muted p-3 text-xs"
              >
                <p className="font-semibold text-primary">
                  Cost Preview (Estimate)
                </p>
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 text-secondary">
                  <span>
                    Schedule: <strong className="text-primary">{startDate}</strong> to{' '}
                    <strong className="text-primary">{endDate}</strong>
                    {costPreview.durationDays > 0 ? ` (${costPreview.durationDays}d)` : ''}
                  </span>
                  <span>
                    Currency: <strong className="text-primary">{currency}</strong>
                  </span>
                  <span>
                    Daily Limit:{' '}
                    <strong className="text-primary">
                      {costPreview.dailyMinor !== null
                        ? formatMinorCurrency(costPreview.dailyMinor, currency)
                        : '—'}
                    </strong>
                  </span>
                  <span>
                    Total Cap:{' '}
                    <strong className="text-primary">
                      {costPreview.totalMinor !== null
                        ? formatMinorCurrency(costPreview.totalMinor, currency)
                        : '—'}
                    </strong>
                  </span>
                </div>
                <p className="pt-1 text-primary">
                  Projected Maximum Charge (Estimate):{' '}
                  <strong>
                    {costPreview.maxChargeMinor !== null
                      ? formatMinorCurrency(costPreview.maxChargeMinor, currency)
                      : 'Complete valid dates and budgets'}
                  </strong>
                </p>
                <p className="text-secondary">
                  Estimate assumes daily limit × schedule length, capped at total budget. Actual billing occurs only after review and approval.
                </p>
              </div>

              <p className="text-xs text-secondary">
                New campaigns are created as drafts and do not go live until reviewed and approved.
              </p>

              <div className="flex flex-wrap justify-end gap-2">
                {reviewingCost ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isCreating}
                    onClick={() => setReviewingCost(false)}
                  >
                    Edit Details
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setFormError(null);
                    setReviewingCost(false);
                    setShowForm(false);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={isCreating}>
                  {isCreating
                    ? 'Creating...'
                    : reviewingCost
                      ? 'Confirm & Create Draft'
                      : 'Review Cost Summary'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <Card className="h-48 animate-pulse bg-surface-muted" />
      ) : loadError ? (
        <RetryErrorState
          title="Could not load campaigns"
          message={loadError}
          onRetry={() => void reloadCampaigns()}
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campaign Name</TableHead>
                <TableHead>Daily Budget</TableHead>
                <TableHead>Impressions</TableHead>
                <TableHead>Clicks</TableHead>
                <TableHead>Conversions</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {campaigns.map((camp) => {
                const budgetMinor = Number(
                  camp.dailyBudgetMinor ?? camp.budgetMinor ?? 0,
                );
                const totalCapMinor =
                  camp.totalBudgetMinor !== undefined
                    ? Number(camp.totalBudgetMinor)
                    : null;
                const curr = camp.currency || currency;
                const action = getCampaignAction(camp.status);
                return (
                  <TableRow key={camp.id}>
                    <TableCell>
                      <div className="text-sm font-bold text-primary">
                        {camp.name || camp.title || 'Targeted Promo'}
                      </div>
                      <div className="font-mono text-xs text-muted">ID: {camp.id}</div>
                    </TableCell>

                    <TableCell className="text-xs font-bold tabular-nums">
                      <div>{formatMinorCurrency(budgetMinor, curr)} / day</div>
                      {totalCapMinor !== null && Number.isFinite(totalCapMinor) ? (
                        <div className="font-normal text-muted">
                          Cap: {formatMinorCurrency(totalCapMinor, curr)}
                        </div>
                      ) : null}
                    </TableCell>

                    <TableCell className="font-mono text-xs tabular-nums">
                      {Number(camp.impressions ?? 0).toLocaleString()}
                    </TableCell>

                    <TableCell className="font-mono text-xs tabular-nums">
                      {Number(camp.clicks ?? 0).toLocaleString()}
                    </TableCell>

                    <TableCell className="font-mono text-xs font-bold text-success tabular-nums">
                      {Number(camp.conversions ?? 0).toLocaleString()}
                    </TableCell>

                    <TableCell>
                      <Badge
                        variant={getCampaignBadgeVariant(camp.status)}
                        className="text-xs"
                      >
                        {camp.status}
                      </Badge>
                    </TableCell>

                    <TableCell className="text-right">
                      {action ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={updatingCampaignId === camp.id}
                          onClick={() => handleToggleStatus(camp.id, action.target)}
                          className="text-xs"
                        >
                          {action.label}
                        </Button>
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}

              {campaigns.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-12 text-center text-xs text-secondary">
                    No campaigns launched yet. Start a promoted placement to boost visibility in Discover.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
