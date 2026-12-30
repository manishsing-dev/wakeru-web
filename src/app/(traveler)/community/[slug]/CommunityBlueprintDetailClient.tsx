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
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';
import { WorkspaceHeaderPattern } from '@/design-system/components/WorkspaceHeaderPattern';
import { TemplateCover, templateBudgetLabel, templateDestination, templateFacts, templateTierLabel } from '../TemplateCard';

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
      <div className="w-full min-w-0 space-y-4">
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
  const facts = templateFacts(blueprint);
  const tier = templateTierLabel(blueprint.budgetTier);
  const totalBudget = templateBudgetLabel(blueprint.estimatedTotalMinor, blueprint.currency);
  const perPersonBudget = templateBudgetLabel(blueprint.estimatedPerPersonMinor, blueprint.currency);
  const destination = templateDestination(blueprint);
  const tags = Array.isArray(blueprint.tags) ? blueprint.tags.filter(tag => typeof tag === 'string' && tag.trim()) : [];
  const formatLabel = (value?: string) => value?.toLowerCase().replaceAll('_', ' ') || '';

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
    <div className="w-full min-w-0 space-y-4" data-testid="community-template-detail">
      <Card variant="solid" padding="sm" className="flex flex-wrap items-center justify-between gap-3">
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
      </Card>

      {/* Compact, image-led overview. Readable on every wallpaper. */}
      <Card variant="solid" padding="sm" className="grid min-w-0 items-stretch gap-4 lg:grid-cols-[minmax(13rem,1fr)_minmax(0,2fr)]" data-testid="template-overview" data-workspace-pattern-header="">
        <WorkspaceHeaderPattern />
        <TemplateCover coverPhotoUrl={blueprint.coverPhotoUrl} title={destination || blueprint.title} className="min-h-[9rem] rounded-xl lg:min-h-[12rem]" />
        <div className="min-w-0 space-y-2.5 p-1 sm:p-2 [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-center gap-2">
            {tier && <Badge variant="info" size="sm">{tier}</Badge>}
            {typeof blueprint.cloneCount === 'number' && Number.isSafeInteger(blueprint.cloneCount) && blueprint.cloneCount >= 0 && (
              <Badge variant="neutral" size="sm">{blueprint.cloneCount} {blueprint.cloneCount === 1 ? 'copy' : 'copies'}</Badge>
            )}
            {blueprint.hasWakeruVendors === true && <Badge variant="success" size="sm">Wakeru partners</Badge>}
          </div>
          <Typography variant="h1" weight="bold" color="textPrimary">{blueprint.title}</Typography>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-secondary">
            {destination && <><AppIcon name="map-pin" size={14} />{destination}</>}
            {blueprint.creatorSnapshot?.displayName && <span>· Curated by {blueprint.creatorSnapshot.displayName}</span>}
          </p>
          {blueprint.summary && <Typography variant="bodySm" color="textPrimary">{blueprint.summary}</Typography>}
          {facts.length > 0 && (
            <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2 border-t border-subtle pt-3">
              {facts.map(fact => <div key={fact.label} className="flex min-w-0 items-center gap-2 rounded-lg bg-surface-sunken p-2">
                <AppIcon name={fact.icon} size={17} />
                <div><dt className="text-[11px] text-secondary">{fact.label}</dt><dd className="text-sm font-semibold text-primary">{fact.value}</dd></div>
              </div>)}
            </dl>
          )}
          {tags.length > 0 && <div className="flex flex-wrap gap-1.5" aria-label="Template tags">{tags.map((tag, index) => <span key={index} className="rounded-md bg-surface-sunken px-2 py-1 text-xs text-secondary">{tag}</span>)}</div>}
        </div>
      </Card>

      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {/* Budget appears first on mobile, and beside the itinerary on widescreen. */}
        <aside className="min-w-0 space-y-3 xl:col-start-2 xl:row-start-1" aria-label="Template budget">
          <Card variant="solid" padding="md" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Typography variant="h3" weight="bold" color="textPrimary">Budget Breakdown</Typography>
              <AppIcon name="wallet" size={18} />
            </div>
            <div className="space-y-2 rounded-xl bg-surface-sunken p-3" data-testid="template-budget-summary">
              <p className="text-xs text-secondary">Estimated total for template group</p>
              <p className="text-xl font-bold tabular-nums text-primary">{totalBudget || 'Budget not provided'}</p>
              {perPersonBudget && <p className="text-xs text-secondary">Estimated per traveler <strong className="text-primary">{perPersonBudget}</strong></p>}
            </div>
            {benchmarks.length > 0 ? (
              <dl className="divide-y divide-subtle">
                {benchmarks.map((bm, idx) => <div key={idx} className="space-y-1 py-2.5 [overflow-wrap:anywhere]">
                  <dt className="text-sm font-medium text-primary">{bm.label}</dt>
                  <dd className="flex flex-wrap items-baseline justify-between gap-1.5">
                    <span className="text-xs capitalize text-secondary">{formatLabel(bm.costBasis)}</span>
                    <span className="font-semibold tabular-nums text-primary">{templateBudgetLabel(bm.estimatedMinor, blueprint.currency, true) || 'Not provided'}</span>
                  </dd>
                  {bm.notes && <p className="text-xs text-secondary">{bm.notes}</p>}
                </div>)}
              </dl>
            ) : <p className="text-xs text-secondary">No category breakdown was supplied.</p>}
            <p className="border-t border-subtle pt-2 text-xs leading-relaxed text-secondary">Template estimates are for planning, not live quotes. Your copy can use a different group size and currency.</p>
          </Card>
        </aside>
        <section className="min-w-0 space-y-3 xl:col-start-1 xl:row-start-1" aria-label="Day-by-day itinerary">
          <Card variant="solid" padding="sm" className="flex flex-wrap items-center justify-between gap-2">
            <Typography variant="h3" weight="bold" color="textPrimary">Day-by-Day Itinerary</Typography>
            {days.length > 0 && <Badge variant="neutral" size="sm">{days.length} planned {days.length === 1 ? 'day' : 'days'}</Badge>}
          </Card>
          {days.length === 0 ? (
            <Card variant="solid" padding="md"><Typography variant="bodySm" color="textSecondary">No detailed stops were supplied for this template.</Typography></Card>
          ) : days.map((day) => (
            <Card key={day.dayNumber} variant="solid" padding="md" className="min-w-0 space-y-3">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <Typography variant="h3" weight="bold" color="textPrimary" className="min-w-0 [overflow-wrap:anywhere]">{formatItineraryDay(day.dayNumber, day.title)}</Typography>
                <Badge variant="default" size="sm">{day.stops.length} {day.stops.length === 1 ? 'stop' : 'stops'}</Badge>
              </div>
              {day.summary && <Typography variant="bodySm" color="textSecondary">{day.summary}</Typography>}
              {day.stops.length > 0 && <ol className="space-y-2">
                {day.stops.map((stop, index) => (
                  <li key={stop.stopOrder} className="flex min-w-0 items-start gap-2.5 rounded-xl border border-subtle bg-surface-sunken p-3">
                    <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full border border-subtle bg-surface-raised text-xs font-semibold text-primary">{index + 1}</span>
                    <div className="min-w-0 flex-1 space-y-2 [overflow-wrap:anywhere]">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Typography variant="body" weight="semibold" color="textPrimary">{stop.title}</Typography>
                          <p className="text-xs capitalize text-secondary">{[formatLabel(stop.category), formatLabel(stop.timeWindow), stop.startTimeLabel, typeof stop.durationMinutes === 'number' && Number.isFinite(stop.durationMinutes) && stop.durationMinutes > 0 ? stop.durationMinutes + ' min' : ''].filter(Boolean).join(' · ')}</p>
                          {stop.location?.name && <p className="mt-1 flex items-start gap-1 text-xs text-secondary"><AppIcon name="map-pin" size={13} />{stop.location.name}</p>}
                        </div>
                        <div className="min-w-0 text-left sm:text-right">
                          <p className="text-sm font-semibold tabular-nums text-primary">{templateBudgetLabel(stop.estimatedCostMinor, blueprint.currency, true) || 'Not provided'}</p>
                          <p className="text-[11px] capitalize text-secondary">Estimate · {formatLabel(stop.costBasis)}</p>
                        </div>
                      </div>
                      {stop.creatorTip && <p className="rounded-lg border border-subtle bg-surface-raised p-2 text-xs leading-relaxed text-secondary"><strong className="text-primary">Creator tip:</strong> {stop.creatorTip}</p>}
                      {stop.vendorRef?.isWakeruPartner && stop.vendorRef.businessId && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-subtle bg-surface-raised px-3 py-2">
                          <div className="min-w-0">
                            <Typography variant="caption" weight="bold" color="textPrimary">Wakeru Partner · {stop.vendorRef.businessNameSnapshot || stop.vendorRef.serviceTitleSnapshot}</Typography>
                            {typeof stop.vendorRef.currentPriceMinor === 'number' && <Typography variant="caption" color="textSecondary">Reference price · {formatCurrency(stop.vendorRef.currentPriceMinor / 100, stop.vendorRef.currency || blueprint.currency || 'INR')}</Typography>}
                          </div>
                          <Button size="sm" variant="outline" onClick={() => router.push(`/discover/business/${stop.vendorRef?.businessId}`)}>View Partner</Button>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ol>}
            </Card>
          ))}
        </section>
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
