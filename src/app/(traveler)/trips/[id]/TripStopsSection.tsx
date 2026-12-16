'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { formatCurrency } from '@/lib/formatters';
import type { IStop } from '@/types/trip.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { EmptyState } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Typography } from '@/design-system/components/Typography';
import { TripStopCard } from './TripStopCard';
import {
  getRealDestinationStops,
  getStopDisplayLabel,
  isPlaceholderStop,
} from './tripDestinationUtils';

export interface TripStopsSectionProps {
  stops: IStop[];
  tripId: string;
  tripTitle?: string;
  baseCurrency: string;
  onAddStop: () => void;
  onReorderStops: () => void;
  onOpenRouteMap: () => void;
}

export function TripStopsSection({
  stops,
  tripId,
  tripTitle,
  baseCurrency,
  onAddStop,
  onReorderStops,
  onOpenRouteMap,
}: TripStopsSectionProps) {
  const realDestinations = useMemo(
    () => getRealDestinationStops(stops, tripTitle),
    [stops, tripTitle],
  );

  const stats = useMemo(() => {
    const currencies = new Set<string>();
    let totalSpentBase = 0;
    let totalExpenses = 0;
    let unpinnedCount = 0;

    for (const stop of stops) {
      currencies.add(stop.currency || baseCurrency);
      totalSpentBase += stop.totalSpentBase ?? 0;
      totalExpenses += stop.expenseCount ?? 0;
      if (isPlaceholderStop(stop, tripTitle)) {
        unpinnedCount += 1;
      }
    }

    return {
      currencyCount: currencies.size,
      totalSpentBase,
      totalExpenses,
      unpinnedCount,
    };
  }, [baseCurrency, stops, tripTitle]);

  const headingLabel = useMemo(() => {
    if (realDestinations.length === stops.length) {
      return `Itinerary Stops (${stops.length})`;
    }
    return `Itinerary Stops (${realDestinations.length} destination${realDestinations.length === 1 ? '' : 's'})`;
  }, [realDestinations.length, stops.length]);

  return (
    <section aria-label="Itinerary stops workspace" className="space-y-4">
      <GlassCard
        variant="prominent"
        padding="md"
        className="relative overflow-hidden border"
        style={{
          borderColor: 'var(--token-semantic-colors-border-subtle)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-xl border"
              style={{
                backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                borderColor:
                  'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 24%, transparent)',
                color: 'var(--token-semantic-colors-interaction-primary-default)',
              }}
            >
              <AppIcon name="compass" size={19} />
            </span>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  {headingLabel}
                </Typography>
                {stops.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                      style={{
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                        color: 'var(--token-semantic-colors-text-secondary)',
                      }}
                    >
                      <AppIcon name="wallet" size={11} />
                      {formatCurrency(stats.totalSpentBase, baseCurrency)} logged
                    </span>
                    {stats.currencyCount > 1 ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                          color: 'var(--token-semantic-colors-interaction-primary-default)',
                        }}
                      >
                        <AppIcon name="globe" size={11} />
                        {stats.currencyCount} currencies
                      </span>
                    ) : null}
                    {stats.unpinnedCount > 0 ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor:
                            'color-mix(in oklab, var(--token-semantic-colors-feedback-warning) 16%, transparent)',
                          color:
                            'var(--token-semantic-colors-feedback-warning-text, var(--token-semantic-colors-text-secondary))',
                        }}
                      >
                        {stats.unpinnedCount} needs destination
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <p
                className="mt-1 text-xs leading-relaxed"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                {realDestinations.length > 0
                  ? 'Tap any stop to view destination spending, local FX rates, map pin, and linked receipts.'
                  : 'Pin a city or hotel to unlock local FX rates, route map pins, and stop-by-stop spending insights.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {stops.length > 0 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={onOpenRouteMap}
                leftIcon={<AppIcon name="map" size={15} />}
              >
                Route Map
              </Button>
            ) : null}
            {stops.length > 1 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={onReorderStops}
                leftIcon={<AppIcon name="arrow-left-right" size={15} />}
              >
                Reorder Stops
              </Button>
            ) : null}
            <Button
              variant="primary"
              size="sm"
              onClick={onAddStop}
              leftIcon={<AppIcon name="plus" size={16} />}
            >
              Add Stop
            </Button>
          </div>
        </div>

        {stops.length > 1 ? (
          <nav
            aria-label="Trip route sequence"
            className="mt-3 flex flex-wrap items-center gap-1.5 border-t pt-3"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            {stops.map((stop, idx) => {
              const label = getStopDisplayLabel(stop, tripTitle);
              const stopId = stop._id || stop.id || String(idx);
              const placeholder = isPlaceholderStop(stop, tripTitle);
              return (
                <React.Fragment key={stopId}>
                  <Link
                    href={`/trips/${tripId}/stops/${stopId}`}
                    className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:border-[var(--token-semantic-colors-interaction-primary-default)]"
                    style={{
                      backgroundColor: 'var(--token-semantic-colors-surface-overlay)',
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      color: placeholder
                        ? 'var(--token-semantic-colors-text-secondary)'
                        : 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    <span
                      className="text-[10px] font-bold tabular-nums"
                      style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="max-w-[140px] truncate">{label}</span>
                  </Link>
                  {idx < stops.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className="opacity-50"
                      style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                    >
                      <AppIcon name="chevron-right" size={13} />
                    </span>
                  ) : null}
                </React.Fragment>
              );
            })}
          </nav>
        ) : null}
      </GlassCard>

      {stops.length === 0 ? (
        <EmptyState
          icon="map-pin"
          title="No stops configured"
          description="Add cities or stays to enable per-stop FX rates and map routes."
          actionLabel="Add Stop"
          onAction={onAddStop}
        />
      ) : (
        <div className="stop-cards-grid">
          {stops.map((stop, idx) => (
            <TripStopCard
              key={stop._id || stop.id || idx}
              stop={stop}
              index={idx}
              tripId={tripId}
              tripTitle={tripTitle}
              baseCurrency={baseCurrency}
            />
          ))}

          {stops.length === 1 ? (
            <Link
              href={`/trips/${tripId}/stops/add`}
              className="group hidden min-h-[158px] flex-col items-center justify-center gap-2 rounded-[18px] border border-dashed p-5 text-center transition-all duration-200 hover:border-[var(--token-semantic-colors-interaction-primary-default)] md:flex"
              style={{
                borderColor: 'var(--token-semantic-colors-border-strong)',
                backgroundColor:
                  'color-mix(in oklab, var(--token-semantic-colors-surface-overlay) 55%, transparent)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
              }}
            >
              <span
                aria-hidden="true"
                className="grid size-10 place-items-center rounded-xl border transition-transform duration-200 group-hover:scale-105"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                  borderColor:
                    'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 22%, transparent)',
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name="plus" size={18} />
              </span>
              <span
                className="text-sm font-semibold"
                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
              >
                Add another destination
              </span>
              <p
                className="max-w-[260px] text-xs leading-relaxed"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                Build a multi-stop route to track local currencies, stop budgets, and map legs.
              </p>
            </Link>
          ) : null}
        </div>
      )}
    </section>
  );
}

export default TripStopsSection;
