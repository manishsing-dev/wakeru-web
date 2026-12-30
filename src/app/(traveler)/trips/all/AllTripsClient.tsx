'use client';

import React, { useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMyTrips } from '@/hooks/useTrips';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import {
  EmptyState,
  RetryErrorState,
  Skeleton,
} from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { TripCard } from '@/design-system/components/TripCard';
import { Typography } from '@/design-system/components/Typography';
import { WorkspaceHeaderPattern } from '@/design-system/components/WorkspaceHeaderPattern';
import {
  TripsTable,
  TripsViewModeToggle,
  type TripsViewMode,
} from '@/components/trips/TripsTable';

type FilterId = 'active' | 'all' | 'planning' | 'completed' | 'archived';

const FILTERS: Array<{ key: FilterId; label: string }> = [
  { key: 'active', label: 'Active' },
  { key: 'all', label: 'All Trips' },
  { key: 'planning', label: 'Planning' },
  { key: 'completed', label: 'Completed' },
  { key: 'archived', label: 'Archived' },
];

function normalizeFilter(raw: string | null): FilterId {
  const val = raw?.trim().toLowerCase();
  if (
    val === 'all' ||
    val === 'active' ||
    val === 'planning' ||
    val === 'completed' ||
    val === 'archived'
  ) {
    return val;
  }
  return 'active';
}

export function AllTripsClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [filter, setFilter] = useState<FilterId>(() =>
    normalizeFilter(searchParams.get('filter')),
  );
  const [viewMode, setViewMode] = useState<TripsViewMode>('cards');
  const [searchQuery, setSearchQuery] = useState('');

  const {
    data,
    isLoading,
    isError,
    error,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    refetch,
  } = useMyTrips({
    status: filter === 'all' ? undefined : filter,
    includeArchived: filter === 'archived',
    searchName: searchQuery.trim() || undefined,
  });

  const trips = useMemo(
    () => data?.pages.flatMap((p) => p.trips || []) ?? [],
    [data],
  );

  return (
    <div className="space-y-6">
      <div data-workspace-pattern-header="" className="card-solid relative isolate flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-[var(--token-semantic-radii-card)] p-4 sm:p-5">
        <WorkspaceHeaderPattern />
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
              All Expeditions
            </Typography>
            <Typography variant="bodySm" color="textSecondary">
              Browse every active, upcoming, completed, or archived journey.
            </Typography>
          </div>
        </div>

        <Button
          variant="primary"
          size="sm"
          onClick={() => router.push('/trips/create')}
          leftIcon={<AppIcon name="plus" size={16} />}
        >
          Create Trip
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
        <div className="md:col-span-4">
          <Input
            placeholder="Search by trip title or destination..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            leftIcon={<AppIcon name="search" size={16} />}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 md:col-span-8">
          <div className="min-w-0 flex-1">
            <ScrollableTabs
              tabs={FILTERS}
              activeKey={filter}
              onChange={setFilter}
              size="sm"
              compact
              ariaLabel="Trip status filter"
            />
          </div>

          <TripsViewModeToggle value={viewMode} onChange={setViewMode} />
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <Skeleton height={220} />
          <Skeleton height={220} />
          <Skeleton height={220} />
        </div>
      ) : isError ? (
        <RetryErrorState
          title="Unable to load trips"
          message={
            error instanceof Error
              ? error.message
              : 'Check your connection and retry.'
          }
          onRetry={() => void refetch()}
        />
      ) : trips.length === 0 ? (
        <EmptyState
          icon="plane"
          title="No trips found"
          description="Try clearing filters or start planning a brand new trip."
          actionLabel="Create Trip"
          onAction={() => router.push('/trips/create')}
        />
      ) : (
        <div className="space-y-5">
          {viewMode === 'table' ? (
            <TripsTable trips={trips} caption="Expeditions table" />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {trips.map((trip) => (
                <TripCard key={trip._id || trip.id} trip={trip} />
              ))}
            </div>
          )}

          {hasNextPage ? (
            <div className="flex justify-center">
              <Button
                variant="outline"
                size="md"
                loading={isFetchingNextPage}
                onClick={() => void fetchNextPage()}
              >
                Load More Trips
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
