'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { localAdminApi } from '@/api/admin';
import { useDebouncedValue } from '@/hooks/useDebounce';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  FilterBar,
  PageHeader,
} from '@/design-system/components/CompactShellPrimitives';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { KpiStrip, type KpiStripItem } from '@/design-system/components/StatCard';
import { Typography } from '@/design-system/components/Typography';

interface DemandDestination {
  city: string;
  searches: number;
  growth: string;
}

interface DemandInsights {
  topSearchedDestinations?: DemandDestination[];
  peakBookingWindows?: string;
  averageGroupSize?: number;
}

export default function DemandInsightsPage() {
  const [citySearch, setCitySearch] = useState('');
  const debouncedCity = useDebouncedValue(citySearch.trim(), 250);

  const insightsQuery = useQuery({
    queryKey: ['admin', 'demandInsights', debouncedCity || 'ALL'],
    queryFn: async () => {
      const res = await localAdminApi.getDemandInsights(debouncedCity || undefined);
      const data =
        res && typeof res === 'object' && 'data' in res
          ? (res as { data: unknown }).data
          : res;
      return (data || null) as DemandInsights | null;
    },
  });

  const insights = insightsQuery.data;
  const destinations = insights?.topSearchedDestinations ?? [];
  const maxSearches = Math.max(
    1,
    ...destinations.map((d) => Number(d.searches) || 0),
  );

  const kpis: KpiStripItem[] = [
    {
      label: 'Peak Window',
      value: insights?.peakBookingWindows || '—',
      tone: 'neutral',
    },
    {
      label: 'Avg Group Size',
      value:
        typeof insights?.averageGroupSize === 'number'
          ? `${insights.averageGroupSize} Guests`
          : '—',
      tone: 'accent',
    },
    {
      label: 'Top Hub',
      value: destinations[0] ? `${destinations[0].city} (${destinations[0].growth})` : '—',
      tone: 'success',
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Platform Intelligence"
        title="Travel Demand Velocity"
        subtitle="Aggregated destination searches, squad party sizes, and seasonal booking windows."
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => void insightsQuery.refetch()}
            leftIcon={<AppIcon name="refresh-cw" size={14} />}
          >
            Refresh
          </Button>
        }
      />

      <FilterBar
        searchValue={citySearch}
        onSearchChange={setCitySearch}
        searchPlaceholder="Filter by city or hub (e.g. Goa, Manali)..."
      />

      {insightsQuery.isLoading ? (
        <Skeleton height={160} />
      ) : insightsQuery.isError ? (
        <RetryErrorState
          title="Could not load demand insights"
          message={
            insightsQuery.error instanceof Error && insightsQuery.error.message
              ? insightsQuery.error.message
              : 'Failed to load travel demand telemetry. Please retry.'
          }
          onRetry={() => void insightsQuery.refetch()}
        />
      ) : (
        <div className="space-y-4">
          <KpiStrip
            items={kpis}
            columnsClass="grid-cols-1 sm:grid-cols-3"
            ariaLabel="Demand KPI summary"
          />

          <Card variant="outlined" padding="md" className="space-y-3">
            <Typography variant="h3" weight="bold" color="textPrimary">
              Top Searched Destinations
            </Typography>
            {destinations.length > 0 ? (
              <div className="space-y-2.5">
                {destinations.map((dest) => {
                  const pct = Math.min(100, Math.round((dest.searches / maxSearches) * 100));
                  return (
                    <div
                      key={dest.city}
                      className="space-y-1.5 rounded-lg border p-3"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-light)',
                        backgroundColor: 'var(--token-semantic-colors-surface-muted)',
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <Typography variant="body" weight="bold" color="textPrimary">
                          {dest.city}
                        </Typography>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-secondary tabular-nums">
                            {dest.searches.toLocaleString()} searches
                          </span>
                          <Badge variant="success" size="sm">
                            {dest.growth}
                          </Badge>
                        </div>
                      </div>

                      <div
                        className="h-2 w-full overflow-hidden rounded-full"
                        style={{ backgroundColor: 'var(--token-semantic-colors-surface)' }}
                      >
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: 'var(--token-semantic-colors-accent)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                compact
                contained={false}
                icon="trending-up"
                title="No Destination Telemetry"
                description="Search momentum data will appear once travelers browse hubs."
              />
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
