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
  const isPlaceholder = isPlaceholderStop(stop, tripTitle);
  const displayLabel = getStopDisplayLabel(stop, tripTitle);
  const countryIsoCode = resolveCountryCode(stop.countryCode || stop.country);
  const countryDisplayName = resolveCountryName(stop.country, countryIsoCode);

  return (
    <Link
      href={`/trips/${tripId}/stops/${stop._id || stop.id}`}
      className="group block min-w-0 overflow-hidden rounded-[24px] border p-4 text-left transition-all duration-200 hover:-translate-y-1 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 sm:p-5"
      style={{
        borderColor: 'var(--token-semantic-colors-border-subtle)',
        backgroundColor: 'var(--token-semantic-colors-surface-overlay)',
        boxShadow: 'var(--token-semantic-shadows-card)',
        outlineColor: 'var(--token-semantic-colors-focus-ring)',
      }}
    >
      <div
        aria-hidden="true"
        className="relative -mx-4 -mt-4 mb-4 h-24 overflow-hidden sm:-mx-5 sm:-mt-5 sm:mb-5"
        style={{
          backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
          backgroundImage:
            'radial-gradient(circle at 84% 22%, color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 13%, transparent) 0 2px, transparent 2.5px), radial-gradient(circle at 84% 22%, transparent 0 34px, color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 10%, transparent) 35px 36px, transparent 37px), repeating-linear-gradient(135deg, color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 5%, transparent) 0 1px, transparent 1px 13px)',
        }}
      >
        <svg
          viewBox="0 0 360 100"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
        >
          <path
            d="M-20 78 C 40 78, 42 23, 105 35 S 184 91, 235 58 S 297 12, 380 28"
            fill="none"
            stroke="var(--token-semantic-colors-interaction-primary-default)"
            strokeOpacity="0.22"
            strokeWidth="1.5"
            strokeDasharray="4 7"
          />
          <circle
            cx="105"
            cy="35"
            r="4"
            fill="var(--token-semantic-colors-interaction-primary-default)"
            fillOpacity="0.35"
          />
          <circle
            cx="235"
            cy="58"
            r="4"
            fill="var(--token-semantic-colors-interaction-primary-default)"
            fillOpacity="0.35"
          />
        </svg>
        <div className="absolute inset-x-4 top-3 flex items-center justify-between">
          <span
            className="rounded-full border px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em] backdrop-blur-sm"
            style={{
              borderColor:
                'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 18%, transparent)',
              backgroundColor:
                'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 78%, transparent)',
              color: 'var(--token-semantic-colors-text-secondary)',
            }}
          >
            Stop {String(index + 1).padStart(2, '0')}
          </span>
          <span
            className="rounded-full border px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em] backdrop-blur-sm"
            style={{
              borderColor:
                'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 18%, transparent)',
              backgroundColor:
                'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 78%, transparent)',
              color: 'var(--token-semantic-colors-text-secondary)',
            }}
          >
            {countryIsoCode || stop.currency || baseCurrency}
          </span>
        </div>
        <span
          className="absolute bottom-3 left-4 grid h-12 w-12 place-items-center rounded-2xl border text-2xl shadow-sm transition-transform duration-200 group-hover:scale-105"
          style={{
            borderColor:
              'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 18%, transparent)',
            backgroundColor:
              'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 88%, transparent)',
          }}
        >
          {stop.emoji || '📍'}
        </span>
        <span
          className="absolute bottom-4 right-4 inline-flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-sm transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
          style={{
            borderColor:
              'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 18%, transparent)',
            backgroundColor:
              'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 78%, transparent)',
          }}
        >
          <AppIcon
            name="arrow-up-right"
            size={17}
            color="var(--token-semantic-colors-interaction-primary-default)"
          />
        </span>
      </div>

      <div className="mt-4">
        <h3
          className="truncate text-lg font-bold"
          style={{
            color: isPlaceholder
              ? 'var(--token-semantic-colors-text-secondary)'
              : 'var(--token-semantic-colors-text-primary)',
          }}
        >
          {displayLabel}
        </h3>
        <p
          className="mt-1 flex items-center gap-1.5 truncate text-xs"
          style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
        >
          <AppIcon name="calendar" size={13} />
          {formatDateRange(stop.startDate, stop.endDate)}
          <span aria-hidden="true">·</span>
          {isPlaceholder
            ? `Unpinned · ${stop.currency || baseCurrency}`
            : countryDisplayName || stop.currency || baseCurrency}
        </p>
      </div>

      <div className="mt-4 flex items-end justify-between gap-3">
        <div>
          <p
            className="font-mono text-[9px] uppercase tracking-[0.15em]"
            style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
          >
            Local spend
          </p>
          <p
            className="mt-1 text-base font-extrabold"
            style={{ color: 'var(--token-semantic-colors-text-primary)' }}
          >
            {formatCurrency(spentLocal, stop.currency || baseCurrency)}
          </p>
        </div>
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[10px] font-semibold"
          style={{
            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            color: 'var(--token-semantic-colors-text-secondary)',
          }}
        >
          <AppIcon name="receipt" size={12} />
          {stop.expenseCount ?? 0} expenses
        </span>
      </div>

      <div
        className="mt-4 border-t pt-3"
        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
      >
        {budget > 0 ? (
          <>
            <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px]">
              <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                Stop budget
              </span>
              <span style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                {formatCurrency(budget, stop.currency || baseCurrency)}
              </span>
            </div>
            <div
              className="h-1.5 overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
            >
              <span
                className="block h-full rounded-full transition-all"
                style={{
                  width: `${Math.min(spentRatio * 100, 100)}%`,
                  backgroundColor:
                    spentRatio > 1
                      ? 'var(--token-semantic-colors-feedback-danger)'
                      : 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              />
            </div>
            <p
              className="mt-1.5 text-right text-[10px]"
              style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
            >
              {spentRatio > 1
                ? `${formatCurrency(spentLocal - budget, stop.currency || baseCurrency)} over budget`
                : `${formatCurrency(budget - spentLocal, stop.currency || baseCurrency)} remaining`}
            </p>
          </>
        ) : (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
              Base equivalent
            </span>
            <span
              className="font-bold"
              style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
            >
              {formatCurrency(stop.totalSpentBase ?? 0, baseCurrency)}
            </span>
          </div>
        )}
      </div>
    </Link>
  );
}

export default TripStopCard;
