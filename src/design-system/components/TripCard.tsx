'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { formatCurrency, formatDateRange } from '@/lib/formatters';
import { getTripCoverImage, GUARANTEED_FALLBACK_COVER } from '@/lib/tripImage';
import { useThemeStore } from '@/stores/theme.store';
import { AppIcon } from './AppIcon';
import { Badge, type BadgeVariant } from './Badge';
import { AvatarGroup } from './Primitives';

export interface TripCardMember {
  userId?: string;
  name?: string;
  displayName?: string;
  avatarUrl?: string;
  photoURL?: string;
  avatar?: string;
  isActive?: boolean;
}

export interface TripCardData {
  id?: string;
  _id?: string;
  tripId?: string;
  name?: string;
  title?: string;
  destination?: string;
  coverImage?: string;
  coverPhoto?: string;
  startDate?: string;
  endDate?: string;
  status?: string;
  baseCurrency?: string;
  currency?: string;
  totalBudget?: number;
  budget?: number;
  totalSpent?: number;
  totalSpentBase?: number;
  members?: TripCardMember[];
  memberPreviews?: TripCardMember[];
  memberCount?: number;
  stops?: unknown[];
}

export interface TripCardProps {
  trip: TripCardData;
  className?: string;
  /** Wide composition is opt-in; trip portfolio retains its existing cards. */
  presentation?: 'portrait' | 'dashboard';
  /** Dashboard selection/finance controls use the exact same card layout. */
  selected?: boolean;
  statusLabel?: string;
  fallbackCurrency?: string;
  onOpenTrip?: (id: string) => void;
  onOpenFinance?: () => void;
}

const STATUS_MAP: Record<string, { label: string; variant: BadgeVariant }> = {
  active: { label: 'Live', variant: 'success' },
  ongoing: { label: 'Live', variant: 'success' },
  planning: { label: 'Planning', variant: 'info' },
  planned: { label: 'Planning', variant: 'info' },
  upcoming: { label: 'Upcoming', variant: 'warning' },
  completed: { label: 'Done', variant: 'neutral' },
  cancelled: { label: 'Cancelled', variant: 'danger' },
  archived: { label: 'Archived', variant: 'neutral' },
};

/** A failed external cover can never leave a broken image icon; existing local artwork is the last fallback. */
function TripCover({ source }: { source: string }) {
  const [attempt, setAttempt] = useState(0);
  const sources = [...new Set([source, GUARANTEED_FALLBACK_COVER, '/heroImg.png'])];
  if (attempt >= sources.length) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={sources[attempt]} alt="" aria-hidden="true" loading="lazy" decoding="async"
      onError={() => setAttempt((previous) => previous + 1)}
      className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 motion-reduce:transition-none group-hover:scale-[1.035]" />
  );
}

export function TripCard({ trip, className = '', presentation = 'portrait', selected = false, statusLabel, fallbackCurrency = 'INR', onOpenTrip, onOpenFinance }: TripCardProps) {
  const dashboard = presentation === 'dashboard';
  const isDark = useThemeStore((store) => store.isDark);
  const tripId = trip.tripId || trip.id || trip._id || '';
  const title = trip.name || trip.title || 'Untitled Trip';
  const currency = trip.baseCurrency || trip.currency || fallbackCurrency;
  const rawBudget = trip.totalBudget ?? trip.budget ?? 0;
  const rawSpent = trip.totalSpent ?? trip.totalSpentBase ?? 0;
  const budget = Number.isFinite(rawBudget) && rawBudget > 0 ? rawBudget : 0;
  const spent = Number.isFinite(rawSpent) ? rawSpent : 0;
  const status = (trip.status || 'planning').toLowerCase();
  const currentStatus = STATUS_MAP[status] || { label: status, variant: 'neutral' as BadgeVariant };
  const statusVariant = statusLabel === 'Completed' ? 'neutral' : statusLabel === 'Planning' ? 'info' : statusLabel === 'Last day' ? 'warning' : statusLabel === 'Active' ? 'success' : currentStatus.variant;
  const members = (trip.members?.length ? trip.members.filter(member => member.isActive !== false) : trip.memberPreviews) ?? [];
  const memberCount = Math.max(0, trip.memberCount ?? members.length);
  const memberSummary = `${memberCount} traveler${memberCount === 1 ? '' : 's'}`;
  const cover = getTripCoverImage({
    _id: trip._id, id: tripId,
    title: [title, trip.destination].filter(Boolean).join(' '),
    coverImage: trip.coverImage || trip.coverPhoto,
    stops: (trip.stops ?? []).map(stop => typeof stop === 'string' ? stop : stop && typeof stop === 'object' ? ('name' in stop && typeof stop.name === 'string' ? stop.name : 'title' in stop && typeof stop.title === 'string' ? stop.title : '') : '').filter(Boolean),
  });
  const dates = formatDateRange(trip.startDate, trip.endDate);
  const percentage = budget > 0 ? Math.max(0, Math.round((spent / budget) * 100)) : 0;
  const visualPercent = Math.min(100, percentage);
  const fill = percentage >= 100 ? 'var(--token-semantic-colors-feedback-danger)' : percentage >= 80 ? 'var(--token-semantic-colors-feedback-warning)' : 'var(--token-semantic-colors-feedback-success)';
  const surface = 'var(--token-semantic-colors-surface-raised)';
  const text = isDark ? '#f8fafc' : 'var(--token-semantic-colors-text-primary)';
  const secondary = isDark ? '#d5e0e6' : 'var(--token-semantic-colors-text-secondary)';
  const line = isDark ? 'rgba(255,255,255,.16)' : 'var(--token-semantic-colors-border-subtle)';
  const primary = isDark ? '#b1f0d4' : 'var(--token-semantic-colors-text-link)';
  const coverBackdrop = 'linear-gradient(145deg, #275b65, #10293b 70%, #446351)';
  const actionClass = 'absolute inset-0 z-20 rounded-[24px] focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[var(--token-semantic-colors-focus-ring)]';

  return (
    <article data-trip-card data-trip-card-mode={isDark ? 'immersive' : 'light'} data-trip-card-presentation={presentation} className={`group relative isolate flex h-full min-w-0 flex-col overflow-hidden rounded-[24px] border p-1.5 transition-[box-shadow,border-color] motion-reduce:transition-none ${dashboard ? 'sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-2 xl:min-h-[228px]' : ''} ${className}`}
      style={{ backgroundColor: isDark ? '#13262d' : surface, borderColor: selected ? 'var(--token-semantic-colors-interaction-primary-default)' : line, boxShadow: 'var(--token-semantic-shadows-trip-card)' }}>
      <div aria-hidden="true" className={`absolute overflow-hidden ${isDark ? 'inset-0 rounded-[23px]' : 'inset-x-1.5 top-1.5 rounded-[19px] h-[174px] sm:h-[186px]'} ${dashboard ? 'sm:inset-y-1.5 sm:left-1.5 sm:right-[60%] sm:h-auto sm:rounded-[19px]' : ''}`} style={{ background: coverBackdrop }}>
        <TripCover key={cover} source={cover} />
        <div className="absolute inset-0" style={{ background: isDark ? 'linear-gradient(180deg,rgba(8,24,32,.14),rgba(8,24,32,.18) 22%,rgba(8,24,32,.83) 39%,rgba(6,19,25,.98) 76%)' : 'linear-gradient(180deg,rgba(12,26,34,.10),transparent 65%)' }} />
      </div>
      <div className={`relative z-10 flex min-h-[154px] flex-none items-start justify-between gap-2 p-3 sm:min-h-[168px] ${dashboard ? 'sm:col-start-1 sm:row-start-1 sm:min-h-0 sm:flex-wrap sm:content-start sm:gap-1.5 sm:p-2.5' : ''}`} aria-label={`${statusLabel ?? currentStatus.label}, ${currency}`}>
        <Badge variant={statusVariant} size="sm">{statusLabel ?? currentStatus.label}</Badge>
        <span className="shrink-0 rounded-full border border-white/35 bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-white">{currency}</span>
      </div>

      <div className={`relative -mt-5 flex min-w-0 flex-1 flex-col ${isDark ? 'rounded-none' : 'rounded-t-[22px] rounded-b-[18px]'} px-3.5 pb-3 pt-3.5 sm:px-4 ${dashboard ? 'sm:col-start-2 sm:row-start-1 sm:mt-0 sm:rounded-[18px] sm:px-2.5 sm:pt-2.5' : ''}`} style={{ background: isDark ? 'linear-gradient(180deg,rgba(8,24,32,0),rgba(8,24,32,.66) 45%,rgba(8,24,32,.86))' : surface, color: text }}>
        <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium" style={{ color: secondary }}>
          <AppIcon name="calendar" size={13} className="shrink-0" />
          <span className="min-w-0 truncate" title={dates}>{dates}</span>
        </div>
        <h3 title={title} className={`mt-1 min-h-[2.6em] overflow-hidden text-[17px] font-bold leading-[1.3] tracking-tight line-clamp-2 [overflow-wrap:anywhere] ${dashboard ? 'sm:min-h-0 sm:text-lg' : ''}`} style={{ color: text }}>{title}</h3>
        {trip.destination && <p className="mt-0.5 truncate text-xs" style={{ color: secondary }} title={trip.destination}>{trip.destination}</p>}

        <div className={'mb-3 mt-3 space-y-1.5 border-t pt-2.5' + (dashboard ? ' sm:flex sm:flex-1 sm:flex-col sm:justify-center' : '')} style={{ borderColor: line }}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium" style={{ color: secondary }}>Spent</p>
              <p className="text-base font-bold tabular-nums [overflow-wrap:anywhere]" style={{ color: text, fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(spent, currency)}</p>
            </div>
            <div className="min-w-0 max-w-[52%] text-right text-xs [overflow-wrap:anywhere]" style={{ color: secondary }}>
              {budget > 0 ? <><p>Budget</p><p className="font-semibold tabular-nums" style={{ color: text }}>{formatCurrency(budget, currency)}</p></> : 'No budget set'}
            </div>
          </div>
          {budget > 0 && <div className="flex items-center gap-2"><div role="progressbar" aria-label="Budget spent" aria-valuemin={0} aria-valuemax={100} aria-valuenow={visualPercent} aria-valuetext={`${percentage}% spent`} className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full" style={{ backgroundColor: isDark ? '#ffffff28' : 'var(--token-semantic-colors-surface-sunken)' }}><div className="h-full rounded-full" style={{ width: `${visualPercent}%`, backgroundColor: fill }} /></div><span className="text-[11px] font-semibold tabular-nums" style={{ color: secondary }}>{percentage}%</span></div>}
        </div>

        <div className="mt-auto flex min-w-0 flex-wrap items-center justify-between gap-2 border-t pt-2.5" style={{ borderColor: line }}>
          <div className="flex min-w-0 items-center gap-2" title={memberSummary}>
            {members.length ? <AvatarGroup urls={members.map(member => member.photoURL || member.avatarUrl || member.avatar || '')} names={members.map(member => member.displayName || member.name || 'Traveler')} max={3} size="xs" /> : <AppIcon name="users" size={16} color={secondary} />}
            <span className="text-[11px] font-medium" style={{ color: secondary }}>{memberSummary}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {tripId && <span aria-hidden="true" className="flex items-center gap-1 text-xs font-semibold" style={{ color: primary }}>View hub <AppIcon name="arrow-up-right" size={14} /></span>}
            {onOpenFinance && <button type="button" className="relative z-30 inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-opacity hover:opacity-75 focus-visible:outline-2" style={{ borderColor: line, color: primary, backgroundColor: isDark ? '#18333d' : surface }} aria-label={`Open finance overview for ${title}`} onClick={onOpenFinance}><AppIcon name="bar-chart-2" size={16} /></button>}
          </div>
        </div>
      </div>
      {tripId && (onOpenTrip ? <button type="button" aria-label={`Open trip ${title}`} onClick={() => onOpenTrip(tripId)} className={`${actionClass} cursor-pointer`} /> : <Link href={`/trips/${tripId}`} aria-label={`Open trip ${title}`} className={actionClass} />)}
    </article>
  );
}

export default TripCard;
