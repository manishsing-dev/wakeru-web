'use client';

import Link from 'next/link';
import { useState } from 'react';
import { formatCurrency } from '@/lib/formatters';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import type { CommunityBlueprint } from '@/types/community.types';

const surface = {
  backgroundColor: 'var(--token-semantic-colors-surface-raised)',
  borderColor: 'var(--token-semantic-colors-border-subtle)',
  color: 'var(--token-semantic-colors-text-primary)',
};
const secondary = { color: 'var(--token-semantic-colors-text-secondary)' };

export function templateBudgetLabel(amount: unknown, currency: unknown, allowZero = false) {
  // Community estimate fields use hundredths of the major unit, including JPY
  // (BlueprintSanitizerService), unlike marketplace booking minor-unit quotes.
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0 ||
      (!allowZero && amount === 0) || typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
    return null;
  }
  return currency + ' ' + formatCurrency(amount / 100, currency);
}

export function templateTierLabel(value: unknown) {
  return value === 'BUDGET' ? 'Budget' : value === 'STANDARD' ? 'Standard' : value === 'LUXURY' ? 'Luxury' : null;
}

export function templateDestination(bp: CommunityBlueprint) {
  return [bp.destinationCity, bp.destinationState, bp.destinationCountry].filter(Boolean).join(', ');
}

function validCount(value: unknown, allowZero = false): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= (allowZero ? 0 : 1);
}

export interface TemplateFact {
  label: string;
  value: string;
  icon: AppIconName;
}

export function templateFacts(bp: CommunityBlueprint): TemplateFact[] {
  const stops = validCount(bp.stopCount, true) ? bp.stopCount :
    Array.isArray(bp.days) ? bp.days.reduce((sum, day) => sum + (Array.isArray(day.stops) ? day.stops.length : 0), 0) : null;
  const facts: TemplateFact[] = [];
  if (validCount(bp.durationDays)) facts.push({ label: 'Duration', value: bp.durationDays + (bp.durationDays === 1 ? ' day' : ' days'), icon: 'calendar' });
  if (stops !== null) facts.push({ label: 'Planned stops', value: stops + (stops === 1 ? ' stop' : ' stops'), icon: 'map-pin' });
  if (validCount(bp.recommendedGroupSize)) facts.push({ label: 'Suggested group', value: bp.recommendedGroupSize + (bp.recommendedGroupSize === 1 ? ' traveler' : ' travelers'), icon: 'users' });
  return facts;
}

export function TemplateCover({ coverPhotoUrl, title, className = '' }: { coverPhotoUrl?: string; title: string; className?: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const cover = coverPhotoUrl?.startsWith('https://') && coverPhotoUrl !== failedUrl ? coverPhotoUrl : null;
  return (
    <div className={`relative overflow-hidden ${className}`} style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}>
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt={title} className="absolute inset-0 h-full w-full object-cover" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailedUrl(cover)} />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center gap-2" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
          <AppIcon name="compass" size={42} />
          <span className="text-xs font-medium">Trip itinerary</span>
        </div>
      )}
    </div>
  );
}

export function TemplateCard({ template: bp }: { template: CommunityBlueprint }) {
  const destination = templateDestination(bp);
  const href = '/community/' + encodeURIComponent(bp.slug);
  const facts = templateFacts(bp);
  const budget = templateBudgetLabel(bp.estimatedTotalMinor, bp.currency);
  const tier = templateTierLabel(bp.budgetTier);
  const tags = Array.isArray(bp.tags) ? bp.tags.filter(tag => typeof tag === 'string' && tag.trim()).slice(0, 2) : [];
  return (
    <article aria-label={bp.title} className="flex w-full min-w-0 max-w-[20rem] flex-col overflow-hidden rounded-2xl border p-2 shadow-sm transition-shadow hover:shadow-md"
      style={surface}>
      <div className="relative">
        <TemplateCover coverPhotoUrl={bp.coverPhotoUrl} title={destination || bp.title} className="h-32 rounded-xl sm:h-36" />
        {tier && <span className="absolute left-2 top-2 rounded-full px-2.5 py-1 text-xs font-semibold shadow-sm" style={surface}>{tier}</span>}
        {bp.hasWakeruVendors === true && <span className="absolute right-2 top-2 rounded-full px-2 py-1 text-xs font-medium shadow-sm" style={surface}>Partners</span>}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-1.5 pb-1 pt-2.5 [overflow-wrap:anywhere]">
        {destination && <p className="flex items-start gap-1 text-xs font-medium" style={secondary}><AppIcon name="map-pin" size={13} className="mt-0.5 shrink-0" />{destination}</p>}
        <h2 className="line-clamp-2 text-base font-bold leading-snug">{bp.title}</h2>
        {facts.length > 0 && (
          <div className="flex flex-wrap gap-x-2.5 gap-y-1 border-y py-1.5 text-xs font-medium" style={{ borderColor: surface.borderColor }}>
            {facts.map(fact => <span key={fact.label} className="inline-flex items-center gap-1.5" title={fact.label}><AppIcon name={fact.icon} size={13} />{fact.value}</span>)}
          </div>
        )}
        {bp.summary && <p className="line-clamp-2 text-xs leading-relaxed" style={secondary}>{bp.summary}</p>}
        {tags.length > 0 && <div className="flex flex-wrap gap-1.5">{tags.map((tag, index) => <span key={index} className="max-w-full truncate rounded-md px-1.5 py-0.5 text-xs" style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)', ...secondary }}>{tag}</span>)}</div>}
        <div className="mt-auto flex items-start justify-between gap-2 pt-1">
          <div className="min-w-0">
            {budget ? <><p className="text-[11px]" style={secondary}>Estimated total</p><p className="text-sm font-bold tabular-nums">{budget}</p></> : <p className="text-xs font-semibold" style={secondary}>Budget not provided</p>}
          </div>
          {bp.creatorSnapshot?.displayName && <p className="max-w-[42%] text-right text-[11px] leading-snug" style={secondary}>By {bp.creatorSnapshot.displayName}</p>}
        </div>
        <div className="flex items-center gap-2 pt-1">
          <Link href={href + '?use=1'} aria-label={'Use template ' + bp.title}
            className="flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-xl px-2 text-center text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{ backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)', color: 'var(--token-semantic-colors-interaction-on-primary)' }}>Use Template</Link>
          <Link href={href} aria-label={'Preview ' + bp.title}
            className="flex min-h-11 items-center justify-center rounded-xl border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{ borderColor: 'var(--token-semantic-colors-border-default)', color: 'var(--token-semantic-colors-text-primary)' }}>Preview</Link>
        </div>
      </div>
    </article>
  );
}
