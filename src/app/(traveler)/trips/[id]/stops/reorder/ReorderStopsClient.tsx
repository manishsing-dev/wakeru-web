'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useReorderStops, useTrip } from '@/hooks/useTrips';
import { resolveCountryName } from '@/constants/countries';
import type { IStop } from '@/types/trip.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  EmptyState,
  Skeleton,
} from '@/design-system/components/Feedback';
import { Typography } from '@/design-system/components/Typography';

export function ReorderStopsClient({ tripId }: { tripId: string }) {
  const { data: trip, isLoading } = useTrip(tripId);
  const initialStops = useMemo(() => trip?.stops ?? [], [trip?.stops]);

  if (isLoading && !trip) {
    return (
      <div className="max-w-2xl mx-auto space-y-3">
        <Skeleton height={48} />
        <Skeleton height={80} />
        <Skeleton height={80} />
      </div>
    );
  }

  return (
    <ReorderStopsInner
      key={initialStops.map((s) => s._id).join(',')}
      tripId={tripId}
      initialStops={initialStops}
    />
  );
}

function ReorderStopsInner({
  tripId,
  initialStops,
}: {
  tripId: string;
  initialStops: IStop[];
}) {
  const router = useRouter();
  const { mutate: reorderStops, isPending: isSaving } = useReorderStops();
  const [stopsData, setStopsData] = useState<IStop[]>(initialStops);

  const moveItem = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= stopsData.length) return;
    setStopsData((prev) => {
      const copy = [...prev];
      [copy[index], copy[nextIdx]] = [copy[nextIdx], copy[index]];
      return copy;
    });
  };

  const handleSave = () => {
    const stopIds = stopsData.map((s) => s._id || s.id || '').filter(Boolean);
    reorderStops(
      { tripId, stopIds },
      {
        onSuccess: () => router.replace(`/trips/${tripId}`),
      },
    );
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4">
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
            <Typography variant="h2" weight="bold" color="textPrimary">
              Reorder Stops
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Move stops up or down to update your itinerary route.
            </Typography>
          </div>
        </div>

        <Button
          variant="primary"
          size="md"
          loading={isSaving}
          disabled={stopsData.length < 2}
          onClick={handleSave}
        >
          Save Order
        </Button>
      </div>

      {stopsData.length === 0 ? (
        <EmptyState
          icon="map-pin"
          title="No stops to reorder"
          description="Add destination stops first before arranging your itinerary sequence."
          actionLabel="Add Stop"
          onAction={() => router.push(`/trips/${tripId}/stops/add`)}
        />
      ) : (
        <div className="space-y-3">
          {stopsData.map((item, idx) => (
            <Card
              key={item._id || item.id || idx}
              variant="outlined"
              padding="md"
              className="flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-xl shrink-0">{item.emoji || '📍'}</span>
                <div className="min-w-0">
                  <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
                    {idx + 1}. {item.name}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    {resolveCountryName(item.country, item.countryCode) || item.currency || ''}
                  </Typography>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={idx === 0}
                  aria-label={`Move ${item.name} up`}
                  onClick={() => moveItem(idx, -1)}
                >
                  <AppIcon name="chevron-up" size={16} />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={idx === stopsData.length - 1}
                  aria-label={`Move ${item.name} down`}
                  onClick={() => moveItem(idx, 1)}
                >
                  <AppIcon name="chevron-down" size={16} />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
