'use client';

import React, { useState } from 'react';
import { communityApi, type TemplatePreview } from '@/api/community';
import { useRouter } from 'next/navigation';
import {
  useBlueprintDetail,
  useCloneBlueprint,
  useDeleteBlueprint,
  useUpdateBlueprintVisibility,
} from '@/hooks/useCommunity';
import { useAuth } from '@/features/auth/AuthContext';
import { formatCurrency } from '@/lib/formatters';
import { formatItineraryDay } from '@/lib/communityTemplateLabels';
import { shareContent } from '@/lib/share';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { BlueprintDay, BlueprintBudgetBenchmark } from '@/types/community.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';

export function CommunityBlueprintDetailClient({ slug }: { slug: string }) {
  const router = useRouter();
  const { user } = useAuth();
  const { data: blueprint, isLoading, isError, refetch } = useBlueprintDetail(slug);
  const cloneMutation = useCloneBlueprint(slug);
  const visibilityMutation = useUpdateBlueprintVisibility(slug);
  const deleteMutation = useDeleteBlueprint(slug);

  const [cloneModalOpen, setCloneModalOpen] = useState(false);
  const [review, setReview] = useState<TemplatePreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [groupSize, setGroupSize] = useState('');
  const [currency, setCurrency] = useState('');
  const [includeItinerary, setIncludeItinerary] = useState(true);
  const [includeBudgetBenchmarks, setIncludeBudgetBenchmarks] = useState(true);
  const [cloneTitle, setCloneTitle] = useState('');
  const [cloneStartDate, setCloneStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const copyAttempt = React.useRef<{ body: string; key: string } | null>(null);
  const opened = React.useRef(false);
  React.useEffect(() => {
    if (blueprint && !opened.current && new URLSearchParams(window.location.search).get('use') === '1') {
      opened.current = true;
      setCloneTitle(blueprint.title);
      setCloneModalOpen(true);
    }
  }, [blueprint]);

  if (isLoading && !blueprint) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <Skeleton height={48} />
        <Skeleton height={200} />
        <Skeleton height={260} />
      </div>
    );
  }

  if (isError) {
    return (
      <RetryErrorState
        title="Unable to Load Community Blueprint"
        message="Could not fetch this itinerary from the server."
        onRetry={() => void refetch()}
      />
    );
  }

  if (!blueprint) {
    return (
      <Card variant="outlined" padding="lg">
        <EmptyState
          icon="map"
          title="Template not found"
          description="This community itinerary is unavailable or private."
          actionLabel="Community Feed"
          onAction={() => router.push('/community')}
        />
      </Card>
    );
  }

  const extended = blueprint as typeof blueprint & {
    days?: BlueprintDay[];
    budgetBenchmarks?: BlueprintBudgetBenchmark[];
    estimatedTotalMinor?: number;
  };
  const days = extended.days || [];
  const benchmarks = extended.budgetBenchmarks || [];

  const handleOpenClone = () => {
    setReview(null);
    setCloneTitle(blueprint.title);
    setCloneModalOpen(true);
  };

  const handleClone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cloneMutation.isPending) return;
    const payload = {
      tripTitle: cloneTitle.trim() || blueprint.title,
      startDate: cloneStartDate,
      groupSize: Number(groupSize || blueprint.recommendedGroupSize || 1),
      targetCurrency: currency || blueprint.currency,
      includeBudgetExpenses: false,
      includeItinerary,
      includeBudgetBenchmarks,
    };
    if (checking) return;
    if (!review) {
      setChecking(true);
      try {
        const { data } = await communityApi.previewCopy(slug, payload);
        if (!data?.previewId || data.expenseCount !== 0) throw new Error('Check the copy details again.');
        setReview(data);
      } catch (error) {
        showToast.error('Could not preview trip', error instanceof Error ? error.message : 'Please try again.');
      } finally {
        setChecking(false);
      }
      return;
    }
    const body = JSON.stringify([slug, payload, review.previewId]);
    if (copyAttempt.current?.body !== body) copyAttempt.current = { body, key: crypto.randomUUID() };
    cloneMutation.mutate(
      { ...payload, previewId: review.previewId, idempotencyKey: copyAttempt.current.key },
      {
        onSuccess: (res) => {
          setReview(null);
          copyAttempt.current = null;
          setCloneModalOpen(false);
          showToast.success('Trip created', 'Itinerary copied into your trips!');
          if (res?.trip?._id) {
            router.push(`/trips/${res.trip._id}`);
          } else {
            router.push('/trips');
          }
        },
        onError: (err: unknown) => {
          showToast.error(
            'Could not create trip',
            err instanceof Error ? err.message : 'Unable to use this template.',
          );
        },
      },
    );
  };

  const isOwner = Boolean(
    user &&
      [user._id, user.id, user.firebaseUid]
        .filter((v): v is string => Boolean(v))
        .some((uid) => uid === blueprint.creatorUserId),
  );

  const handleToggleVisibility = () => {
    const next =
      blueprint.visibility === 'PUBLIC_COMMUNITY' ? 'PRIVATE_LINK' : 'PUBLIC_COMMUNITY';
    visibilityMutation.mutate(next, {
      onSuccess: () => {
        showToast.success(
          'Visibility Updated',
          next === 'PUBLIC_COMMUNITY' ? 'Published to public feed.' : 'Set to private link only.',
        );
      },
      onError: (err) => showToast.fromError(err, 'Visibility Update Failed'),
    });
  };

  const handleDeleteBlueprint = () => {
    showConfirmDialog({
      title: 'Delete Community Blueprint?',
      message: 'This removes the shared blueprint permanently while leaving your trip untouched.',
      confirmLabel: 'Delete Blueprint',
      destructive: true,
      onConfirm: () => {
        deleteMutation.mutate(undefined, {
          onSuccess: () => {
            showToast.success('Deleted', 'Blueprint deleted.');
            router.push('/community');
          },
          onError: (err) => showToast.fromError(err, 'Delete Failed'),
        });
      },
    });
  };

  const handleShareBlueprint = async () => {
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/blueprint/${encodeURIComponent(blueprint.slug)}`
        : undefined;
    const res = await shareContent({
      title: blueprint.title,
      text: `Check out "${blueprint.title}" on Wakeru:`,
      url,
    });
    if (res.copied) {
      showToast.success('Link Copied', 'Blueprint share link copied.');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.back()}
          leftIcon={<AppIcon name="arrow-left" size={18} />}
        >
          Community Plans
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleShareBlueprint()}
            leftIcon={<AppIcon name="share-2" size={15} />}
          >
            Share Link
          </Button>
          {isOwner ? (
            <>
              <Button
                variant="outline"
                size="sm"
                loading={visibilityMutation.isPending}
                onClick={handleToggleVisibility}
              >
                {blueprint.visibility === 'PUBLIC_COMMUNITY'
                  ? 'Switch to Private Link'
                  : 'Publish to Community'}
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={deleteMutation.isPending}
                onClick={handleDeleteBlueprint}
                leftIcon={<AppIcon name="trash-2" size={15} />}
              >
                Delete
              </Button>
            </>
          ) : null}
          <Button
            variant="primary"
            size="sm"
            onClick={handleOpenClone}
            leftIcon={<AppIcon name="copy" size={16} />}
          >
            Use Template
          </Button>
        </div>
      </div>

      {/* Hero */}
      {blueprint.coverPhotoUrl && (
        <div
          className="h-56 w-full overflow-hidden rounded-2xl border"
          style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={blueprint.coverPhotoUrl}
            alt={blueprint.title}
            className="h-full w-full object-cover"
          />
        </div>
      )}
      <GlassCard variant="prominent" padding="lg">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info" size="sm">
              {blueprint.durationDays} Days
            </Badge>
            <Badge variant="default" size="sm">
              {blueprint.budgetTier}
            </Badge>
            <Badge variant="default" size="sm">
              {blueprint.recommendedGroupSize} travelers
            </Badge>
            {typeof blueprint.cloneCount === 'number' && (
              <Badge variant="neutral" size="sm">
                {blueprint.cloneCount} clones
              </Badge>
            )}
          </div>
          <Typography variant="h1" weight="bold" color="textPrimary">
            {blueprint.title}
          </Typography>
          <Typography variant="caption" color="textSecondary">
            {blueprint.destinationCity}, {blueprint.destinationCountry} · Curated by{' '}
            {blueprint.creatorSnapshot?.displayName || 'Traveler'}
          </Typography>
          <Typography variant="body" color="textPrimary">
            {blueprint.summary}
          </Typography>
        </div>
      </GlassCard>

      {/* Budget Benchmarks */}
      {benchmarks.length > 0 && (
        <Card variant="outlined" padding="md" className="space-y-3">
          <Typography variant="h3" weight="bold" color="textPrimary">
            Budget Breakdown
          </Typography>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 tabular-nums">
            {benchmarks.map((bm, idx) => (
              <div
                key={idx}
                className="rounded-xl border p-3"
                style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
              >
                <Typography variant="caption" color="textSecondary">
                  {bm.label} ({bm.costBasis.replace('_', ' ')})
                </Typography>
                <Typography variant="h3" weight="bold" color="textPrimary" className="mt-1">
                  {formatCurrency(bm.estimatedMinor / 100, blueprint.currency || 'INR')}
                </Typography>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Day-by-Day Itinerary */}
      <div className="space-y-4">
        <Typography variant="h2" weight="bold" color="textPrimary">
          Day-by-Day Itinerary
        </Typography>
        {days.length === 0 ? (
          <Card variant="outlined" padding="md">
            <Typography variant="caption" color="textSecondary">
              Stops breakdown will populate automatically when cloned into your workspace.
            </Typography>
          </Card>
        ) : (
          days.map((day) => (
            <Card key={day.dayNumber} variant="outlined" padding="md" className="space-y-3">
              <div className="flex items-center justify-between">
                <Typography variant="h3" weight="bold" color="textPrimary">
                  {formatItineraryDay(day.dayNumber, day.title)}
                </Typography>
                <Badge variant="default" size="sm">
                  {day.stops.length} stops
                </Badge>
              </div>
              {day.summary && (
                <Typography variant="body" color="textSecondary">
                  {day.summary}
                </Typography>
              )}
              <div className="space-y-2">
                {day.stops.map((stop) => (
                  <div
                    key={stop.stopOrder}
                    className="space-y-2 rounded-xl border p-3"
                    style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <Typography variant="body" weight="semibold" color="textPrimary">
                          {stop.title}
                        </Typography>
                        <Typography variant="caption" color="textSecondary">
                          {stop.category} · {stop.timeWindow}
                          {stop.location?.name ? ` · ${stop.location.name}` : ''}
                        </Typography>
                      </div>
                      <Typography variant="body" weight="bold" color="textPrimary" className="tabular-nums">
                        {formatCurrency(stop.estimatedCostMinor / 100, blueprint.currency || 'INR')}
                      </Typography>
                    </div>
                    {stop.creatorTip && (
                      <Typography variant="caption" color="textSecondary">
                        Tip: {stop.creatorTip}
                      </Typography>
                    )}
                    {stop.vendorRef?.isWakeruPartner && stop.vendorRef.businessId && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2" style={{ borderColor: 'var(--token-semantic-colors-border-light)', backgroundColor: 'var(--token-semantic-colors-surface-muted)' }}>
                        <div>
                          <Typography variant="caption" weight="bold" color="textPrimary">
                            Wakeru Partner · {stop.vendorRef.businessNameSnapshot || stop.vendorRef.serviceTitleSnapshot}
                          </Typography>
                          {typeof stop.vendorRef.currentPriceMinor === 'number' && (
                            <Typography variant="caption" color="textSecondary">
                              {' '}· {formatCurrency(stop.vendorRef.currentPriceMinor / 100, stop.vendorRef.currency || blueprint.currency || 'INR')}
                            </Typography>
                          )}
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            router.push(`/discover/business/${stop.vendorRef?.businessId}`)
                          }
                        >
                          View Partner
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          ))
        )}
      </div>

      {/* Clone Modal */}
      <Modal
        isOpen={cloneModalOpen}
        onClose={() => setCloneModalOpen(false)}
        title="Use this template"
        description="Create an editable trip. The original template stays unchanged."
      >
        <form onSubmit={handleClone} className="space-y-4">
          <fieldset className="space-y-4" disabled={checking || cloneMutation.isPending} onChange={() => setReview(null)}>
          <Input
            label="Trip Title"
            value={cloneTitle}
            onChangeText={value => { setCloneTitle(value); setReview(null); }}
          />
          <Input
            label="Start Date"
            required
            type="date"
            value={cloneStartDate}
            onChangeText={value => { setCloneStartDate(value); setReview(null); }}
          />
          <label className="block text-sm">Travelers
            <input required type="number" min="1" max="50" className="mt-1 block min-h-11 w-full rounded-xl border bg-transparent px-3"
              value={groupSize || String(blueprint.recommendedGroupSize || 1)} onChange={e => setGroupSize(e.target.value)} />
          </label>
          <label className="block text-sm">Base currency
            <select required value={currency || blueprint.currency} onChange={e => setCurrency(e.target.value)}
              className="mt-1 block min-h-11 w-full rounded-xl border bg-transparent px-3">
              {Array.from(new Set([blueprint.currency, 'INR', 'USD', 'EUR', 'GBP', 'JPY', 'KWD'])).filter(Boolean).map(code =>
                <option key={code} value={code}>{code}</option>)}
            </select>
          </label>
          <div className="space-y-2 rounded-xl border p-3 text-sm" style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}>
            <p className="font-medium">Sections to copy</p>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeItinerary}
                onChange={e => { setIncludeItinerary(e.target.checked); setReview(null); }}
              />
              <span>Day-by-day itinerary and planned stops</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeBudgetBenchmarks}
                onChange={e => { setIncludeBudgetBenchmarks(e.target.checked); setReview(null); }}
              />
              <span>Estimated category budgets (no expenses created)</span>
            </label>
          </div>
          </fieldset>
          {review && <div role="status" className="rounded-xl border p-3 text-sm">
            <p>{review.dayCount} itinerary days · {review.activityCount} activities</p>
            <p>{review.totalBudget > 0 ? 'Estimated total · ' + review.currency + ' ' + formatCurrency(review.totalBudget, review.currency) : 'Budget not provided'}</p>
            <p>Plan limits checked. No expenses, reservations or invitations will be created.</p>
          </div>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCloneModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={checking || cloneMutation.isPending}>
              {review ? 'Create My Trip' : 'Review copy'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
