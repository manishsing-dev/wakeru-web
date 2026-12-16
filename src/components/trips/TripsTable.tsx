'use client';

import React, { useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { formatCurrency, formatDateRange } from '@/lib/formatters';
import { getTripCoverImage, GUARANTEED_FALLBACK_COVER } from '@/lib/tripImage';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge, type BadgeVariant } from '@/design-system/components/Badge';
import type { TripCardData } from '@/design-system/components/TripCard';
import styles from './TripsTable.module.css';

type SortKey = 'title' | 'startDate' | 'spent' | 'budget';
type SortDirection = 'asc' | 'desc';

const STATUS_BADGE_MAP: Record<string, { label: string; variant: BadgeVariant }> = {
  active: { label: 'Live', variant: 'success' },
  ongoing: { label: 'Live', variant: 'success' },
  planning: { label: 'Planning', variant: 'info' },
  planned: { label: 'Planning', variant: 'info' },
  upcoming: { label: 'Upcoming', variant: 'warning' },
  completed: { label: 'Done', variant: 'neutral' },
  cancelled: { label: 'Cancelled', variant: 'danger' },
  archived: { label: 'Archived', variant: 'neutral' },
};

function TripThumb({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={failed ? GUARANTEED_FALLBACK_COVER : src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="h-9 w-9 shrink-0 rounded-lg object-cover border"
      style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
    />
  );
}

function getTripValues(trip: TripCardData) {
  const tripId = trip.tripId || trip.id || trip._id || '';
  const title = trip.name || trip.title || 'Untitled Trip';
  const currency = trip.baseCurrency || trip.currency || 'INR';
  const rawBudget = trip.totalBudget ?? trip.budget ?? 0;
  const rawSpent = trip.totalSpent ?? trip.totalSpentBase ?? 0;
  const budget = Number.isFinite(rawBudget) && rawBudget > 0 ? rawBudget : 0;
  const spent = Number.isFinite(rawSpent) ? rawSpent : 0;
  const status = (trip.status || 'planning').toLowerCase();
  const statusInfo = STATUS_BADGE_MAP[status] || {
    label: status,
    variant: 'neutral' as BadgeVariant,
  };
  const members =
    (trip.members?.length
      ? trip.members.filter((m) => m.isActive !== false)
      : trip.memberPreviews) ?? [];
  const memberCount = Math.max(0, trip.memberCount ?? members.length);
  const cover = getTripCoverImage({
    _id: trip._id,
    id: tripId,
    title: [title, trip.destination].filter(Boolean).join(' '),
    coverImage: trip.coverImage || trip.coverPhoto,
    stops: (trip.stops ?? [])
      .map((stop) =>
        typeof stop === 'string'
          ? stop
          : stop && typeof stop === 'object'
            ? 'name' in stop && typeof stop.name === 'string'
              ? stop.name
              : 'title' in stop && typeof stop.title === 'string'
                ? stop.title
                : ''
            : '',
      )
      .filter(Boolean),
  });
  const dates = formatDateRange(trip.startDate, trip.endDate);
  const percent = budget > 0 ? Math.min(100, Math.max(0, Math.round((spent / budget) * 100))) : 0;

  return {
    tripId,
    title,
    currency,
    budget,
    spent,
    statusInfo,
    memberCount,
    cover,
    dates,
    percent,
  };
}

export type TripsViewMode = 'cards' | 'table';

export function TripsViewModeToggle({
  value,
  onChange,
}: {
  value: TripsViewMode;
  onChange: (mode: TripsViewMode) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Trips display view"
      className="inline-flex shrink-0 items-center gap-1 rounded-full border p-1"
      style={{
        borderColor: 'var(--token-semantic-colors-border-subtle)',
        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
      }}
    >
      {(
        [
          { key: 'cards', label: 'Cards', icon: 'layout-grid' },
          { key: 'table', label: 'Table', icon: 'table-2' },
        ] as const
      ).map((item) => {
        const active = value === item.key;
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.key)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors"
            style={{
              backgroundColor: active
                ? 'var(--token-semantic-colors-interaction-primary-default)'
                : 'transparent',
              color: active
                ? 'var(--token-semantic-colors-interaction-on-primary)'
                : 'var(--token-semantic-colors-text-secondary)',
            }}
          >
            <AppIcon name={item.icon} size={13} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface TripsTableProps {
  trips: TripCardData[];
  caption?: string;
}

export function TripsTable({
  trips,
  caption = 'Trips overview table',
}: TripsTableProps) {
  const captionId = useId();
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>('asc');

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'title' ? 'asc' : 'desc');
    }
  };

  const sortedTrips = useMemo(() => {
    if (!sortKey) return trips;
    const copy = [...trips];
    copy.sort((a, b) => {
      const av = getTripValues(a);
      const bv = getTripValues(b);
      let cmp = 0;
      if (sortKey === 'title') {
        cmp = av.title.localeCompare(bv.title);
      } else if (sortKey === 'startDate') {
        const at = a.startDate ? new Date(a.startDate).getTime() : 0;
        const bt = b.startDate ? new Date(b.startDate).getTime() : 0;
        cmp = at - bt;
      } else if (sortKey === 'spent') {
        cmp = av.spent - bv.spent;
      } else if (sortKey === 'budget') {
        cmp = av.budget - bv.budget;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [trips, sortKey, sortDir]);

  const sortIcon = (key: SortKey) => {
    if (sortKey !== key) return 'arrow-up-down';
    return sortDir === 'asc' ? 'arrow-up' : 'arrow-down';
  };

  const ariaSort = (key: SortKey): 'ascending' | 'descending' | 'none' => {
    if (sortKey !== key) return 'none';
    return sortDir === 'asc' ? 'ascending' : 'descending';
  };

  return (
    <div
      tabIndex={0}
      role="region"
      aria-labelledby={captionId}
      className={styles.tableWrapper}
    >
      <table className={styles.table}>
        <caption id={captionId} className="sr-only">
          {caption}
        </caption>
        <thead className={styles.thead}>
          <tr>
            <th scope="col" className={styles.thCol} aria-sort={ariaSort('title')}>
              <button
                type="button"
                onClick={() => toggleSort('title')}
                className="inline-flex cursor-pointer items-center gap-1.5 font-bold uppercase hover:opacity-80"
              >
                <span>Trip</span>
                <AppIcon name={sortIcon('title')} size={12} />
              </button>
            </th>
            <th scope="col" className={styles.thCol}>
              Status
            </th>
            <th scope="col" className={styles.thCol} aria-sort={ariaSort('startDate')}>
              <button
                type="button"
                onClick={() => toggleSort('startDate')}
                className="inline-flex cursor-pointer items-center gap-1.5 font-bold uppercase hover:opacity-80"
              >
                <span>Dates</span>
                <AppIcon name={sortIcon('startDate')} size={12} />
              </button>
            </th>
            <th scope="col" className={styles.thCol}>
              Travelers
            </th>
            <th
              scope="col"
              className={`${styles.thCol} ${styles.thColNumeric}`}
              aria-sort={ariaSort('spent')}
            >
              <button
                type="button"
                onClick={() => toggleSort('spent')}
                className="inline-flex cursor-pointer items-center justify-end gap-1.5 font-bold uppercase hover:opacity-80"
              >
                <span>Spent</span>
                <AppIcon name={sortIcon('spent')} size={12} />
              </button>
            </th>
            <th
              scope="col"
              className={`${styles.thCol} ${styles.thColNumeric}`}
              aria-sort={ariaSort('budget')}
            >
              <button
                type="button"
                onClick={() => toggleSort('budget')}
                className="inline-flex cursor-pointer items-center justify-end gap-1.5 font-bold uppercase hover:opacity-80"
              >
                <span>Budget</span>
                <AppIcon name={sortIcon('budget')} size={12} />
              </button>
            </th>
            <th scope="col" className={`${styles.thCol} ${styles.thColNumeric}`}>
              Action
            </th>
          </tr>
        </thead>
        <tbody className={styles.tbody}>
          {sortedTrips.map((trip) => {
            const v = getTripValues(trip);
            return (
              <tr key={v.tripId || v.title} className={styles.row}>
                <th scope="row" className={styles.rowHeader}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TripThumb src={v.cover} />
                    <div className="min-w-0 flex-1">
                      {v.tripId ? (
                        <Link
                          href={`/trips/${v.tripId}`}
                          title={v.title}
                          className="block truncate text-sm font-bold hover:underline"
                          style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                        >
                          {v.title}
                        </Link>
                      ) : (
                        <span
                          title={v.title}
                          className="block truncate text-sm font-bold"
                          style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                        >
                          {v.title}
                        </span>
                      )}
                      {trip.destination ? (
                        <span
                          title={trip.destination}
                          className="block truncate text-xs font-normal"
                          style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                        >
                          {trip.destination}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </th>

                <td className={styles.cell}>
                  <Badge variant={v.statusInfo.variant} size="sm">
                    {v.statusInfo.label}
                  </Badge>
                </td>

                <td
                  className={styles.cell}
                  style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                >
                  {v.dates || 'Dates TBD'}
                </td>

                <td className={styles.cell}>
                  <span
                    className="inline-flex items-center gap-1.5 text-xs font-medium"
                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                  >
                    <AppIcon name="users" size={13} />
                    <span>
                      {v.memberCount} {v.memberCount === 1 ? 'traveler' : 'travelers'}
                    </span>
                  </span>
                </td>

                <td className={`${styles.cell} ${styles.cellNumeric} font-bold`}>
                  {formatCurrency(v.spent, v.currency)}
                </td>

                <td className={`${styles.cell} ${styles.cellNumeric}`}>
                  {v.budget > 0 ? (
                    <div className="inline-flex flex-col items-end gap-1">
                      <span className="text-xs font-semibold">
                        {formatCurrency(v.budget, v.currency)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <div
                          className="h-1.5 w-16 overflow-hidden rounded-full"
                          style={{
                            backgroundColor:
                              'var(--token-semantic-colors-surface-sunken)',
                          }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${v.percent}%`,
                              backgroundColor:
                                v.percent >= 100
                                  ? 'var(--token-semantic-colors-feedback-danger)'
                                  : v.percent >= 80
                                    ? 'var(--token-semantic-colors-feedback-warning)'
                                    : 'var(--token-semantic-colors-feedback-success)',
                            }}
                          />
                        </div>
                        <span
                          className="text-[10px] font-semibold tabular-nums"
                          style={{
                            color: 'var(--token-semantic-colors-text-tertiary)',
                          }}
                        >
                          {v.percent}%
                        </span>
                      </div>
                    </div>
                  ) : (
                    <span
                      className="text-xs"
                      style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                    >
                      No budget
                    </span>
                  )}
                </td>

                <td className={`${styles.cell} ${styles.cellNumeric}`}>
                  {v.tripId ? (
                    <Link
                      href={`/trips/${v.tripId}`}
                      className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition-colors hover:bg-surface-muted"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-default)',
                        color: 'var(--token-semantic-colors-interaction-primary-default)',
                      }}
                    >
                      <span>Open</span>
                      <AppIcon name="arrow-up-right" size={13} />
                    </Link>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
