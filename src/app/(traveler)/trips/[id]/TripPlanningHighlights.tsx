'use client';

import { verifiedPackingReadiness } from '@/lib/plannerPackingScope';
import { formatCurrency, formatShortDate } from '@/lib/formatters';
import type {
  IAccommodationDetail,
  IFlightDetail,
  ITransportDetail,
  ITravelPlan,
} from '@/types/travelPlan.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Typography } from '@/design-system/components/Typography';
import { partitionTravelPlanContacts } from './travelPlanContactUtils';

function formatBookingDate(date?: string, time?: string): string {
  if (!date) return 'Date not set';
  return [formatShortDate(date), time].filter(Boolean).join(' · ');
}

function statusVariant(
  status?: 'confirmed' | 'pending' | 'cancelled',
): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'confirmed') return 'success';
  if (status === 'pending') return 'warning';
  if (status === 'cancelled') return 'danger';
  return 'neutral';
}

function FlightCard({
  flight,
  baseCurrency,
}: {
  flight: IFlightDetail;
  baseCurrency: string;
}) {
  return (
    <article
      className="rounded-2xl border p-4"
      style={{
        borderColor: 'var(--token-semantic-colors-border-subtle)',
        backgroundColor: 'var(--token-semantic-colors-surface-background)',
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
            style={{
              backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
              color: 'var(--token-semantic-colors-interaction-primary-default)',
            }}
          >
            <AppIcon name="plane" size={18} />
          </span>
          <div className="min-w-0">
            <Typography variant="caption" color="textTertiary">
              {(flight.type || 'departure').replace(/^\w/, (char) => char.toUpperCase())}
            </Typography>
            <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
              {flight.airline || 'Airline'} · {flight.flightNo || 'Flight number not set'}
            </Typography>
          </div>
        </div>
        <Badge
          variant={statusVariant(flight.status)}
          label={flight.status || 'planned'}
        />
      </div>

      <div className="mt-4 flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span
            className="block truncate text-lg font-bold"
            style={{ color: 'var(--token-semantic-colors-text-primary)' }}
          >
            {flight.from || 'Origin'}
          </span>
          <span
            className="block text-xs"
            style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
          >
            Departure
          </span>
        </span>
        <AppIcon
          name="arrow-right"
          size={18}
          color="var(--token-semantic-colors-text-tertiary)"
        />
        <span className="min-w-0 flex-1 text-right">
          <span
            className="block truncate text-lg font-bold"
            style={{ color: 'var(--token-semantic-colors-text-primary)' }}
          >
            {flight.to || 'Destination'}
          </span>
          <span
            className="block text-xs"
            style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
          >
            Arrival
          </span>
        </span>
      </div>

      <div
        className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs"
        style={{
          borderColor: 'var(--token-semantic-colors-border-subtle)',
          color: 'var(--token-semantic-colors-text-secondary)',
        }}
      >
        <span className="inline-flex items-center gap-1.5">
          <AppIcon name="calendar" size={14} />
          {formatBookingDate(flight.date, flight.time)}
        </span>
        {typeof flight.cost === 'number' ? (
          <span className="font-semibold">
            {formatCurrency(flight.cost, flight.currency || baseCurrency)}
          </span>
        ) : null}
      </div>
      {flight.confirmationNo ? (
        <p
          className="mt-2 truncate font-mono text-[10px]"
          style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
        >
          Confirmation · {flight.confirmationNo}
        </p>
      ) : null}
    </article>
  );
}

function AccommodationCard({
  accommodation,
}: {
  accommodation: IAccommodationDetail;
}) {
  return (
    <article
      className="rounded-2xl border p-4"
      style={{
        borderColor: 'var(--token-semantic-colors-border-subtle)',
        backgroundColor: 'var(--token-semantic-colors-surface-background)',
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <AppIcon
            name="hotel"
            size={17}
            color="var(--token-semantic-colors-interaction-primary-default)"
          />
          <span
            className="truncate text-sm font-bold"
            style={{ color: 'var(--token-semantic-colors-text-primary)' }}
          >
            {accommodation.hotelName || 'Accommodation'}
          </span>
        </span>
        <Badge
          variant={statusVariant(accommodation.status)}
          label={accommodation.status || 'planned'}
        />
      </div>
      <p
        className="mt-2 text-xs"
        style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
      >
        {formatBookingDate(accommodation.checkIn)} – {formatShortDate(accommodation.checkOut)}
      </p>
      {accommodation.address ? (
        <p
          className="mt-1 truncate text-xs"
          style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
        >
          {accommodation.address}
        </p>
      ) : null}
    </article>
  );
}

function TransportCard({ transport }: { transport: ITransportDetail }) {
  return (
    <article
      className="rounded-2xl border p-4"
      style={{
        borderColor: 'var(--token-semantic-colors-border-subtle)',
        backgroundColor: 'var(--token-semantic-colors-surface-background)',
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <AppIcon
            name="map"
            size={17}
            color="var(--token-semantic-colors-interaction-primary-default)"
          />
          <span
            className="truncate text-sm font-bold capitalize"
            style={{ color: 'var(--token-semantic-colors-text-primary)' }}
          >
            {transport.type || 'Transport'}
            {transport.operator ? ` · ${transport.operator}` : ''}
          </span>
        </span>
        <Badge
          variant={statusVariant(transport.status)}
          label={transport.status || 'planned'}
        />
      </div>
      <p
        className="mt-2 truncate text-xs"
        style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
      >
        {[transport.from, transport.to].filter(Boolean).join(' → ') || 'Route not set'}
      </p>
      <p
        className="mt-1 text-xs"
        style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
      >
        {formatBookingDate(transport.date, transport.time)}
      </p>
    </article>
  );
}

function CountTile({
  label,
  count,
  icon,
}: {
  label: string;
  count: number;
  icon: 'check-circle' | 'briefcase' | 'file-text' | 'users';
}) {
  return (
    <div
      className="flex items-center gap-3 rounded-xl border p-3"
      style={{
        borderColor: 'var(--token-semantic-colors-border-subtle)',
        backgroundColor: 'var(--token-semantic-colors-surface-background)',
      }}
    >
      <AppIcon
        name={icon}
        size={16}
        color="var(--token-semantic-colors-interaction-primary-default)"
      />
      <span
        className="min-w-0 flex-1 truncate text-xs"
        style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
      >
        {label}
      </span>
      <span
        className="text-sm font-bold"
        style={{ color: 'var(--token-semantic-colors-text-primary)' }}
      >
        {count}
      </span>
    </div>
  );
}

export function TripPlanningHighlights({
  plan,
  baseCurrency,
}: {
  plan: ITravelPlan;
  baseCurrency: string;
}) {
  const flights = plan.flightDetails ?? [];
  const accommodations = plan.accommodationDetails ?? [];
  const transport = plan.transportDetails ?? [];
  const checklist = plan.checklist ?? [];
  const documents = plan.documents ?? [];
  const contacts = partitionTravelPlanContacts(
    plan.importantContacts ?? plan.emergencyContacts ?? [],
  ).savedContacts;
  const packingCount = (plan.packingList ?? []).reduce(
    (count, item) =>
      count + ('items' in item ? item.items.length : 1),
    0,
  );
  const progress = verifiedPackingReadiness(plan);
  const checkedItems = checklist.filter((item) => item.checked).length;

  return (
    <section className="space-y-4" aria-label="Trip bookings and preparation">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Typography variant="subtitle" weight="bold" color="textPrimary">
            Bookings &amp; preparation
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Travel details saved for this trip
          </Typography>
        </div>
        <span
          className="text-xs font-semibold"
          style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
        >
          {progress === undefined ? 'Readiness unavailable' : `${progress}% planning complete`}
        </span>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <GlassCard padding="md" className="space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <Typography variant="bodySm" weight="bold" color="textPrimary">
              Flights
            </Typography>
            <Badge variant="neutral" label={`${flights.length} saved`} />
          </div>
          {flights.length > 0 ? (
            <div className="space-y-3">
              {flights.map((flight, index) => (
                <FlightCard
                  key={flight._id || `${flight.type}-${flight.flightNo}-${index}`}
                  flight={flight}
                  baseCurrency={baseCurrency}
                />
              ))}
            </div>
          ) : (
            <p
              className="rounded-xl border border-dashed px-3 py-5 text-center text-sm"
              style={{
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                color: 'var(--token-semantic-colors-text-tertiary)',
              }}
            >
              No flight details saved.
            </p>
          )}
        </GlassCard>

        <GlassCard padding="md" className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <Typography variant="bodySm" weight="bold" color="textPrimary">
              Trip readiness
            </Typography>
            <AppIcon
              name="sparkles"
              size={16}
              color="var(--token-semantic-colors-interaction-primary-default)"
            />
          </div>
          <div
            className="h-2 overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
            role="progressbar"
            aria-label="Trip planning progress"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${progress}%`,
                backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <CountTile
              label={`Checklist · ${checkedItems}/${checklist.length} done`}
              count={checklist.length}
              icon="check-circle"
            />
            <CountTile
              label="Packing items"
              count={packingCount}
              icon="briefcase"
            />
            <CountTile
              label="Documents"
              count={documents.length}
              icon="file-text"
            />
            <CountTile
              label="Contacts"
              count={contacts.length}
              icon="users"
            />
          </div>
        </GlassCard>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <GlassCard padding="md" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Typography variant="bodySm" weight="bold" color="textPrimary">
              Stays
            </Typography>
            <Badge variant="neutral" label={`${accommodations.length} saved`} />
          </div>
          {accommodations.length ? (
            <div className="space-y-2">
              {accommodations.map((item, index) => (
                <AccommodationCard
                  key={item._id || `${item.hotelName}-${index}`}
                  accommodation={item}
                />
              ))}
            </div>
          ) : (
            <p
              className="rounded-xl border border-dashed px-3 py-4 text-sm"
              style={{
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                color: 'var(--token-semantic-colors-text-tertiary)',
              }}
            >
              No accommodation details saved.
            </p>
          )}
        </GlassCard>

        <GlassCard padding="md" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Typography variant="bodySm" weight="bold" color="textPrimary">
              Local transport
            </Typography>
            <Badge variant="neutral" label={`${transport.length} saved`} />
          </div>
          {transport.length ? (
            <div className="space-y-2">
              {transport.map((item, index) => (
                <TransportCard
                  key={item._id || `${item.type}-${item.date}-${index}`}
                  transport={item}
                />
              ))}
            </div>
          ) : (
            <p
              className="rounded-xl border border-dashed px-3 py-4 text-sm"
              style={{
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                color: 'var(--token-semantic-colors-text-tertiary)',
              }}
            >
              No local transport details saved.
            </p>
          )}
        </GlassCard>
      </div>
    </section>
  );
}
