'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useId, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { useUpdateUserConsent, useUserConsent } from '@/hooks/useUsers';
import {
  buildAcceptAllConsent,
  buildRejectNonEssentialConsent,
  CONSENT_CHANGED_EVENT,
  readAnonymousConsent,
  writeAnonymousConsent,
  type ConsentToggleState,
} from '@/lib/consent';
import { ShieldCheck, ChevronDown } from 'lucide-react';
import styles from './ConsentBanner.module.css';

// Only this root-level banner needs the lightweight token-matched controls.
// Using native buttons avoids loading the entire animation runtime on public pages.
function ConsentButton({children, variant, disabled, isLoading, onClick}: {
  children: React.ReactNode;
  variant: 'primary' | 'outline';
  disabled?: boolean;
  isLoading?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className={`${styles.button} ${styles[variant]}`}
      disabled={disabled || isLoading} aria-busy={isLoading || undefined} onClick={onClick}>
      {isLoading && <span aria-hidden="true" className={styles.spinner} />}
      <span>{children}</span>
    </button>
  );
}

type PendingBannerAction = 'accept' | 'reject' | null;

function subscribeToAnonymousConsent(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(CONSENT_CHANGED_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(CONSENT_CHANGED_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

function getClientDecisionSnapshot(): boolean {
  return Boolean(readAnonymousConsent()?.hasRecordedDecision);
}

// Keep SSR markup empty until client mounts and inspects localStorage/server consent.
function getServerDecisionSnapshot(): boolean {
  return true;
}

export function ConsentBanner() {
  const { user, isAuthenticated } = useAuth();
  return <ScopedConsentBanner key={isAuthenticated && user?._id ? user._id : 'anonymous'} />;
}

function ScopedConsentBanner() {
  const pathname = usePathname();
  const router = useRouter();
  const headingId = useId();
  const descId = useId();

  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const isLoggedIn = Boolean(isAuthenticated && user);

  const localDecisionRecorded = useSyncExternalStore(
    subscribeToAnonymousConsent,
    getClientDecisionSnapshot,
    getServerDecisionSnapshot,
  );
  const [pendingAction, setPendingAction] = useState<PendingBannerAction>(null);
  const [minimized, setMinimized] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // The account's server record and the browser's anonymous preference are separate.
  // An existing browser decision must never opt another person into processing.
  const { data: serverConsent, isLoading: consentLoading, isError: consentError, refetch } =
    useUserConsent(isLoggedIn);
  const { mutateAsync: updateConsent, isPending: isSaving } = useUpdateUserConsent();

  if (authLoading) {
    return null;
  }

  // Do not clutter the dedicated consent customization page itself.
  if (pathname?.startsWith('/settings/privacy')) {
    return null;
  }

  const serverDecided = Boolean(isLoggedIn && serverConsent?.hasRecordedDecision);
  if (serverDecided || (!isLoggedIn && localDecisionRecorded)) {
    return null;
  }

  // Wait briefly for server consent lookup on authenticated pages before showing the banner.
  if (isLoggedIn && consentLoading) {
    return null;
  }

  const isBusy = isSaving || pendingAction !== null;

  if (minimized) {
    return (
      <div
        className="pointer-events-none fixed bottom-3 left-3 safe-pb safe-pl"
        style={{ zIndex: 'calc(var(--token-semantic-z-index-overlay) + 1)' }}
      >
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-md transition-opacity hover:opacity-90"
          style={{
            borderColor: 'var(--token-semantic-colors-border-default)',
            backgroundColor: 'var(--token-semantic-colors-surface-raised)',
            color: 'var(--token-semantic-colors-text-primary)',
          }}
        >
          <ShieldCheck size={14} strokeWidth={2} aria-hidden="true" />
          Privacy choices
        </button>
      </div>
    );
  }

  const saveBannerChoice = async (
    action: Exclude<PendingBannerAction, null>,
    values: ConsentToggleState,
  ) => {
    if (isBusy) return;
    setPendingAction(action);
    setSaveError(null);
    try {
      if (isLoggedIn) {
        await updateConsent({ ...values, source: 'banner' });
      } else if (!writeAnonymousConsent(values, 'banner')) {
        setSaveError('Your browser blocked saving preferences. Optional permissions remain off.');
      }
    } catch {
      setSaveError('Could not confirm your privacy choices. Please retry.');
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 px-3 pb-3 safe-pb safe-pl safe-pr sm:left-auto sm:right-4 sm:px-0 sm:pb-4"
      style={{ zIndex: 'calc(var(--token-semantic-z-index-overlay) + 1)' }}
    >
      <aside
        role="dialog"
        aria-modal="false"
        aria-labelledby={headingId}
        aria-describedby={descId}
        className="pointer-events-auto mx-auto max-w-md border p-2.5 sm:mx-0 sm:w-[26rem] sm:px-5 sm:py-4"
        style={{
          borderRadius: 'var(--token-semantic-radii-card)',
          borderColor: 'var(--token-semantic-colors-border-default)',
          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
          color: 'var(--token-semantic-colors-text-primary)',
          boxShadow: 'var(--token-semantic-shadows-raised)',
        }}
      >
        <div className="flex flex-col gap-1.5 sm:gap-3">
          <div className="flex min-w-0 items-start gap-2 sm:gap-3">
            <span
              aria-hidden="true"
              className="mt-0.5 hidden h-9 w-9 shrink-0 items-center justify-center border sm:inline-flex"
              style={{
                borderRadius: 'var(--token-semantic-radii-control)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                color: 'var(--token-semantic-colors-interaction-primary-default)',
              }}
            >
              <ShieldCheck size={17} strokeWidth={2} aria-hidden="true" />
            </span>

            <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-1">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p
                    id={headingId}
                    className="text-xs font-bold sm:text-sm"
                    style={{
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    Your privacy under India&apos;s DPDP Act
                  </p>
                  <span className="hidden sm:inline-flex">
                    <span className={styles.badge}>Optional Off by Default</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMinimized(true)}
                  aria-label="Minimize privacy banner"
                  title="Minimize"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-opacity hover:opacity-80 sm:h-7 sm:w-7"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    color: 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  <ChevronDown size={13} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>

              <p
                id={descId}
                className="line-clamp-1 text-[11px] leading-tight sm:line-clamp-none sm:text-xs sm:leading-relaxed"
                style={{
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                Wakeru keeps optional permissions (Location, Camera/OCR, Contacts, Marketing, and
                Analytics) off until you opt in. Accept all optional features, reject non-essential
                processing, or customize by category.{' '}
                <Link
                  href="/privacy-policy"
                  className="font-semibold underline underline-offset-2 transition-opacity hover:opacity-80"
                  style={{ color: 'var(--token-semantic-colors-text-link)' }}
                >
                  Privacy Policy
                </Link>
              </p>
            </div>
          </div>

          {saveError && <p role="alert" className="text-xs text-ink">{saveError}</p>}
          {isLoggedIn && consentError && !serverConsent ? (
            <div className="flex flex-wrap items-center gap-2">
              <p role="status" className="text-xs">Could not load your account privacy choices.</p>
              <ConsentButton variant="outline" onClick={() => void refetch()}>Try again</ConsentButton>
            </div>
          ) : <div className="flex flex-wrap items-center gap-2">
            <ConsentButton
              variant="outline"
              disabled={isBusy}
              isLoading={pendingAction === 'reject'}
              onClick={() =>
                void saveBannerChoice('reject', buildRejectNonEssentialConsent())
              }
            >
              Reject non-essential
            </ConsentButton>
            <ConsentButton
              variant="outline"
              disabled={isBusy}
              onClick={() => router.push('/settings/privacy')}
            >
              Customize
            </ConsentButton>
            <ConsentButton
              variant="primary"
              disabled={isBusy}
              isLoading={pendingAction === 'accept'}
              onClick={() =>
                void saveBannerChoice('accept', buildAcceptAllConsent())
              }
            >
              Accept all
            </ConsentButton>
          </div>}
        </div>
      </aside>
    </div>
  );
}// 'use client';

// import Link from 'next/link';
// import { usePathname, useRouter } from 'next/navigation';
// import React, { useEffect, useRef, useSyncExternalStore } from 'react';
// import { useAuth } from '@/features/auth/AuthContext';
// import { useUpdateUserConsent, useUserConsent } from '@/hooks/useUsers';
// import {
//   buildAcceptAllConsent,
//   buildRejectNonEssentialConsent,
//   CONSENT_CHANGED_EVENT,
//   readAnonymousConsent,
//   writeAnonymousConsent,
//   type ConsentToggleState,
// } from '@/lib/consent';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Button } from '@/design-system/components/Button';

// function subscribeToAnonymousConsent(callback: () => void): () => void {
//   if (typeof window === 'undefined') return () => {};
//   window.addEventListener(CONSENT_CHANGED_EVENT, callback);
//   window.addEventListener('storage', callback);
//   return () => {
//     window.removeEventListener(CONSENT_CHANGED_EVENT, callback);
//     window.removeEventListener('storage', callback);
//   };
// }

// function getClientDecisionSnapshot(): boolean {
//   return Boolean(readAnonymousConsent()?.hasRecordedDecision);
// }

// // Keep SSR markup empty until client mounts and inspects localStorage/server consent.
// function getServerDecisionSnapshot(): boolean {
//   return true;
// }

// export function ConsentBanner() {
//   const pathname = usePathname();
//   const router = useRouter();
//   const { user, isAuthenticated, loading: authLoading } = useAuth();
//   const isLoggedIn = Boolean(isAuthenticated && user);

//   const localDecisionRecorded = useSyncExternalStore(
//     subscribeToAnonymousConsent,
//     getClientDecisionSnapshot,
//     getServerDecisionSnapshot,
//   );
//   const syncedAnonymousRef = useRef<string | null>(null);

//   const { data: serverConsent, isLoading: consentLoading } =
//     useUserConsent(isLoggedIn);
//   const { mutateAsync: updateConsent, isPending: isSaving } =
//     useUpdateUserConsent();

//   // When an anonymous visitor already answered the banner and later signs in,
//   // persist that decision server-side if the account has no saved record yet.
//   useEffect(() => {
//     if (!isLoggedIn || !user?._id || consentLoading || !serverConsent) {
//       return;
//     }
//     if (serverConsent.hasRecordedDecision) {
//       writeAnonymousConsent(
//         {
//           location: serverConsent.location,
//           camera: serverConsent.camera,
//           contacts: serverConsent.contacts,
//           marketing: serverConsent.marketing,
//           analytics: serverConsent.analytics,
//         },
//         serverConsent.source === 'banner' ? 'banner' : 'settings',
//       );
//       return;
//     }

//     const pendingLocal = readAnonymousConsent();
//     if (!pendingLocal || syncedAnonymousRef.current === user._id) {
//       return;
//     }
//     syncedAnonymousRef.current = user._id;

//     void updateConsent({
//       location: pendingLocal.location,
//       camera: pendingLocal.camera,
//       contacts: pendingLocal.contacts,
//       marketing: pendingLocal.marketing,
//       analytics: pendingLocal.analytics,
//       source: pendingLocal.source,
//     }).catch(() => {
//       syncedAnonymousRef.current = null;
//     });
//   }, [consentLoading, isLoggedIn, serverConsent, updateConsent, user?._id]);

//   if (authLoading) {
//     return null;
//   }

//   // Do not clutter the dedicated consent customization page itself.
//   if (pathname?.startsWith('/settings/privacy')) {
//     return null;
//   }

//   const serverDecided = Boolean(isLoggedIn && serverConsent?.hasRecordedDecision);
//   if (serverDecided || localDecisionRecorded) {
//     return null;
//   }

//   // Wait briefly for server consent lookup on authenticated pages before popping the banner.
//   if (isLoggedIn && consentLoading) {
//     return null;
//   }

//   const saveBannerChoice = async (values: ConsentToggleState) => {
//     writeAnonymousConsent(values, 'banner');

//     if (isLoggedIn) {
//       try {
//         await updateConsent({
//           ...values,
//           source: 'banner',
//         });
//       } catch {
//         // Anonymous localStorage record already captured; banner remains dismissed.
//       }
//     }
//   };

//   return (
//     <aside
//       role="dialog"
//       aria-label="Privacy and consent preferences"
//       className="fixed inset-x-0 bottom-0 z-50 border-t px-4 py-3.5 shadow-2xl sm:px-6"
//       style={{
//         borderColor: 'var(--token-semantic-colors-border-default)',
//         backgroundColor: 'var(--token-semantic-colors-surface)',
//         color: 'var(--token-semantic-colors-text-primary)',
//       }}
//     >
//       <div className="mx-auto flex max-w-6xl flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
//         <div className="flex items-start gap-3">
//           <span
//             className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border"
//             style={{
//               borderColor: 'var(--token-semantic-colors-border-default)',
//               backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
//               color: 'var(--token-semantic-colors-interaction-primary-default)',
//             }}
//           >
//             <AppIcon name="shield-check" size={16} />
//           </span>
//           <div className="space-y-0.5 text-xs sm:text-sm">
//             <p className="font-bold">Your privacy under India&apos;s DPDP Act</p>
//             <p style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
//               Wakeru keeps optional permissions (Location, Camera/OCR, Contacts, Marketing, and
//               Analytics) off by default. Accept all optional features, reject non-essential
//               processing, or customize by category.{' '}
//               <Link href="/privacy-policy" className="font-semibold underline">
//                 Privacy Policy
//               </Link>
//               .
//             </p>
//           </div>
//         </div>

//         <div className="flex flex-wrap items-center gap-2 shrink-0">
//           <Button
//             size="sm"
//             variant="outline"
//             disabled={isSaving}
//             onClick={() => void saveBannerChoice(buildRejectNonEssentialConsent())}
//           >
//             Reject non-essential
//           </Button>
//           <Button
//             size="sm"
//             variant="outline"
//             onClick={() => router.push('/settings/privacy')}
//           >
//             Customize
//           </Button>
//           <Button
//             size="sm"
//             variant="primary"
//             isLoading={isSaving}
//             onClick={() => void saveBannerChoice(buildAcceptAllConsent())}
//           >
//             Accept all
//           </Button>
//         </div>
//       </div>
//     </aside>
//   );
// }
