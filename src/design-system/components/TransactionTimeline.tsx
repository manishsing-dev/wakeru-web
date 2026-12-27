'use client';

import React, { useMemo } from 'react';
import { formatCurrency, getCategoryMeta } from '@/lib/formatters';
import { useRegionStore } from '@/stores/region.store';
import { Badge, type BadgeVariant } from './Badge';
import { LedgerPaginationFooter } from './LedgerPaginationFooter';

export interface TransactionTimelineItem<T> {
  id: string;
  source: T;
  title: string;
  date?: string;
  amount: number;
  currency?: string;
  amountDisplay?: string;
  category?: string;
  categoryLabel?: string;
  detail?: string;
  emoji?: string;
  direction?: 'credit' | 'debit';
  payerLabel?: string;
  splitCount?: number;
  statusLabel?: string;
  statusVariant?: BadgeVariant;
}

interface TransactionTimelineProps<T> {
  items: TransactionTimelineItem<T>[];
  rangeStart?: string;
  rangeEnd?: string;
  newestFirst?: boolean;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  scrollFocusEffect?: boolean;
  contained?: boolean;
  containerClassName?: string;
  footerNote?: string;
  onItemClick: (item: T) => void;
  onLoadMore?: () => void;
}

interface TransactionDayGroup<T> {
  key: string;
  label: string;
  dayNumber?: number;
  items: TransactionTimelineItem<T>[];
}

function getLocalDateKey(value: string, timeZone: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10) || 'undated';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const part = (type: string) => parts.find((item) => item.type === type)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function formatGroupLabel(dateKey: string, locale: string): string {
  if (dateKey === 'undated') return 'Date not set';
  const date = new Date(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateKey;
  try {
    const formatted = new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(date);
    return formatted.replace(/\bSept\b/g, 'Sep');
  } catch {
    return dateKey;
  }
}

function formatTransactionTime(
  value: string,
  locale: string,
  timeZone: string,
): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'All day';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    }).format(date);
  } catch {
    return '';
  }
}

function getDayNumber(
  dateKey: string,
  startDateKey?: string,
  endDateKey?: string,
): number | undefined {
  if (!startDateKey || !endDateKey || dateKey < startDateKey || dateKey > endDateKey) {
    return undefined;
  }
  const date = new Date(`${dateKey}T00:00:00Z`);
  const start = new Date(`${startDateKey}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || Number.isNaN(start.getTime())) return undefined;
  return Math.floor((date.getTime() - start.getTime()) / 86_400_000) + 1;
}

export function TransactionTimeline<T>({
  items,
  rangeStart,
  rangeEnd,
  newestFirst = false,
  hasNextPage = false,
  isFetchingNextPage = false,
  scrollFocusEffect = false,
  contained = true,
  containerClassName = '',
  footerNote,
  onItemClick,
  onLoadMore,
}: TransactionTimelineProps<T>) {
  const locale = useRegionStore((state) => state.locale);
  const timeZone = useRegionStore((state) => state.timezone);

  const groups = useMemo<TransactionDayGroup<T>[]>(() => {
    const grouped = new Map<string, TransactionTimelineItem<T>[]>();
    for (const item of items) {
      const key = item.date ? getLocalDateKey(item.date, timeZone) : 'undated';
      const dayItems = grouped.get(key) ?? [];
      dayItems.push(item);
      grouped.set(key, dayItems);
    }

    const startDateKey = rangeStart
      ? getLocalDateKey(rangeStart, timeZone)
      : undefined;
    const endDateKey = rangeEnd
      ? getLocalDateKey(rangeEnd, timeZone)
      : undefined;

    return [...grouped.entries()]
      .sort(([a], [b]) => {
        if (a === 'undated') return 1;
        if (b === 'undated') return -1;
        return newestFirst ? b.localeCompare(a) : a.localeCompare(b);
      })
      .map(([key, dayItems], index) => {
        const dateLabel = formatGroupLabel(key, locale);
        const isBeforeRange =
          key !== 'undated' && Boolean(startDateKey && key < startDateKey);
        const isAfterRange =
          key !== 'undated' && Boolean(endDateKey && key > endDateKey);
        const dayNumber = getDayNumber(key, startDateKey, endDateKey);
        return {
          key,
          label: isBeforeRange
            ? `Before trip · ${dateLabel}`
            : isAfterRange
              ? `After trip · ${dateLabel}`
              : dateLabel,
          dayNumber:
            dayNumber && dayNumber > 0
              ? dayNumber
              : key === 'undated' || isBeforeRange || isAfterRange
                ? undefined
                : startDateKey && endDateKey
                  ? index + 1
                  : undefined,
          items: dayItems.sort((a, b) =>
            newestFirst
              ? (b.date || '').localeCompare(a.date || '')
              : (a.date || '').localeCompare(b.date || ''),
          ),
        };
      });
  }, [items, locale, newestFirst, rangeEnd, rangeStart, timeZone]);

  const timelineBody = (
    <div
      className={`relative w-full space-y-6 before:absolute before:bottom-3 before:left-[6px] before:top-3 before:border-l before:border-dashed before:opacity-60${!contained && scrollFocusEffect ? ' expense-scroll-focus' : ''}`}
      style={{
        ['--tw-border-opacity' as string]: 1,
      }}
    >
      {groups.map((group) => (
        <section
          key={group.key}
          aria-label={`${group.dayNumber ? `Day ${group.dayNumber}, ` : ''}${group.label}`}
        >
          <h3
            className="mb-3 pl-7 font-mono text-[11px] font-bold uppercase tracking-[0.18em]"
            style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
          >
            {group.dayNumber ? (
              <>
                Day {group.dayNumber} <span aria-hidden="true">·</span>{' '}
              </>
            ) : null}
            {group.label}
          </h3>

          <ol className="relative space-y-2.5">
            {group.items.map((item) => {
              const meta = getCategoryMeta(item.category || 'other');
              const time = item.date
                ? formatTransactionTime(item.date, locale, timeZone)
                : '';
              const amountColor =
                item.direction === 'credit'
                  ? 'var(--token-semantic-colors-feedback-success)'
                  : item.direction === 'debit'
                    ? 'var(--token-semantic-colors-feedback-danger)'
                    : 'var(--token-semantic-colors-text-primary)';

              return (
                <li
                  key={item.id}
                  className="relative grid grid-cols-[64px_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[104px_minmax(0,1fr)] sm:gap-3.5"
                >
                  <span
                    className="absolute left-0 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 rounded-full border-[3px]"
                    style={{
                      borderColor: 'var(--token-semantic-colors-interaction-primary-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                    }}
                    aria-hidden="true"
                  />
                  <time
                    className="whitespace-nowrap pl-5 pr-0.5 text-right font-mono text-[10px] font-medium sm:pl-6 sm:pr-1.5 sm:text-[11px]"
                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    dateTime={item.date}
                  >
                    {time}
                  </time>
                  <button
                    type="button"
                    onClick={() => onItemClick(item.source)}
                    data-expense-scroll-card={scrollFocusEffect ? '' : undefined}
                    className="flex min-h-[60px] min-w-0 items-center justify-between gap-2.5 rounded-[18px] border px-2.5 py-2 text-left transition-all hover:-translate-y-0.5 hover:shadow-md cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 sm:min-h-[62px] sm:gap-4 sm:px-3.5 sm:py-2.5"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                      boxShadow: 'var(--token-semantic-shadows-card)',
                      outlineColor: 'var(--token-semantic-colors-focus-ring)',
                    }}
                    aria-label={`${item.title}, ${item.amountDisplay ?? formatCurrency(item.amount, item.currency)}. ${item.detail || item.categoryLabel || meta.label}.`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
                      <span
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-base sm:h-10 sm:w-10 sm:text-lg"
                        style={{
                          backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                        }}
                        aria-hidden="true"
                      >
                        {item.emoji || meta.emoji}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className="line-clamp-2 text-[13px] font-bold leading-snug sm:truncate sm:text-sm"
                          style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                        >
                          {item.title}
                        </span>
                        <span
                          className="mt-0.5 block truncate text-[11px]"
                          style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                        >
                          {item.detail || item.categoryLabel || meta.label}
                        </span>
                      </span>
                    </div>

                    <div className="hidden md:flex shrink-0 items-center gap-1.5">
                      {item.payerLabel ? (
                        <span
                          className="rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                            borderColor: 'var(--token-semantic-colors-border-subtle)',
                            color: 'var(--token-semantic-colors-text-secondary)',
                          }}
                        >
                          Paid by {item.payerLabel}
                        </span>
                      ) : null}
                      {item.categoryLabel ? (
                        <span
                          className="rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                            borderColor: 'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 20%, transparent)',
                            color: 'var(--token-semantic-colors-interaction-primary-default)',
                          }}
                        >
                          {item.categoryLabel}
                        </span>
                      ) : null}
                      {typeof item.splitCount === 'number' && item.splitCount > 1 ? (
                        <span
                          className="rounded-full border px-2 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                            borderColor: 'var(--token-semantic-colors-border-subtle)',
                            color: 'var(--token-semantic-colors-text-tertiary)',
                          }}
                        >
                          {item.splitCount} split
                        </span>
                      ) : null}
                    </div>

                    <span className="flex shrink-0 flex-col items-end gap-1 text-right">
                      <span
                        className="text-sm font-extrabold tracking-tight sm:text-base"
                        style={{
                          color: amountColor,
                          fontFamily: 'var(--token-domain-typography-currency-family)',
                          fontVariantNumeric: 'var(--token-domain-typography-currency-variant)',
                        }}
                      >
                        {item.direction === 'credit' ? '+' : item.direction === 'debit' ? '−' : ''}
                        {item.amountDisplay ?? formatCurrency(item.amount, item.currency)}
                      </span>
                      {item.statusLabel ? (
                        <Badge
                          variant={item.statusVariant || 'neutral'}
                          size="sm"
                          label={item.statusLabel}
                        />
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      <LedgerPaginationFooter
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        onLoadMore={onLoadMore}
        summaryLabel={footerNote}
      />
    </div>
  );

  if (!contained) {
    return timelineBody;
  }

  return (
    <div
      className={`relative w-full rounded-2xl border p-4 sm:p-5 backdrop-blur-md${scrollFocusEffect ? ' expense-scroll-focus' : ''} ${containerClassName}`}
      style={{
        backgroundColor: 'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 86%, transparent)',
        borderColor: 'var(--token-semantic-colors-border-subtle)',
        boxShadow: 'var(--token-semantic-shadows-card)',
      }}
    >
      {timelineBody}
    </div>
  );
}
