'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { DashboardTripPreview } from '@/api/dashboard';
import type { ITrip } from '@/types/trip.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { Skeleton } from '@/design-system/components/Feedback';
import { TripCard } from '@/design-system/components/TripCard';
import { Typography } from '@/design-system/components/Typography';

export interface TripCarouselProps {
  trips: Array<ITrip & DashboardTripPreview>;
  isActiveList: boolean;
  baseCurrency: string;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  onOpenTrip: (id: string) => void;
  onOpenFinance: () => void;
  onCreateTrip: () => void;
  onSeeAll: () => void;
}

export function TripCarousel({
  trips,
  isActiveList,
  baseCurrency,
  isLoading = false,
  isError = false,
  onRetry,
  onOpenTrip,
  onOpenFinance,
  onCreateTrip,
  onSeeAll,
}: TripCarouselProps) {
  const headingId = useId();
  const trackRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const programmaticScroll = useRef<number | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const count = trips.length;
  const hasMultiple = count > 1;
  const clampedActiveIndex = Math.min(activeIndex, Math.max(0, count - 1));

  const scrollToIndex = useCallback((index: number) => {
    const container = trackRef.current;
    const target = cardRefs.current[index];
    if (!container || !target) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const left = Math.max(0, Math.min(target.offsetLeft - container.offsetLeft, container.scrollWidth - container.clientWidth));
    programmaticScroll.current = Math.abs(container.scrollLeft - left) > 1 ? left : null;
    container.scrollTo({
      left,
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
    setActiveIndex(index);
  }, []);

  useEffect(() => {
    const container = trackRef.current;
    if (!container || !hasMultiple) return;

    let rafId = 0;
    const handleScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const scrollLeft = container.scrollLeft;
        if (programmaticScroll.current !== null) {
          if (Math.abs(scrollLeft - programmaticScroll.current) <= 2) programmaticScroll.current = null;
          return;
        }
        let closestIdx = 0;
        let minDistance = Infinity;
        for (let i = 0; i < count; i += 1) {
          const el = cardRefs.current[i];
          if (!el) continue;
          const dist = Math.abs(el.offsetLeft - container.offsetLeft - scrollLeft);
          if (dist < minDistance) {
            minDistance = dist;
            closestIdx = i;
          }
        }
        setActiveIndex(closestIdx);
      });
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      container.removeEventListener('scroll', handleScroll);
    };
  }, [count, hasMultiple]);

  const hasPlanningTrips = trips.some((t) => {
    const rawStatus = (t.status || '').toLowerCase();
    return rawStatus === 'planning' || rawStatus === 'planned';
  });
  const sectionTitle =
    count > 1
      ? isActiveList
        ? hasPlanningTrips
          ? 'Open & Planning Trips'
          : 'Active Trips'
        : 'Recent Trips'
      : isActiveList
        ? hasPlanningTrips
          ? 'Planned Trip'
          : 'Upcoming Trip'
        : 'Recent Trip';

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-1 flex-col gap-2.5">
      {/* Section Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border px-3 py-2"
        style={{
          borderRadius: 'var(--token-semantic-radii-control)',
          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
          borderColor: 'var(--token-semantic-colors-border-subtle)',
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <AppIcon
            name="briefcase"
            size={16}
            color="var(--token-semantic-colors-interaction-primary-default)"
          />
          <Typography
            id={headingId}
            variant="title"
            weight="bold"
            color="textPrimary"
            truncate
          >
            {sectionTitle}
          </Typography>
          {count > 0 ? (
            <Badge variant="neutral" size="sm" label={String(count)} />
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {hasMultiple ? (
            <div className="mr-1 hidden items-center gap-1 sm:flex">
              <button
                type="button"
                onClick={() => scrollToIndex(Math.max(0, clampedActiveIndex - 1))}
                disabled={clampedActiveIndex === 0}
                aria-label="Previous trip"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-35"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                <AppIcon name="chevron-left" size={14} />
              </button>
              <button
                type="button"
                onClick={() =>
                  scrollToIndex(Math.min(count - 1, clampedActiveIndex + 1))
                }
                disabled={clampedActiveIndex >= count - 1}
                aria-label="Next trip"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-35"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                <AppIcon name="chevron-right" size={14} />
              </button>
            </div>
          ) : null}

          <button
            type="button"
            onClick={onSeeAll}
            className="inline-flex cursor-pointer items-center gap-1 px-2 py-1 text-xs font-semibold transition-opacity hover:opacity-80"
            style={{
              borderRadius: 'var(--token-semantic-radii-control)',
              color: 'var(--token-semantic-colors-text-link)',
            }}
          >
            <span>See All</span>
            <AppIcon name="arrow-right" size={14} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <Skeleton height={180} />
      ) : isError ? (
        <Card variant="outlined" padding="md">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <AppIcon
                name="circle-alert"
                size={18}
                color="var(--token-semantic-colors-feedback-danger)"
              />
              <Typography variant="bodySm" color="textSecondary" truncate>
                Could not load trips right now.
              </Typography>
            </div>
            {onRetry ? (
              <Button variant="outline" size="sm" onClick={onRetry}>
                Retry
              </Button>
            ) : null}
          </div>
        </Card>
      ) : count === 0 ? (
        <Card variant="outlined" padding="md">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <div
                aria-hidden="true"
                className="inline-flex shrink-0 items-center justify-center rounded-full"
                style={{
                  width: 'var(--token-semantic-sizes-avatar-md)',
                  height: 'var(--token-semantic-sizes-avatar-md)',
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name="map" size={18} />
              </div>
              <div>
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  No active trips yet
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Create a trip to organize itineraries, split expenses, and track balances.
                </Typography>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={onCreateTrip}
              leftIcon={<AppIcon name="plus" size={15} />}
            >
              Create Trip
            </Button>
          </div>
        </Card>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div
            ref={trackRef}
            role={hasMultiple ? 'region' : undefined}
            aria-roledescription={hasMultiple ? 'carousel' : undefined}
            aria-label={hasMultiple ? 'Trips carousel' : undefined}
            tabIndex={hasMultiple ? 0 : undefined}
            onPointerDown={() => { programmaticScroll.current = null; }}
            onWheel={() => { programmaticScroll.current = null; }}
            onKeyDown={(e) => {
              if (!hasMultiple || e.target !== e.currentTarget) return;
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                scrollToIndex(Math.min(count - 1, clampedActiveIndex + 1));
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                scrollToIndex(Math.max(0, clampedActiveIndex - 1));
              }
            }}
            className={
              hasMultiple
                ? 'flex min-w-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto pb-1 scrollbar-none'
                : 'flex min-w-0 flex-1 w-full'
            }
            style={{
              overscrollBehaviorX: hasMultiple ? 'contain' : undefined,
              borderRadius: 'var(--token-semantic-radii-card)',
            }}
          >
            {trips.map((trip, index) => {
              const id = trip.tripId || trip._id || trip.id;
              const rawStatus = (trip.status || '').toLowerCase();
              const isPlanning = rawStatus === 'planning' || rawStatus === 'planned';
              const isEnded =
                !isActiveList ||
                rawStatus === 'completed' ||
                rawStatus === 'archived' ||
                (typeof trip.daysLeft === 'number' && trip.daysLeft < 0);
              const statusLabel = isEnded
                ? 'Completed'
                : isPlanning
                  ? 'Planning'
                  : trip.daysLeft === 0
                    ? 'Last day'
                    : 'Active';


              return (
                <div
                  key={id || `${trip.title}-${index}`}
                  ref={(el) => {
                    cardRefs.current[index] = el;
                  }}
                  className={
                    hasMultiple
                      ? 'flex w-[86%] min-w-0 shrink-0 snap-start flex-col sm:w-[92%]'
                      : 'flex min-w-0 flex-1 w-full flex-col'
                  }
                >
                  <TripCard
                    trip={trip}
                    presentation="dashboard"
                    selected={index === clampedActiveIndex && hasMultiple}
                    statusLabel={statusLabel}
                    fallbackCurrency={baseCurrency}
                    onOpenTrip={onOpenTrip}
                    onOpenFinance={onOpenFinance}
                  />
                </div>
              );
            })}
          </div>

          {hasMultiple ? (
            <div
              className="flex items-center justify-center gap-1 pt-0.5"
              role="tablist"
              aria-label="Trip slides"
            >
              {trips.map((trip, index) => {
                const isActive = index === clampedActiveIndex;
                return (
                  <button
                    key={`dot-${trip.tripId || trip._id || index}`}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={`View trip ${index + 1} of ${count}: ${trip.title}`}
                    onClick={() => scrollToIndex(index)}
                    className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full"
                  >
                    <span
                      aria-hidden="true"
                      className="h-1.5 rounded-full transition-all"
                      style={{
                        width: isActive ? '20px' : '6px',
                        backgroundColor: isActive
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-border-strong)',
                      }}
                    />
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

export default TripCarousel;// 'use client';

// import React, { useCallback, useEffect, useRef, useState } from 'react';
// import type { DashboardTripPreview } from '@/api/dashboard';
// import type { ITrip } from '@/types/trip.types';
// import { formatCurrency, formatDateRange } from '@/lib/formatters';
// import { getTripCoverImage, GUARANTEED_FALLBACK_COVER } from '@/lib/tripImage';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Skeleton } from '@/design-system/components/Feedback';
// import { GlassCard } from '@/design-system/components/GlassCard';
// import { AvatarGroup } from '@/design-system/components/Primitives';
// import { Typography } from '@/design-system/components/Typography';

// export interface TripCarouselProps {
//   trips: Array<ITrip & DashboardTripPreview>;
//   isActiveList: boolean;
//   baseCurrency: string;
//   isLoading?: boolean;
//   isError?: boolean;
//   onRetry?: () => void;
//   onOpenTrip: (id: string) => void;
//   onOpenFinance: () => void;
//   onCreateTrip: () => void;
//   onSeeAll: () => void;
// }

// export function TripCarousel({
//   trips,
//   isActiveList,
//   baseCurrency,
//   isLoading = false,
//   isError = false,
//   onRetry,
//   onOpenTrip,
//   onOpenFinance,
//   onCreateTrip,
//   onSeeAll,
// }: TripCarouselProps) {
//   const trackRef = useRef<HTMLDivElement>(null);
//   const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
//   const [activeIndex, setActiveIndex] = useState(0);

//   const count = trips.length;
//   const hasMultiple = count > 1;
//   const clampedActiveIndex = Math.min(activeIndex, Math.max(0, count - 1));

//   const scrollToIndex = useCallback(
//     (index: number) => {
//       const container = trackRef.current;
//       const target = cardRefs.current[index];
//       if (!container || !target) return;

//       const prefersReduced =
//         typeof window !== 'undefined' &&
//         typeof window.matchMedia === 'function' &&
//         window.matchMedia('(prefers-reduced-motion: reduce)').matches;

//       container.scrollTo({
//         left: target.offsetLeft - container.offsetLeft,
//         behavior: prefersReduced ? 'auto' : 'smooth',
//       });
//       setActiveIndex(index);
//     },
//     [],
//   );

//   useEffect(() => {
//     const container = trackRef.current;
//     if (!container || !hasMultiple) return;

//     let rafId = 0;
//     const handleScroll = () => {
//       cancelAnimationFrame(rafId);
//       rafId = requestAnimationFrame(() => {
//         const scrollLeft = container.scrollLeft;
//         let closestIdx = 0;
//         let minDistance = Infinity;
//         for (let i = 0; i < count; i += 1) {
//           const el = cardRefs.current[i];
//           if (!el) continue;
//           const dist = Math.abs(el.offsetLeft - container.offsetLeft - scrollLeft);
//           if (dist < minDistance) {
//             minDistance = dist;
//             closestIdx = i;
//           }
//         }
//         setActiveIndex(closestIdx);
//       });
//     };

//     container.addEventListener('scroll', handleScroll, { passive: true });
//     return () => {
//       cancelAnimationFrame(rafId);
//       container.removeEventListener('scroll', handleScroll);
//     };
//   }, [count, hasMultiple]);

//   const sectionTitle =
//     count > 1
//       ? isActiveList
//         ? 'Active Trips'
//         : 'Recent Trips'
//       : isActiveList
//         ? 'Upcoming Trip'
//         : 'Recent Trip';

//   return (
//     <section aria-labelledby="upcoming-trips-heading" className="space-y-2.5">
//       <div
//         className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 backdrop-blur-md"
//         style={{
//           backgroundColor: 'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 82%, transparent)',
//           borderColor: 'var(--token-semantic-colors-border-subtle)',
//         }}
//       >
//         <div className="flex items-center gap-2 min-w-0">
//           <AppIcon
//             name="briefcase"
//             size={16}
//             color="var(--token-semantic-colors-interaction-primary-default)"
//           />
//           <Typography
//             id="upcoming-trips-heading"
//             variant="title"
//             weight="bold"
//             color="textPrimary"
//             truncate
//           >
//             {sectionTitle}
//           </Typography>
//           {count > 0 ? (
//             <Badge variant="neutral" size="sm" label={String(count)} />
//           ) : null}
//         </div>

//         <div className="flex items-center gap-1.5 shrink-0">
//           {hasMultiple ? (
//             <div className="hidden sm:flex items-center gap-1 mr-1">
//               <button
//                 type="button"
//                 onClick={() => scrollToIndex(Math.max(0, clampedActiveIndex - 1))}
//                 disabled={clampedActiveIndex === 0}
//                 aria-label="Previous trip"
//                 className="inline-flex h-7 w-7 items-center justify-center rounded-full border transition-opacity cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border-default)',
//                   backgroundColor: 'var(--token-semantic-colors-surface-raised)',
//                   color: 'var(--token-semantic-colors-text-secondary)',
//                 }}
//               >
//                 <AppIcon name="chevron-left" size={14} />
//               </button>
//               <button
//                 type="button"
//                 onClick={() =>
//                   scrollToIndex(Math.min(count - 1, clampedActiveIndex + 1))
//                 }
//                 disabled={clampedActiveIndex >= count - 1}
//                 aria-label="Next trip"
//                 className="inline-flex h-7 w-7 items-center justify-center rounded-full border transition-opacity cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border-default)',
//                   backgroundColor: 'var(--token-semantic-colors-surface-raised)',
//                   color: 'var(--token-semantic-colors-text-secondary)',
//                 }}
//               >
//                 <AppIcon name="chevron-right" size={14} />
//               </button>
//             </div>
//           ) : null}

//           <button
//             type="button"
//             onClick={onSeeAll}
//             className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer rounded-lg px-1.5 py-1 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2"
//             style={{
//               color: 'var(--token-semantic-colors-text-link)',
//               outlineColor: 'var(--token-semantic-colors-focus-ring)',
//             }}
//           >
//             <span>See All</span>
//             <AppIcon name="arrow-right" size={14} />
//           </button>
//         </div>
//       </div>

//       {isLoading ? (
//         <Skeleton height={132} />
//       ) : isError ? (
//         <GlassCard variant="subtle" padding="md">
//           <div className="flex items-center justify-between gap-3">
//             <div className="flex items-center gap-2.5 min-w-0">
//               <AppIcon
//                 name="circle-alert"
//                 size={18}
//                 color="var(--token-semantic-colors-feedback-danger)"
//               />
//               <Typography variant="bodySm" color="textSecondary" truncate>
//                 Could not load trips right now.
//               </Typography>
//             </div>
//             {onRetry ? (
//               <Button variant="outline" size="sm" onClick={onRetry}>
//                 Retry
//               </Button>
//             ) : null}
//           </div>
//         </GlassCard>
//       ) : count === 0 ? (
//         <GlassCard variant="subtle" padding="md">
//           <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
//             <div className="flex items-center gap-3">
//               <div
//                 aria-hidden="true"
//                 className="inline-flex shrink-0 items-center justify-center rounded-full"
//                 style={{
//                   width: 'var(--token-semantic-sizes-avatar-md)',
//                   height: 'var(--token-semantic-sizes-avatar-md)',
//                   backgroundColor:
//                     'var(--token-semantic-colors-interaction-primary-soft)',
//                   color:
//                     'var(--token-semantic-colors-interaction-primary-default)',
//                 }}
//               >
//                 <AppIcon name="map" size={18} />
//               </div>
//               <div>
//                 <Typography variant="subtitle" weight="bold" color="textPrimary">
//                   No active trips yet
//                 </Typography>
//                 <Typography variant="caption" color="textSecondary">
//                   Create a trip to organize itineraries, split expenses, and track balances.
//                 </Typography>
//               </div>
//             </div>
//             <Button
//               variant="primary"
//               size="sm"
//               onClick={onCreateTrip}
//               leftIcon={<AppIcon name="plus" size={15} />}
//             >
//               Create Trip
//             </Button>
//           </div>
//         </GlassCard>
//       ) : (
//         <div className="space-y-2">
//           <div
//             ref={trackRef}
//             role={hasMultiple ? 'region' : undefined}
//             aria-roledescription={hasMultiple ? 'carousel' : undefined}
//             aria-label={hasMultiple ? 'Trips carousel' : undefined}
//             tabIndex={hasMultiple ? 0 : undefined}
//             onKeyDown={(e) => {
//               if (!hasMultiple) return;
//               if (e.key === 'ArrowRight') {
//                 e.preventDefault();
//                 scrollToIndex(Math.min(count - 1, clampedActiveIndex + 1));
//               } else if (e.key === 'ArrowLeft') {
//                 e.preventDefault();
//                 scrollToIndex(Math.max(0, clampedActiveIndex - 1));
//               }
//             }}
//             className={
//               hasMultiple
//                 ? 'flex snap-x snap-mandatory gap-3 overflow-x-auto scrollbar-none pb-1 focus-visible:outline-2 focus-visible:outline-offset-2 rounded-2xl'
//                 : 'w-full'
//             }
//             style={{
//               overscrollBehaviorX: hasMultiple ? 'contain' : undefined,
//               outlineColor: 'var(--token-semantic-colors-focus-ring)',
//             }}
//           >
//             {trips.map((trip, index) => {
//               const id = trip.tripId || trip._id || trip.id;
//               const coverUrl = getTripCoverImage(trip);
//               const dateRange = formatDateRange(trip.startDate, trip.endDate);
//               const avatars = (trip.memberPreviews || [])
//                 .map((m) => m.photoURL || m.avatar || '')
//                 .filter(Boolean);
//               const isEnded = !isActiveList || (trip.daysLeft ?? 1) <= 0;
//               const statusLabel = isEnded
//                 ? 'Completed'
//                 : trip.daysLeft === 0
//                   ? 'Last day'
//                   : 'Active';
//               const memberSummary = `${trip.memberCount || 1} traveler${(trip.memberCount || 1) === 1 ? '' : 's'}`;

//               return (
//                 <div
//                   key={id || `${trip.title}-${index}`}
//                   ref={(el) => {
//                     cardRefs.current[index] = el;
//                   }}
//                   className={
//                     hasMultiple
//                       ? 'w-[86%] shrink-0 snap-start sm:w-[72%] md:w-[64%] lg:w-[52%] xl:w-[46%]'
//                       : 'w-full'
//                   }
//                 >
//                   <GlassCard
//                     variant="medium"
//                     padding="none"
//                     pressable
//                     onPress={() => id && onOpenTrip(id)}
//                     className="group flex h-full flex-col overflow-hidden"
//                     style={{
//                       borderColor:
//                         index === clampedActiveIndex
//                           ? 'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 24%, var(--token-semantic-colors-border-default))'
//                           : 'var(--token-semantic-colors-border-default)',
//                     }}
//                   >
//                     <div
//                       className="relative h-40 shrink-0 overflow-hidden sm:h-48"
//                       style={{
//                         background:
//                           'linear-gradient(135deg, color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 28%, var(--token-semantic-colors-surface-sunken)) 0%, color-mix(in oklab, var(--token-semantic-colors-aura-warm) 55%, var(--token-semantic-colors-surface-raised)) 100%)',
//                       }}
//                     >
//                       {/* eslint-disable-next-line @next/next/no-img-element */}
//                       <img
//                           src={coverUrl}
//                           alt=""
//                           aria-hidden="true"
//                           onError={(e) => {
//                             const target = e.currentTarget;
//                             if (target.dataset.fallbackApplied === '1') {
//                               target.style.display = 'none';
//                               return;
//                             }
//                             target.dataset.fallbackApplied = '1';
//                             target.src = GUARANTEED_FALLBACK_COVER;
//                           }}
//                           className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
//                       />
//                       <div
//                           className="absolute inset-0"
//                           style={{
//                             background:
//                               'linear-gradient(180deg, rgba(10,18,24,0.42) 0%, transparent 42%, rgba(10,18,24,0.62) 100%)',
//                           }}
//                       />
//                       <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2 sm:inset-x-4 sm:top-4">
//                           <div className="flex min-w-0 items-center gap-1.5">
//                             <span
//                               className="max-w-[65%] truncate rounded-full border px-2.5 py-1 text-[10px] font-semibold backdrop-blur-md sm:text-xs"
//                               style={{
//                                 borderColor: 'rgba(255,255,255,0.28)',
//                                 backgroundColor: 'rgba(15,23,30,0.3)',
//                                 color: '#fff',
//                               }}
//                             >
//                               {trip.destination || 'Trip'}
//                             </span>
//                             <span
//                               className="shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-semibold backdrop-blur-md sm:text-xs"
//                               style={{
//                                 borderColor: 'rgba(255,255,255,0.28)',
//                                 backgroundColor: 'rgba(15,23,30,0.3)',
//                                 color: '#fff',
//                               }}
//                             >
//                               {statusLabel}
//                             </span>
//                           </div>
//                           {avatars.length > 0 ? (
//                             <span className="rounded-full border border-white/30 bg-black/20 p-1 backdrop-blur-md">
//                               <AvatarGroup urls={avatars} max={3} size="xs" />
//                             </span>
//                           ) : null}
//                       </div>
//                       <div className="absolute inset-x-3 bottom-3 sm:inset-x-4 sm:bottom-4">
//                           <Typography
//                             variant="h2"
//                             weight="bold"
//                             color="textInverse"
//                             truncate
//                           >
//                             {trip.title}
//                           </Typography>
//                           <div className="mt-1 flex items-center gap-1.5">
//                             <AppIcon name="users" size={13} color="#fff" />
//                             <Typography variant="caption" color="textInverse" truncate>
//                               {memberSummary}
//                             </Typography>
//                           </div>
//                       </div>
//                     </div>

//                     <div className="flex flex-1 items-center justify-between gap-3 px-3 py-3 sm:px-4 sm:py-3.5">
//                       <div className="min-w-0 space-y-1">
//                           <div className="flex items-center gap-1.5">
//                             <AppIcon
//                               name="calendar"
//                               size={13}
//                               color="var(--token-semantic-colors-text-tertiary)"
//                               className="shrink-0"
//                             />
//                             <Typography variant="caption" color="textSecondary" truncate>
//                               {dateRange || 'Flexible dates'}
//                             </Typography>
//                           </div>
//                           <div className="flex items-baseline gap-1.5">
//                             <Typography variant="overline" color="textTertiary">
//                               Spent
//                             </Typography>
//                             <p
//                               className="text-base font-extrabold tracking-tight sm:text-lg"
//                               style={{
//                                 fontFamily:
//                                   'var(--token-semantic-typography-numeric-family)',
//                                 fontVariantNumeric:
//                                   'var(--token-semantic-typography-currency-variant)',
//                                 color:
//                                   'var(--token-semantic-colors-balance-owed-to-me-text)',
//                               }}
//                             >
//                               {formatCurrency(
//                                 trip.totalSpent || 0,
//                                 trip.baseCurrency || baseCurrency,
//                               )}
//                             </p>
//                           </div>
//                       </div>
//                       <button
//                           type="button"
//                           onClick={(e) => {
//                             e.stopPropagation();
//                             onOpenFinance();
//                           }}
//                           aria-label={`Open finance overview for ${trip.title}`}
//                           className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors hover:bg-black/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2"
//                           style={{
//                             borderColor: 'var(--token-semantic-colors-border-default)',
//                             color: 'var(--token-semantic-colors-text-link)',
//                             outlineColor: 'var(--token-semantic-colors-focus-ring)',
//                           }}
//                       >
//                           <AppIcon name="bar-chart-2" size={16} />
//                       </button>
//                     </div>
//                   </GlassCard>
//                 </div>
//               );
//             })}
//           </div>

//           {hasMultiple ? (
//             <div
//               className="flex items-center justify-center gap-1.5 pt-0.5"
//               role="tablist"
//               aria-label="Trip slides"
//             >
//               {trips.map((trip, index) => {
//                 const isActive = index === clampedActiveIndex;
//                 return (
//                   <button
//                     key={`dot-${trip.tripId || trip._id || index}`}
//                     type="button"
//                     role="tab"
//                     aria-selected={isActive}
//                     aria-label={`View trip ${index + 1} of ${count}: ${trip.title}`}
//                     onClick={() => scrollToIndex(index)}
//                     className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full cursor-pointer"
//                   >
//                     <span
//                       aria-hidden="true"
//                       className="h-1.5 rounded-full transition-all"
//                       style={{
//                         width: isActive ? '20px' : '6px',
//                         backgroundColor: isActive
//                           ? 'var(--token-semantic-colors-interaction-primary-default)'
//                           : 'var(--token-semantic-colors-border-strong)',
//                       }}
//                     />
//                   </button>
//                 );
//               })}
//             </div>
//           ) : null}
//         </div>
//       )}
//     </section>
//   );
// }
// export default TripCarousel;
