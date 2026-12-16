import Link from 'next/link';
import { formatCurrency, formatDateRange } from '@/lib/formatters';
import type { IStop } from '@/types/trip.types';
import { resolveCountryCode, resolveCountryName } from '@/constants/countries';
import { AppIcon } from '@/design-system/components/AppIcon';
import { getStopDisplayLabel, isPlaceholderStop } from './tripDestinationUtils';

function getStopDayCount(startDate?: string, endDate?: string): number | null {
  if (!startDate || !endDate) return null;
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return diffDays >= 1 && diffDays <= 365 ? diffDays : null;
}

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
  const spentBase = stop.totalSpentBase ?? 0;
  const budget = stop.budget ?? 0;
  const spentRatio = budget > 0 ? spentLocal / budget : 0;
  const isOverBudget = budget > 0 && spentRatio > 1;
  const currency = stop.currency || baseCurrency;
  const isPlaceholder = isPlaceholderStop(stop, tripTitle);
  const displayLabel = getStopDisplayLabel(stop, tripTitle);
  const countryIsoCode = resolveCountryCode(stop.countryCode || stop.country);
  const countryDisplayName = resolveCountryName(stop.country, countryIsoCode);
  const expenseCount = stop.expenseCount ?? 0;
  const dayCount = getStopDayCount(stop.startDate, stop.endDate);
  const hasForeignCurrency = currency !== baseCurrency;

  const accentBarColor = isOverBudget
    ? 'linear-gradient(90deg, var(--token-semantic-colors-feedback-danger), color-mix(in oklab, var(--token-semantic-colors-feedback-danger) 45%, transparent))'
    : isPlaceholder
      ? 'linear-gradient(90deg, var(--token-semantic-colors-feedback-warning), color-mix(in oklab, var(--token-semantic-colors-feedback-warning) 30%, transparent))'
      : 'linear-gradient(90deg, var(--token-semantic-colors-interaction-primary-default), color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 35%, transparent))';

  return (
    <Link
      href={`/trips/${tripId}/stops/${stop._id || stop.id}`}
      data-stop-card
      className="stop-card-link group"
    >
      <article className="stop-card-article relative px-4 pb-3.5 pt-3 text-left">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
          style={{ background: accentBarColor }}
        />

        <header className="flex min-w-0 items-start gap-3 pt-0.5">
          <div className="relative shrink-0">
            <span
              aria-hidden="true"
              className="grid size-11 place-items-center rounded-2xl border text-xl shadow-xs transition-transform duration-200 group-hover:scale-[1.03]"
              style={
                isPlaceholder
                  ? {
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      color: 'var(--token-semantic-colors-text-secondary)',
                    }
                  : {
                      background:
                        'linear-gradient(145deg, var(--token-semantic-colors-interaction-primary-soft), color-mix(in oklab, var(--token-semantic-colors-interaction-primary-soft) 55%, var(--token-semantic-colors-surface-overlay)))',
                      borderColor:
                        'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 24%, transparent)',
                      color: 'var(--token-semantic-colors-interaction-primary-default)',
                    }
              }
            >
              {stop.emoji || <AppIcon name={isPlaceholder ? 'map-pin' : 'compass'} size={20} />}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold leading-none">
              <span
                className="rounded-md px-1.5 py-0.5 tracking-wide tabular-nums"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                Stop {String(index + 1).padStart(2, '0')}
              </span>
              <span
                className="rounded-md px-1.5 py-0.5 uppercase tracking-wider"
                style={{
                  backgroundColor: hasForeignCurrency
                    ? 'var(--token-semantic-colors-interaction-primary-soft)'
                    : 'var(--token-semantic-colors-surface-sunken)',
                  color: hasForeignCurrency
                    ? 'var(--token-semantic-colors-interaction-primary-default)'
                    : 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                {countryIsoCode ? `${countryIsoCode} · ${currency}` : currency}
              </span>
              {dayCount !== null ? (
                <span style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                  {dayCount} {dayCount === 1 ? 'day' : 'days'}
                </span>
              ) : null}
            </div>

            <h3
              className="mt-1.5 break-words text-[15px] font-bold leading-snug tracking-tight transition-colors"
              style={{
                color: isPlaceholder
                  ? 'var(--token-semantic-colors-text-secondary)'
                  : 'var(--token-semantic-colors-text-primary)',
              }}
            >
              {displayLabel}
            </h3>

            <div
              className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-tight"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              <span className="inline-flex items-center gap-1">
                <AppIcon name="calendar" size={12} />
                {formatDateRange(stop.startDate, stop.endDate)}
              </span>
              {isPlaceholder ? (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                  style={{
                    backgroundColor:
                      'color-mix(in oklab, var(--token-semantic-colors-feedback-warning) 14%, transparent)',
                    color: 'var(--token-semantic-colors-feedback-warning-text, var(--token-semantic-colors-text-secondary))',
                  }}
                >
                  Unpinned · Set destination
                </span>
              ) : countryDisplayName ? (
                <span className="truncate opacity-85">· {countryDisplayName}</span>
              ) : null}
            </div>
          </div>

          <span
            aria-hidden="true"
            className="stop-card-arrow grid size-8 shrink-0 place-items-center rounded-full border transition-all duration-200"
          >
            <AppIcon name="arrow-up-right" size={15} />
          </span>
        </header>

        <footer className="mt-auto space-y-2 pt-0.5">
          <div
            className="stop-card-metrics grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-xl border px-3 py-2"
            style={{
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
            }}
          >
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-5 gap-y-1">
              <div className="min-w-0">
                <p
                  className="text-[10px] font-medium uppercase tracking-wider"
                  style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                >
                  Local spend
                </p>
                <p
                  className="mt-0.5 break-words text-sm font-bold leading-tight tabular-nums"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  {formatCurrency(spentLocal, currency)}
                </p>
              </div>
              {budget <= 0 ? (
                <div className="min-w-0">
                  <p
                    className="text-[10px] font-medium uppercase tracking-wider"
                    style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                  >
                    Base equivalent
                  </p>
                  <p
                    className="mt-0.5 break-words text-sm font-semibold leading-tight tabular-nums"
                    style={{
                      color: 'var(--token-semantic-colors-interaction-primary-default)',
                    }}
                  >
                    {formatCurrency(spentBase, baseCurrency)}
                  </p>
                </div>
              ) : null}
            </div>

            <span
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold tabular-nums"
              style={{
                backgroundColor: 'var(--token-semantic-colors-surface-overlay)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                color: 'var(--token-semantic-colors-text-secondary)',
              }}
            >
              <AppIcon name="receipt" size={12} />
              {expenseCount} {expenseCount === 1 ? 'expense' : 'expenses'}
            </span>
          </div>

          {budget > 0 ? (
            <div className="space-y-1 px-0.5">
              <div
                className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[11px]"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                <span className="tabular-nums">Budget: {formatCurrency(budget, currency)}</span>
                <span
                  className="font-semibold tabular-nums"
                  style={{
                    color: isOverBudget
                      ? 'var(--token-semantic-colors-feedback-danger)'
                      : 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  {isOverBudget
                    ? `${formatCurrency(spentLocal - budget, currency)} over budget`
                    : `${formatCurrency(budget - spentLocal, currency)} remaining`}
                </span>
              </div>
              <div
                className="h-1.5 overflow-hidden rounded-full"
                role="progressbar"
                aria-label="Stop budget used"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(Math.max(0, Math.min(spentRatio * 100, 100)))}
                style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
              >
                <span
                  className="block h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: `${Math.max(0, Math.min(spentRatio * 100, 100))}%`,
                    backgroundColor: isOverBudget
                      ? 'var(--token-semantic-colors-feedback-danger)'
                      : 'var(--token-semantic-colors-interaction-primary-default)',
                  }}
                />
              </div>
            </div>
          ) : null}
        </footer>
      </article>
    </Link>
  );
}

export default TripStopCard;
