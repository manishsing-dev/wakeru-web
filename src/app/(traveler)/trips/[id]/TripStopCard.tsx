import Link from 'next/link';
import { formatCurrency, formatDateRange } from '@/lib/formatters';
import type { IStop } from '@/types/trip.types';
import { resolveCountryCode, resolveCountryName } from '@/constants/countries';
import { AppIcon } from '@/design-system/components/AppIcon';
import { getStopDisplayLabel, isPlaceholderStop } from './tripDestinationUtils';

export function TripStopCard({
  stop,
  index,
  tripId,
  tripTitle,
  baseCurrency,
}: {
  stop: IStop;
  index: number;
  tripId: string;
  tripTitle?: string;
  baseCurrency: string;
}) {
  const spentLocal = stop.totalSpentLocal ?? 0;
  const budget = stop.budget ?? 0;
  const spentRatio = budget > 0 ? spentLocal / budget : 0;
  const currency = stop.currency || baseCurrency;
  const isPlaceholder = isPlaceholderStop(stop, tripTitle);
  const displayLabel = getStopDisplayLabel(stop, tripTitle);
  const countryIsoCode = resolveCountryCode(stop.countryCode || stop.country);
  const countryDisplayName = resolveCountryName(stop.country, countryIsoCode);
  const expenseCount = stop.expenseCount ?? 0;

  return (
    <Link
      href={`/trips/${tripId}/stops/${stop._id || stop.id}`}
      data-stop-card
      className="group flex min-w-0 flex-col gap-3 rounded-2xl border p-3.5 text-left transition-shadow duration-200 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2"
      style={{
        borderColor: 'var(--token-semantic-colors-border-subtle)',
        backgroundColor: 'var(--token-semantic-colors-surface-overlay)',
        boxShadow: 'var(--token-semantic-shadows-card)',
        outlineColor: 'var(--token-semantic-colors-focus-ring)',
      }}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-xl text-xl"
          style={{
            backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
            color: 'var(--token-semantic-colors-interaction-primary-default)',
          }}
        >
          {stop.emoji || <AppIcon name="map-pin" size={20} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] font-medium leading-tight" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
            <span>Stop {String(index + 1).padStart(2, '0')}</span>
            <span aria-hidden="true">·</span>
            <span>{countryIsoCode || currency}</span>
          </div>
          <h3
            className="mt-0.5 break-words text-sm font-bold leading-snug"
            style={{
              color: isPlaceholder
                ? 'var(--token-semantic-colors-text-secondary)'
                : 'var(--token-semantic-colors-text-primary)',
            }}
          >
            {displayLabel}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs leading-snug" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
            <span className="inline-flex items-center gap-1">
              <AppIcon name="calendar" size={12} />
              {formatDateRange(stop.startDate, stop.endDate)}
            </span>
            <span>{isPlaceholder ? `· Unpinned · ${currency}` : `· ${countryDisplayName || currency}`}</span>
          </div>
        </div>
        <span
          aria-hidden="true"
          className="grid size-7 shrink-0 place-items-center rounded-lg transition-colors group-hover:bg-black/5 dark:group-hover:bg-white/10"
          style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
        >
          <AppIcon name="arrow-up-right" size={16} />
        </span>
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t pt-2.5" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
        <div className="min-w-0">
          <p className="text-[11px] leading-tight" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>Local spend</p>
          <p className="mt-0.5 break-words text-sm font-bold tabular-nums" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
            {formatCurrency(spentLocal, currency)}
          </p>
        </div>
        {budget <= 0 && (
          <div className="min-w-0">
            <p className="text-[11px] leading-tight" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>Base equivalent</p>
            <p className="mt-0.5 break-words text-sm font-semibold tabular-nums" style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}>
              {formatCurrency(stop.totalSpentBase ?? 0, baseCurrency)}
            </p>
          </div>
        )}
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium" style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)', color: 'var(--token-semantic-colors-text-secondary)' }}>
          <AppIcon name="receipt" size={12} />
          {expenseCount} {expenseCount === 1 ? 'expense' : 'expenses'}
        </span>
      </div>
      {budget > 0 && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-[11px]" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
            <span>Budget: {formatCurrency(budget, currency)}</span>
            <span className="font-medium" style={{ color: spentRatio > 1 ? 'var(--token-semantic-colors-feedback-danger)' : 'var(--token-semantic-colors-text-secondary)' }}>
              {spentRatio > 1
                ? `${formatCurrency(spentLocal - budget, currency)} over budget`
                : `${formatCurrency(budget - spentLocal, currency)} remaining`}
            </span>
          </div>
          <div className="h-1 overflow-hidden rounded-full" role="progressbar" aria-label="Stop budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.max(0, Math.min(spentRatio * 100, 100)))} style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}>
            <span className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(spentRatio * 100, 100))}%`, backgroundColor: spentRatio > 1 ? 'var(--token-semantic-colors-feedback-danger)' : 'var(--token-semantic-colors-interaction-primary-default)' }} />
          </div>
        </div>
      )}
    </Link>
  );
}

export default TripStopCard;
