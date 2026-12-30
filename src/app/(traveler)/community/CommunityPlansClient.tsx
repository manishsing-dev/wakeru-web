'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useCommunityBlueprints,
  useDeleteBlueprint,
  useMyCommunityBlueprints,
  useUpdateBlueprintVisibility,
} from '@/hooks/useCommunity';
import { useDebounce } from '@/hooks/useDebounce';
import { formatTemplateCount } from '@/lib/communityTemplateLabels';
import { useRegionStore } from '@/stores/region.store';
import { TemplateCard } from './TemplateCard';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { CommunityBlueprint, CommunityFeedFilters } from '@/types/community.types';
import { FilterBar } from '@/design-system/components/FilterBar';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { ScrollableTabs, SegmentedTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';
import { WorkspaceHeaderPattern } from '@/design-system/components/WorkspaceHeaderPattern';

type FeedFilterKey =
  | 'all'
  | 'weekend'
  | 'mid_trip'
  | 'budget'
  | 'standard'
  | 'luxury'
  | 'partners';

const FEED_FILTERS: Array<{ key: FeedFilterKey; label: string }> = [
  { key: 'all', label: 'All templates' },
  { key: 'weekend', label: 'Weekend 2-3D' },
  { key: 'mid_trip', label: '4-5 Days' },
  { key: 'budget', label: 'Budget' },
  { key: 'standard', label: 'Standard' },
  { key: 'luxury', label: 'Luxury' },
  { key: 'partners', label: 'With partners' },
];

function MyBlueprintCard({
  bp,
  onInspect,
}: {
  bp: CommunityBlueprint;
  onInspect: () => void;
}) {
  const toggleVisibility = useUpdateBlueprintVisibility(bp.slug);
  const deleteBlueprint = useDeleteBlueprint(bp.slug);
  const nextVisibility =
    bp.visibility === 'PUBLIC_COMMUNITY' ? 'PRIVATE_LINK' : 'PUBLIC_COMMUNITY';

  const handleToggleVisibility = () => {
    toggleVisibility.mutate(nextVisibility, {
      onSuccess: () => {
        showToast.success(
          'Visibility Updated',
          nextVisibility === 'PUBLIC_COMMUNITY'
            ? 'Template is now visible in Community Feed.'
            : 'Template switched to Private Link only.',
        );
      },
      onError: (err) => {
        showToast.fromError(err, 'Visibility Update Failed');
      },
    });
  };

  const handleDelete = () => {
    showConfirmDialog({
      title: 'Delete Template?',
      message: `Remove "${bp.title}" from Community Templates? Your original trip will remain intact.`,
      confirmLabel: 'Delete Template',
      destructive: true,
      onConfirm: () => {
        deleteBlueprint.mutate(undefined, {
          onSuccess: () => {
            showToast.success('Deleted', 'Community blueprint removed.');
          },
          onError: (err) => {
            showToast.fromError(err, 'Delete Failed');
          },
        });
      },
    });
  };

  return (
    <Card variant="solid" padding="md" className="flex max-w-[20rem] flex-col justify-between gap-3">
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="info" size="sm">
              {bp.durationDays}D
            </Badge>
            <Badge
              variant={bp.visibility === 'PUBLIC_COMMUNITY' ? 'success' : 'neutral'}
              size="sm"
            >
              {bp.visibility === 'PUBLIC_COMMUNITY' ? 'Public' : 'Private Link'}
            </Badge>
          </div>
          <Badge variant="default" size="sm">
            {bp.cloneCount} clones
          </Badge>
        </div>

        <Typography variant="h3" weight="bold" color="textPrimary">
          {bp.title}
        </Typography>

        <Typography variant="caption" color="textSecondary">
          {bp.destinationCity}, {bp.destinationCountry}
        </Typography>

        <Typography variant="body" color="textSecondary" className="line-clamp-2">
          {bp.summary}
        </Typography>
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
        style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            loading={toggleVisibility.isPending}
            onClick={handleToggleVisibility}
          >
            {bp.visibility === 'PUBLIC_COMMUNITY' ? 'Make Private' : 'Publish Publicly'}
          </Button>
          <Button
            variant="danger"
            size="sm"
            loading={deleteBlueprint.isPending}
            onClick={handleDelete}
            leftIcon={<AppIcon name="trash-2" size={14} />}
          >
            Delete
          </Button>
        </div>
        <Button variant="primary" size="sm" onClick={onInspect}>
          Preview
        </Button>
      </div>
    </Card>
  );
}

export function CommunityPlansClient() {
  const language = useRegionStore(state => state.language);
  const router = useRouter();
  const [scope, setScope] = useState<'explore' | 'mine'>('explore');
  const [searchText, setSearchText] = useState('');
  const [styleTag, setStyleTag] = useState('');
  const [activeFilter, setActiveFilter] = useState<FeedFilterKey>('all');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<'popular' | 'newest'>('newest');
  const debouncedSearch = useDebounce(searchText, 300);
  const debouncedTag = useDebounce(styleTag, 300);

  const queryFilters = useMemo<CommunityFeedFilters>(() => {
    const f: CommunityFeedFilters = { page, sort, limit: 12, view: 'summary' };
    if (debouncedSearch.trim()) f.q = debouncedSearch.trim();
    if (debouncedTag.trim()) f.tag = debouncedTag.trim().slice(0, 32);
    if (activeFilter === 'weekend') {
      f.minDays = 2;
      f.maxDays = 3;
    } else if (activeFilter === 'mid_trip') {
      f.minDays = 4;
      f.maxDays = 5;
    } else if (activeFilter === 'budget') {
      f.budgetTier = 'BUDGET';
    } else if (activeFilter === 'standard') {
      f.budgetTier = 'STANDARD';
    } else if (activeFilter === 'luxury') {
      f.budgetTier = 'LUXURY';
    } else if (activeFilter === 'partners') {
      f.hasWakeruVendors = true;
    }
    return f;
  }, [debouncedSearch, debouncedTag, activeFilter, page, sort]);

  const { data, isLoading, isError, refetch } = useCommunityBlueprints(queryFilters);
  const myQuery = useMyCommunityBlueprints();
  const blueprints = data?.blueprints || [];
  const myBlueprints = myQuery.data || [];

  const pages = data?.pagination?.totalPages || 1;
  const hasCached = Boolean(data);
  const hasFilters = Boolean(searchText.trim() || styleTag.trim() || activeFilter !== 'all');

  return (
    <div className="w-full min-w-0 space-y-4" data-testid="community-marketplace">
      <Card variant="solid" padding="md" data-workspace-pattern-header="" className="flex flex-wrap items-center justify-between gap-3">
        <WorkspaceHeaderPattern />
        <div className="min-w-0">
          <Typography variant="h1" weight="bold" color="textPrimary">
            Explore trip templates
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Start with a ready-made itinerary and customize it for your own trip.
          </Typography>
        </div>

        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          <SegmentedTabs<'explore' | 'mine'>
            tabs={[
              { key: 'explore', label: 'Explore Templates' },
              { key: 'mine', label: `My Templates (${myBlueprints.length})` },
            ]}
            activeKey={scope}
            onChange={setScope}
            size="sm"
            compact
            className="!w-fit"
          />
          <Button
            variant="primary"
            size="sm"
            onClick={() => router.push('/trips/create')}
            leftIcon={<AppIcon name="plus" size={16} />}
          >
            Create from Scratch
          </Button>
        </div>
      </Card>

      {scope === 'mine' ? (
        myQuery.isLoading ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] items-start gap-3">
            <Skeleton height={340} />
            <Skeleton height={340} />
          </div>
        ) : myQuery.isError ? (
          <RetryErrorState
            title="Unable to Load Your Templates"
            message="Could not fetch blueprints published from your trips."
            onRetry={() => void myQuery.refetch()}
          />
        ) : myBlueprints.length === 0 ? (
          <Card variant="outlined" padding="lg">
            <EmptyState
              icon="map"
              title="No Published Templates Yet"
              description="Open any of your trips and publish it from Trip Settings to share with travelers or keep as a private template."
              actionLabel="Go to My Trips"
              onAction={() => router.push('/trips')}
            />
          </Card>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] items-start gap-3">
            {myBlueprints.map((bp) => (
              <MyBlueprintCard
                key={bp.slug}
                bp={bp}
                onInspect={() => router.push(`/community/${bp.slug}`)}
              />
            ))}
          </div>
        )
      ) : (
        <>
          <Card variant="solid" padding="sm" className="space-y-2">
            <FilterBar
              searchValue={searchText}
              onSearchChange={value => { setSearchText(value.slice(0, 100)); setPage(1); }}
              searchPlaceholder="Search destinations or themes"
              activeFilterCount={Number(Boolean(styleTag.trim())) + Number(activeFilter !== 'all')}
              onResetFilters={() => { setStyleTag(''); setActiveFilter('all'); setPage(1); }}
              trailing={
              <select aria-label="Sort templates" className="min-h-11 rounded-xl border border-default bg-surface-raised px-3 text-sm text-primary" value={sort}
                onChange={e => { setSort(e.target.value === 'popular' ? 'popular' : 'newest'); setPage(1); }}>
                <option value="newest">Newest first</option>
                <option value="popular">Most used</option>
              </select>
              }
            >
              <Input
                placeholder="Style tag (e.g. coastal, solo)"
                aria-label="Filter by traveler style tag"
                value={styleTag}
                onChangeText={value => { setStyleTag(value.slice(0, 32)); setPage(1); }}
              />
            <ScrollableTabs<FeedFilterKey>
              tabs={FEED_FILTERS}
              activeKey={activeFilter}
              onChange={value => { setActiveFilter(value); setPage(1); }}
            />
            </FilterBar>
              <span className="block text-xs font-medium text-secondary" aria-live="polite">{isLoading ? 'Finding templates…' : formatTemplateCount(data?.pagination?.total ?? blueprints.length, language)}</span>
          </Card>

          {isLoading && !hasCached ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] items-start gap-3">
              <Skeleton height={340} />
              <Skeleton height={340} />
              <Skeleton height={340} />
            </div>
          ) : isError && !data ? (
            <RetryErrorState
              title="Unable to Load Community Feed"
              message="Could not load community trip blueprints right now."
              onRetry={() => void refetch()}
            />
          ) : blueprints.length === 0 ? (
            <Card variant="outlined" padding="lg">
              <EmptyState
                icon="map"
                title="No matching templates"
                description="No public itineraries match your current search or filter."
                actionLabel={hasFilters ? 'Clear search and filters' : undefined}
                onAction={hasFilters ? () => {
                  setSearchText('');
                  setStyleTag('');
                  setActiveFilter('all');
                  setPage(1);
                } : undefined}
              />
            </Card>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] items-start gap-3">
              {blueprints.map(bp => <TemplateCard key={bp.slug} template={bp} />)}
            </div>
          )}
          {pages > 1 && (
            <nav aria-label="Template pages" className="flex w-fit max-w-full flex-wrap items-center gap-3 rounded-xl border border-default bg-surface-raised p-2 text-primary">
              <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <span>Page {page} of {pages}</span>
              <Button variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
