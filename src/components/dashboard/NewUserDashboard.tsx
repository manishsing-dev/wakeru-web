'use client';

import React from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import type { ChecklistItem } from '@/hooks/useUserJourneyState';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { ProgressBar } from '@/design-system/components/Feedback';
import { Typography } from '@/design-system/components/Typography';

interface NewUserDashboardProps {
  firstName: string;
  checklist: ChecklistItem[];
  completedCount: number;
  totalChecklistCount: number;
  progressPercent: number;
  hasTrips?: boolean;
  onDismiss?: () => void;
}

export function NewUserDashboard({
  firstName,
  checklist,
  completedCount,
  totalChecklistCount,
  progressPercent,
  hasTrips = false,
  onDismiss,
}: NewUserDashboardProps) {
  const router = useRouter();

  const resolveRoute = (route?: string): string => {
    if (!route) return '/trips/create';
    if (route.includes('create-trip')) return '/trips/create';
    if (route.includes('join')) return '/trips/join';
    if (route.includes('expenses/create')) return '/expenses';
    if (route.includes('finance')) return '/finance';
    return route.replace('/(app)', '').replace('/(tabs)', '') || '/dashboard';
  };

  return (
    <div
      className="flex flex-col"
      style={{ gap: 'var(--token-semantic-spacing-list-gap)' }}
    >
      <Card
        variant="outlined"
        padding="none"
        pattern="hero"
        patternDensity="subtle"
        className="overflow-hidden"
      >
        <div className="grid md:grid-cols-[minmax(0,1.25fr)_minmax(18rem,0.9fr)]">
          <div className="flex flex-col justify-center gap-4 p-5 sm:p-6 lg:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="secondary" size="sm" label="WELCOME TO WAKERU" />
              {hasTrips && onDismiss ? (
                <Button variant="ghost" size="sm" onClick={onDismiss}>
                  Switch to Full Dashboard
                </Button>
              ) : null}
            </div>

            <div className="space-y-1">
              <Typography variant="h2" weight="bold" color="textPrimary">
                Welcome, {firstName}
              </Typography>
              <Typography variant="bodySm" color="textSecondary">
                Plan your next escape, bring your crew, and keep every shared cost in one place.
              </Typography>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Button
                variant="primary"
                size="md"
                onClick={() => router.push('/trips/create')}
                leftIcon={<AppIcon name="map" size={16} />}
                rightIcon={<AppIcon name="arrow-right" size={15} />}
              >
                Create a Trip
              </Button>
              <Button
                variant="outline"
                size="md"
                onClick={() => router.push('/trips/join')}
                leftIcon={<AppIcon name="user-plus" size={15} />}
              >
                Join with Code
              </Button>
              <Button
                variant="secondary"
                size="md"
                onClick={() => router.push('/finance')}
                leftIcon={<AppIcon name="wallet" size={15} />}
              >
                Track Budget
              </Button>
            </div>
          </div>

          <div className="relative min-h-48 overflow-hidden md:min-h-64">
            <Image
              src="/heroImg.png"
              alt="Friends watching the sunset together on a mountain trip"
              fill
              sizes="(max-width: 768px) 100vw, 40vw"
              className="object-cover"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(0deg, color-mix(in oklab, var(--token-semantic-colors-text-primary) 72%, transparent) 0%, transparent 62%), linear-gradient(90deg, var(--token-semantic-colors-surface-raised) 0%, transparent 30%)',
              }}
            />
            <div
              className="absolute right-4 bottom-4 left-4 flex items-center gap-2 text-sm font-semibold sm:bottom-5 sm:left-5"
              style={{ color: 'var(--token-semantic-colors-interaction-on-primary)' }}
            >
              <span
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full border"
                style={{
                  backgroundColor: 'var(--token-component-colors-modal-backdrop)',
                  borderColor: 'color-mix(in oklab, var(--token-semantic-colors-interaction-on-primary) 30%, transparent)',
                }}
              >
                <AppIcon name="map-pin" size={14} />
              </span>
              <span>Make memories, not spreadsheets</span>
            </div>
          </div>
        </div>
      </Card>

      <Card variant="outlined" padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Typography variant="subtitle" weight="bold" color="textPrimary">
              Getting Started Checklist
            </Typography>
            <Typography variant="caption" color="textSecondary">
              {completedCount} of {totalChecklistCount} steps completed
            </Typography>
          </div>
          <Badge
            variant={completedCount === totalChecklistCount && totalChecklistCount > 0 ? 'success' : 'neutral'}
            size="sm"
            label={`${Math.round(progressPercent)}%`}
          />
        </div>

        <ProgressBar progress={progressPercent / 100} variant="accent" />

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {checklist.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => router.push(resolveRoute(item.route))}
              className="flex w-full cursor-pointer items-center justify-between gap-3 border p-3 text-left transition-colors hover:bg-surface-muted"
              style={{
                borderRadius: 'var(--token-semantic-radii-control)',
                backgroundColor: item.completed
                  ? 'var(--token-semantic-colors-feedback-success-background)'
                  : 'var(--token-semantic-colors-surface-raised)',
                borderColor: item.completed
                  ? 'var(--token-semantic-colors-feedback-success-border)'
                  : 'var(--token-semantic-colors-border-subtle)',
              }}
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className="inline-flex shrink-0 items-center justify-center rounded-full"
                  style={{
                    width: 'var(--token-semantic-sizes-avatar-sm)',
                    height: 'var(--token-semantic-sizes-avatar-sm)',
                    backgroundColor: item.completed
                      ? 'var(--token-semantic-colors-surface-raised)'
                      : 'var(--token-semantic-colors-interaction-primary-soft)',
                    color: item.completed
                      ? 'var(--token-semantic-colors-feedback-success-text)'
                      : 'var(--token-semantic-colors-interaction-primary-default)',
                  }}
                >
                  <AppIcon
                    name={item.completed ? 'check' : item.icon}
                    size={15}
                  />
                </div>
                <div className="min-w-0">
                  <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                    {item.title}
                  </Typography>
                  <Typography variant="caption" color="textSecondary" truncate>
                    {item.subtitle}
                  </Typography>
                </div>
              </div>
              <AppIcon
                name="chevron-right"
                size={15}
                className="shrink-0"
                color="var(--token-semantic-colors-text-tertiary)"
              />
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}// 'use client';

// import React from 'react';
// import Image from 'next/image';
// import { useRouter } from 'next/navigation';
// import type { ChecklistItem } from '@/hooks/useUserJourneyState';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import { ProgressBar } from '@/design-system/components/Feedback';
// import { Typography } from '@/design-system/components/Typography';

// interface NewUserDashboardProps {
//   firstName: string;
//   checklist: ChecklistItem[];
//   completedCount: number;
//   totalChecklistCount: number;
//   progressPercent: number;
//   hasTrips?: boolean;
//   onDismiss?: () => void;
// }

// export function NewUserDashboard({
//   firstName,
//   checklist,
//   completedCount,
//   totalChecklistCount,
//   progressPercent,
//   hasTrips = false,
//   onDismiss,
// }: NewUserDashboardProps) {
//   const router = useRouter();

//   const resolveRoute = (route?: string): string => {
//     if (!route) return '/trips/create';
//     if (route.includes('create-trip')) return '/trips/create';
//     if (route.includes('join')) return '/trips/join';
//     if (route.includes('expenses/create')) return '/expenses';
//     if (route.includes('finance')) return '/finance';
//     return route.replace('/(app)', '').replace('/(tabs)', '') || '/dashboard';
//   };

//   return (
//     <div className="space-y-6">
//       <Card variant="outlined" padding="none" pattern="hero" patternDensity="subtle">
//         <div className="grid md:grid-cols-[minmax(0,1.25fr)_minmax(18rem,0.9fr)]">
//           <div className="flex flex-col justify-center gap-4 p-5 sm:p-7 lg:p-8">
//             <div className="flex flex-wrap items-center justify-between gap-3">
//               <Badge variant="secondary" label="WELCOME TO TRIPSPLIT" />
//               {hasTrips && onDismiss ? (
//                 <Button variant="ghost" size="sm" onClick={onDismiss}>
//                   Switch to Full Dashboard
//                 </Button>
//               ) : null}
//             </div>

//             <div>
//               <Typography variant="h1" weight="bold" color="textPrimary">
//                 Welcome, {firstName}
//               </Typography>
//               <Typography variant="bodySm" color="textSecondary">
//                 Plan your next escape, bring your crew, and keep every shared cost in one place.
//               </Typography>
//             </div>

//             <div className="space-y-2.5 pt-1">
//               <Button
//                 variant="primary"
//                 size="lg"
//                 fullWidth
//                 onClick={() => router.push('/trips/create')}
//                 leftIcon={<AppIcon name="map" size={18} />}
//                 rightIcon={<AppIcon name="arrow-right" size={16} />}
//               >
//                 Create a Trip
//               </Button>
//               <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
//                 <Button
//                   variant="outline"
//                   onClick={() => router.push('/trips/join')}
//                   leftIcon={<AppIcon name="user-plus" size={16} />}
//                   fullWidth
//                 >
//                   Join with Code
//                 </Button>
//                 <Button
//                   variant="secondary"
//                   onClick={() => router.push('/finance')}
//                   leftIcon={<AppIcon name="wallet" size={16} />}
//                   fullWidth
//                 >
//                   Track Budget
//                 </Button>
//               </div>
//             </div>
//           </div>

//           <div className="relative min-h-52 overflow-hidden md:min-h-[300px]">
//             <Image
//               src="/heroImg.png"
//               alt="Friends watching the sunset together on a mountain trip"
//               fill
//               sizes="(max-width: 768px) 100vw, 40vw"
//               className="object-cover"
//             />
//             <div
//               aria-hidden="true"
//               className="absolute inset-0"
//               style={{
//                 background:
//                   'linear-gradient(0deg, rgb(13 23 39 / 65%) 0%, transparent 65%), linear-gradient(90deg, var(--token-semantic-colors-surface-raised) 0%, transparent 34%)',
//               }}
//             />
//             <div className="absolute bottom-4 left-4 right-4 flex items-center gap-2 text-sm font-semibold text-white sm:bottom-5 sm:left-5">
//               <span className="grid h-8 w-8 place-items-center rounded-full bg-white/20 backdrop-blur">
//                 <AppIcon name="map-pin" size={15} />
//               </span>
//               <span>Make memories, not spreadsheets</span>
//             </div>
//           </div>
//         </div>
//       </Card>

//       <Card variant="outlined" padding="lg" className="space-y-4">
//         <div className="flex items-center justify-between gap-3">
//           <div>
//             <Typography variant="subtitle" weight="bold" color="textPrimary">
//               Getting Started Checklist
//             </Typography>
//             <Typography variant="caption" color="textSecondary">
//               {completedCount} of {totalChecklistCount} steps completed
//             </Typography>
//           </div>
//           <Badge variant="neutral" label={`${Math.round(progressPercent)}%`} />
//         </div>

//         <ProgressBar progress={progressPercent / 100} variant="accent" />

//         <div className="space-y-2.5">
//           {checklist.map((item) => (
//             <button
//               key={item.id}
//               type="button"
//               onClick={() => router.push(resolveRoute(item.route))}
//               className="w-full flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer"
//               style={{
//                 backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
//                 borderColor: item.completed
//                   ? 'var(--token-semantic-colors-feedback-success-border)'
//                   : 'var(--token-semantic-colors-border-default)',
//               }}
//             >
//               <div className="flex items-center gap-3 min-w-0">
//                 <div
//                   className="inline-flex items-center justify-center rounded-full shrink-0"
//                   style={{
//                     width: 'var(--token-semantic-sizes-avatar-md)',
//                     height: 'var(--token-semantic-sizes-avatar-md)',
//                     backgroundColor: item.completed
//                       ? 'var(--token-semantic-colors-feedback-success-background)'
//                       : 'var(--token-semantic-colors-interaction-primary-soft)',
//                     color: item.completed
//                       ? 'var(--token-semantic-colors-feedback-success)'
//                       : 'var(--token-semantic-colors-interaction-primary-default)',
//                   }}
//                 >
//                   <AppIcon
//                     name={item.completed ? 'check' : item.icon}
//                     size={16}
//                   />
//                 </div>
//                 <div className="min-w-0">
//                   <Typography variant="bodySm" weight="semibold" color="textPrimary">
//                     {item.title}
//                   </Typography>
//                   <Typography variant="caption" color="textSecondary">
//                     {item.subtitle}
//                   </Typography>
//                 </div>
//               </div>
//               <AppIcon
//                 name="chevron-right"
//                 size={16}
//                 color="var(--token-semantic-colors-text-tertiary)"
//               />
//             </button>
//           ))}
//         </div>
//       </Card>
//     </div>
//   );
// }
