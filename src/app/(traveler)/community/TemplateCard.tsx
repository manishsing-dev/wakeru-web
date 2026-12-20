'use client';

import Link from 'next/link';
import { useState } from 'react';
import { formatCurrency } from '@/lib/formatters';
import type { CommunityBlueprint } from '@/types/community.types';

export function TemplateCard({ template: bp }: { template: CommunityBlueprint }) {
  const [failed, setFailed] = useState(false);
  const destination = [bp.destinationCity, bp.destinationState, bp.destinationCountry].filter(Boolean).join(', ');
  const href = '/community/' + encodeURIComponent(bp.slug);
  const cover = bp.coverPhotoUrl?.startsWith('https://') && !failed ? bp.coverPhotoUrl : null;
  const facts = [
    bp.durationDays > 0 && bp.durationDays + (bp.durationDays === 1 ? ' day' : ' days'),
    typeof bp.stopCount === 'number' && bp.stopCount + (bp.stopCount === 1 ? ' stop' : ' stops'),
    bp.recommendedGroupSize > 0 && bp.recommendedGroupSize + (bp.recommendedGroupSize === 1 ? ' traveler' : ' travelers'),
  ].filter(Boolean);
  return (
    <article className="relative flex min-w-0 flex-col overflow-hidden rounded-2xl border shadow-sm transition-shadow hover:shadow-md"
      style={{ background: 'var(--token-semantic-colors-surface-raised)', borderColor: 'var(--token-semantic-colors-border-subtle)', color: 'var(--token-semantic-colors-text-primary)' }}>
      <div className="relative aspect-video overflow-hidden bg-teal-900">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt={destination || bp.title} className="h-full w-full object-cover" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        ) : (
          <svg aria-hidden="true" viewBox="0 0 320 180" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
            <path fill="#98cdc2" d="M0 0H320V180H0z" />
            <circle cx="233" cy="48" r="23" fill="#ffe7ac" />
            <path fill="#558e85" d="M0 96 74 34 147 109 192 76 320 147V180H0z" />
            <path fill="#276564" d="M0 123 76 88 148 134 272 67 320 94V180H0z" />
            <path fill="#13484e" d="M0 139Q78 97 167 149T320 122V180H0z" />
            <path fill="none" stroke="#fbefc1" strokeWidth="2" strokeDasharray="5 5" d="M28 142Q48 86 115 122T272 100" />
            <circle cx="28" cy="142" r="5" fill="#fbefc1" /><circle cx="272" cy="100" r="5" fill="#fbefc1" />
          </svg>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4 [overflow-wrap:anywhere]">
        {destination && <p className="text-xs font-semibold tracking-wide">{destination}</p>}
        <h2 className="text-lg font-bold leading-tight">{bp.title}</h2>
        <p className="text-sm">{facts.join(' · ')}</p>
        <p className="line-clamp-3 text-sm" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>{bp.summary}</p>
        {bp.creatorSnapshot?.displayName && <p className="text-xs">By {bp.creatorSnapshot.displayName}</p>}
        <div className="mt-auto pt-3 text-sm font-semibold">
          {bp.estimatedTotalMinor > 0 && bp.currency
            ? 'Estimated total · ' + bp.currency + ' ' + formatCurrency(bp.estimatedTotalMinor / 100, bp.currency)
            : 'Budget not provided'}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <Link href={href + '?use=1'} aria-label={'Use template ' + bp.title}
            className="relative z-10 flex min-h-11 flex-1 items-center justify-center rounded-xl bg-teal-800 px-2 text-sm font-semibold text-white hover:bg-teal-900 focus-visible:ring-2">Use Template</Link>
          <Link href={href} aria-label={'Preview ' + bp.title}
            className="flex min-h-11 items-center rounded-xl border px-3 text-sm font-semibold after:absolute after:inset-0 focus-visible:ring-2">Preview</Link>
        </div>
      </div>
    </article>
  );
}
