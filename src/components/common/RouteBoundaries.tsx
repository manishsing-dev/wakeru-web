'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BackgroundPattern } from '@/components/background-patterns';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  RetryErrorState,
  Skeleton,
  SkeletonList,
} from '@/design-system/components/Feedback';
import { GlobalBackground } from '@/design-system/components/GlobalBackground';
import { Typography } from '@/design-system/components/Typography';

const PRIMARY_LINK_STYLE: React.CSSProperties = {
  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
  borderRadius: 'var(--token-semantic-radii-control)',
  paddingInline: 'var(--token-primitive-spacing-4)',
  backgroundColor: 'var(--token-component-colors-button-primary-background)',
  color: 'var(--token-component-colors-button-primary-text)',
  fontSize: 'var(--token-semantic-typography-caption-size)',
};

const OUTLINE_LINK_STYLE: React.CSSProperties = {
  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
  borderRadius: 'var(--token-semantic-radii-control)',
  paddingInline: 'var(--token-primitive-spacing-4)',
  backgroundColor: 'var(--token-semantic-colors-surface-raised)',
  borderColor: 'var(--token-semantic-colors-border-default)',
  color: 'var(--token-semantic-colors-text-primary)',
  fontSize: 'var(--token-semantic-typography-caption-size)',
};

export function RouteLoadingView({
  label = 'Loading view...',
  variant = 'compact',
  embedded = true,
}: {
  label?: string;
  variant?: 'dashboard' | 'compact';
  embedded?: boolean;
}) {
  const content = (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
      className={embedded ? "w-full min-w-0" : "mx-auto w-full px-3 py-4 sm:px-6 sm:py-6"}
      style={embedded ? undefined : {maxWidth: 'var(--token-semantic-sizes-wide)'}}
    >
      <span className="sr-only">{label}</span>

      <div
        className="flex flex-col"
        style={{ gap: 'var(--token-semantic-spacing-list-gap)' }}
      >
        {/* Header / Banner Skeleton */}
        <Card variant="outlined" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton width="28%" height={14} />
              <Skeleton width="42%" height={26} />
              <Skeleton width="58%" height={14} />
            </div>
            <Skeleton width={128} height={40} />
          </div>
        </Card>

        {variant === 'dashboard' ? (
          <>
            {/* KPI Strip Skeleton */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <Card key={idx} variant="outlined" padding="md" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton width="55%" height={12} />
                    <Skeleton width={20} height={20} />
                  </div>
                  <Skeleton width="45%" height={28} />
                  <Skeleton width="70%" height={12} />
                </Card>
              ))}
            </div>

            {/* Data Table / Section Skeleton */}
            <Card variant="outlined" padding="md" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Skeleton width={220} height={36} />
                <div className="flex items-center gap-2">
                  <Skeleton width={96} height={36} />
                  <Skeleton width={96} height={36} />
                </div>
              </div>
              <div
                className="space-y-2.5 border-t pt-3"
                style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
              >
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-4 py-1">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Skeleton width={36} height={36} />
                      <div className="flex-1 space-y-1.5">
                        <Skeleton width="38%" height={14} />
                        <Skeleton width="24%" height={12} />
                      </div>
                    </div>
                    <Skeleton width={72} height={24} />
                    <Skeleton width={88} height={32} />
                  </div>
                ))}
              </div>
            </Card>
          </>
        ) : (
          <Card variant="outlined" padding="md" className="space-y-3">
            <Skeleton width="40%" height={20} />
            <SkeletonList announce={false} kind="person" rows={3} />
          </Card>
        )}
      </div>
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <GlobalBackground disableWallpaper>
      <div
        className="min-h-dvh w-full"
        style={{ backgroundColor: 'var(--token-semantic-colors-surface-background)' }}
      >
        {content}
      </div>
    </GlobalBackground>
  );
}

export function RouteErrorView({
  error,
  reset,
  title = 'Something went wrong',
  homeHref = '/dashboard',
  homeLabel = 'Back to Dashboard',
}: {
  error: Error & { digest?: string };
  reset: () => void;
  title?: string;
  homeHref?: string;
  homeLabel?: string;
}) {
  const [copiedDigest, setCopiedDigest] = useState(false);

  const handleCopyDigest = async () => {
    if (!error?.digest || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(error.digest);
      setCopiedDigest(true);
      window.setTimeout(() => setCopiedDigest(false), 2000);
    } catch {
      // Clipboard access denied
    }
  };

  return (
    <GlobalBackground disableWallpaper>
      <div
        role="alert"
        aria-live="assertive"
        className="flex min-h-dvh w-full items-center justify-center p-4 sm:p-6"
        style={{ backgroundColor: 'var(--token-semantic-colors-surface-background)' }}
      >
        <Card
          variant="outlined"
          padding="md"
          className="relative isolate w-full max-w-lg overflow-hidden space-y-4"
        >
          <BackgroundPattern
            variant="empty"
            density="subtle"
            className="absolute inset-0 -z-10"
          />

          <RetryErrorState
            title={title}
            message={
              error?.message ||
              'An unexpected error occurred while rendering this page.'
            }
            onRetry={reset}
          />

          <div
            className="flex flex-wrap items-center justify-between gap-3 border-t pt-3"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            {error?.digest ? (
              <button
                type="button"
                onClick={() => void handleCopyDigest()}
                title="Copy error reference ID"
                className="inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-1 font-mono transition-colors hover:bg-surface-muted"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                  fontSize: 'var(--token-semantic-typography-overline-size)',
                }}
              >
                <AppIcon name={copiedDigest ? 'check' : 'file-text'} size={13} />
                <span>{copiedDigest ? 'Copied ID' : `Ref: ${error.digest}`}</span>
              </button>
            ) : (
              <span />
            )}

            <Link
              href={homeHref}
              className="inline-flex items-center justify-center gap-1.5 border font-semibold transition-colors hover:bg-surface-muted"
              style={OUTLINE_LINK_STYLE}
            >
              <AppIcon name="chevron-left" size={14} />
              <span>{homeLabel}</span>
            </Link>
          </div>
        </Card>
      </div>
    </GlobalBackground>
  );
}

export function RouteNotFoundView({
  title = 'Page not found',
  description = 'The page or resource you requested does not exist or may have moved.',
  homeHref = '/dashboard',
  homeLabel = 'Back to Dashboard',
  secondaryHref = '/login',
  secondaryLabel = 'Sign In',
  showBackButton = true,
}: {
  title?: string;
  description?: string;
  homeHref?: string;
  homeLabel?: string;
  secondaryHref?: string;
  secondaryLabel?: string;
  showBackButton?: boolean;
}) {
  const router = useRouter();

  return (
    <GlobalBackground disableWallpaper>
      <div
        className="flex min-h-dvh w-full items-center justify-center p-4 sm:p-6"
        style={{ backgroundColor: 'var(--token-semantic-colors-surface-background)' }}
      >
        <div className="w-full max-w-md">
          <Card
            variant="outlined"
            padding="xl"
            className="relative isolate overflow-hidden space-y-5 text-center"
          >
            <BackgroundPattern
              variant="empty"
              density="subtle"
              className="absolute inset-0 -z-10"
            />

            <div className="flex flex-col items-center gap-3">
              <div
                className="inline-flex items-center justify-center rounded-full border"
                style={{
                  width: 'var(--token-semantic-sizes-avatar-xl)',
                  height: 'var(--token-semantic-sizes-avatar-xl)',
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name="compass" size={28} />
              </div>

              <Badge variant="neutral" size="sm">
                404 · Not Found
              </Badge>
            </div>

            <div className="space-y-2">
              <Typography variant="h2" weight="bold" color="textPrimary" align="center">
                {title}
              </Typography>
              <Typography variant="bodySm" color="textSecondary" align="center">
                {description}
              </Typography>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <Link
                href={homeHref}
                className="inline-flex items-center justify-center font-semibold transition-opacity hover:opacity-90"
                style={PRIMARY_LINK_STYLE}
              >
                {homeLabel}
              </Link>

              {showBackButton ? (
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  leftIcon={<AppIcon name="chevron-left" size={15} />}
                  onClick={() => router.back()}
                >
                  Go Back
                </Button>
              ) : null}
            </div>

            {secondaryHref && secondaryLabel ? (
              <div
                className="border-t pt-3"
                style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
              >
                <Link
                  href={secondaryHref}
                  className="inline-flex items-center justify-center font-medium text-link transition-opacity hover:opacity-80"
                  style={{ fontSize: 'var(--token-semantic-typography-caption-size)' }}
                >
                  {secondaryLabel}
                </Link>
              </div>
            ) : null}
          </Card>
        </div>
      </div>
    </GlobalBackground>
  );
}
// 'use client';

// import React from 'react';
// import Link from 'next/link';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import {
//   RetryErrorState,
//   Skeleton,
// } from '@/design-system/components/Feedback';
// import { GlobalBackground } from '@/design-system/components/GlobalBackground';
// import { Typography } from '@/design-system/components/Typography';

// export function RouteLoadingView({
//   label = 'Loading view...',
// }: {
//   label?: string;
// }) {
//   return (
//     <GlobalBackground>
//       <div
//         role="status"
//         aria-label={label}
//         className="w-full max-w-5xl mx-auto p-4 sm:p-6 space-y-5"
//       >
//         <div className="space-y-2">
//           <Skeleton width="35%" height={28} />
//           <Skeleton width="55%" height={16} />
//         </div>
//         <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
//           <Skeleton height={132} />
//           <Skeleton height={132} />
//           <Skeleton height={132} />
//         </div>
//         <Skeleton height={220} />
//       </div>
//     </GlobalBackground>
//   );
// }

// export function RouteErrorView({
//   error,
//   reset,
//   title = 'Something went wrong',
// }: {
//   error: Error & { digest?: string };
//   reset: () => void;
//   title?: string;
// }) {
//   return (
//     <GlobalBackground>
//       <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6">
//         <div className="w-full max-w-lg">
//           <RetryErrorState
//             title={title}
//             message={
//               error?.message ||
//               'An unexpected error occurred while rendering this page.'
//             }
//             onRetry={reset}
//           />
//         </div>
//       </div>
//     </GlobalBackground>
//   );
// }

// export function RouteNotFoundView({
//   title = 'Page not found',
//   description = 'The page or resource you requested does not exist or may have moved.',
//   homeHref = '/dashboard',
//   homeLabel = 'Back to Dashboard',
// }: {
//   title?: string;
//   description?: string;
//   homeHref?: string;
//   homeLabel?: string;
// }) {
//   return (
//     <GlobalBackground>
//       <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6">
//         <div className="w-full max-w-md">
//           <Card variant="outlined" padding="xl" className="text-center space-y-5">
//             <div
//               className="mx-auto inline-flex items-center justify-center rounded-full border"
//               style={{
//                 width: 'var(--token-semantic-sizes-avatar-xl)',
//                 height: 'var(--token-semantic-sizes-avatar-xl)',
//                 backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
//                 borderColor: 'var(--token-semantic-colors-border-subtle)',
//                 color: 'var(--token-semantic-colors-interaction-primary-default)',
//               }}
//             >
//               <AppIcon name="compass" size={28} />
//             </div>

//             <div className="space-y-2">
//               <Typography variant="h2" weight="bold" color="textPrimary" align="center">
//                 {title}
//               </Typography>
//               <Typography variant="bodySm" color="textSecondary" align="center">
//                 {description}
//               </Typography>
//             </div>

//             <div className="flex flex-wrap items-center justify-center gap-3">
//               <Link href={homeHref}>
//                 <Button variant="primary" size="md">
//                   {homeLabel}
//                 </Button>
//               </Link>
//               <Link href="/login">
//                 <Button variant="outline" size="md">
//                   Sign In
//                 </Button>
//               </Link>
//             </div>
//           </Card>
//         </div>
//       </div>
//     </GlobalBackground>
//   );
// }
