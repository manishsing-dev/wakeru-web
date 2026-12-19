'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { AppIcon } from '@/design-system/components/AppIcon';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

interface NavigatorWithInstall extends Navigator {
  install?: () => Promise<void>;
  standalone?: boolean;
}

interface PwaSnapshot {
  isMounted: boolean;
  deferredPrompt: BeforeInstallPromptEvent | null;
  installed: boolean;
  standalone: boolean;
  supportsWebInstall: boolean;
}

const SERVER_SNAPSHOT: PwaSnapshot = {
  isMounted: false,
  deferredPrompt: null,
  installed: false,
  standalone: false,
  supportsWebInstall: false,
};

let listenersInitialized = false;
let clientSnapshot: PwaSnapshot = SERVER_SNAPSHOT;
const storeListeners = new Set<() => void>();

function readIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as NavigatorWithInstall;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean(nav.standalone)
  );
}

function readSupportsWebInstall(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window.navigator as NavigatorWithInstall).install === 'function';
}

function updateSnapshot(patch: Partial<PwaSnapshot>) {
  const next: PwaSnapshot = { ...clientSnapshot, ...patch };
  if (
    next.isMounted === clientSnapshot.isMounted &&
    next.deferredPrompt === clientSnapshot.deferredPrompt &&
    next.installed === clientSnapshot.installed &&
    next.standalone === clientSnapshot.standalone &&
    next.supportsWebInstall === clientSnapshot.supportsWebInstall
  ) {
    return;
  }
  clientSnapshot = next;
  storeListeners.forEach((listener) => listener());
}

function initPwaListeners() {
  if (typeof window === 'undefined' || listenersInitialized) return;
  listenersInitialized = true;

  updateSnapshot({
    isMounted: true,
    standalone: readIsStandalone(),
    supportsWebInstall: readSupportsWebInstall(),
  });

  const handleBeforeInstall = (event: Event) => {
    event.preventDefault();
    updateSnapshot({
      deferredPrompt: event as BeforeInstallPromptEvent,
      installed: false,
    });
  };

  const handleAppInstalled = () => {
    updateSnapshot({
      deferredPrompt: null,
      installed: true,
    });
  };

  const standaloneMedia = window.matchMedia('(display-mode: standalone)');
  const handleDisplayModeChange = () => {
    updateSnapshot({ standalone: readIsStandalone() });
  };

  window.addEventListener('beforeinstallprompt', handleBeforeInstall);
  window.addEventListener('appinstalled', handleAppInstalled);
  standaloneMedia.addEventListener?.('change', handleDisplayModeChange);
}

function subscribePwa(listener: () => void) {
  initPwaListeners();
  storeListeners.add(listener);
  return () => {
    storeListeners.delete(listener);
  };
}

function getClientSnapshot(): PwaSnapshot {
  initPwaListeners();
  return clientSnapshot;
}

function getServerSnapshot(): PwaSnapshot {
  return SERVER_SNAPSHOT;
}

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Start capturing `beforeinstallprompt` immediately at app root
    // so routes that mount PwaInstallButton later never miss the event.
    initPwaListeners();

    if (!('serviceWorker' in navigator)) return;

    const register = () => {
      void navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .catch(() => {
          // Non-fatal in private browsing or restricted origins
        });
    };

    if (document.readyState === 'complete') {
      register();
      return;
    }

    window.addEventListener('load', register, { once: true });
    return () => window.removeEventListener('load', register);
  }, []);

  return null;
}

export function PwaInstallButton({
  compact = false,
  className = '',
  appName = 'Wakeru',
}: {
  compact?: boolean;
  className?: string;
  appName?: string;
}) {
  const { isMounted, deferredPrompt, installed, standalone, supportsWebInstall } =
    useSyncExternalStore(subscribePwa, getClientSnapshot, getServerSnapshot);

  const [isBusy, setIsBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const canPromptInstall =
    isMounted &&
    !installed &&
    !standalone &&
    (supportsWebInstall || deferredPrompt !== null);

  const handleInstallClick = async () => {
    if (isBusy || !canPromptInstall) return;
    setIsBusy(true);
    setStatusMessage('');

    try {
      const nav = window.navigator as NavigatorWithInstall;

      if (supportsWebInstall && typeof nav.install === 'function') {
        await nav.install();
        updateSnapshot({ deferredPrompt: null, installed: true });
        setStatusMessage(`${appName} was installed or opened.`);
        return;
      }

      if (deferredPrompt) {
        const promptEvent = deferredPrompt;
        updateSnapshot({ deferredPrompt: null });
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;

        if (outcome === 'accepted') {
          updateSnapshot({ installed: true });
          setStatusMessage(`${appName} was installed.`);
        } else {
          setStatusMessage('Installation canceled.');
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setStatusMessage('Installation was canceled or could not complete.');
      } else {
        setStatusMessage('Installation could not start.');
      }
    } finally {
      setIsBusy(false);
    }
  };

  if (!canPromptInstall) {
    return statusMessage ? (
      <span role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </span>
    ) : null;
  }

  return (
    <>
      <button
        type="button"
        disabled={isBusy}
        aria-busy={isBusy || undefined}
        aria-label={`Install ${appName} app`}
        title={`Install ${appName} app`}
        onClick={() => void handleInstallClick()}
        className={`inline-flex shrink-0 items-center justify-center border font-semibold transition-all hover:opacity-90 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60 cursor-pointer ${className}`}
        style={{
          minHeight: 'var(--token-semantic-sizes-touch-target-min)',
          borderRadius: 'var(--token-semantic-radii-control)',
          paddingInline: compact
            ? 'var(--token-primitive-spacing-2-5)'
            : 'var(--token-primitive-spacing-3-5)',
          gap: compact
            ? 'var(--token-primitive-spacing-1-5)'
            : 'var(--token-primitive-spacing-2)',
          fontSize: 'var(--token-semantic-typography-caption-size)',
          backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
          borderColor: 'var(--token-semantic-colors-border-default)',
          color: 'var(--token-semantic-colors-interaction-primary-default)',
        }}
      >
        {isBusy ? (
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
        ) : (
          <AppIcon name="download" size={compact ? 14 : 15} />
        )}
        <span className="whitespace-nowrap">
          {isBusy ? 'Installing…' : compact ? 'Install' : 'Install App'}
        </span>
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </span>
    </>
  );
}// 'use client';

// import React, { useEffect, useState, useSyncExternalStore } from 'react';
// import { AppIcon } from '@/design-system/components/AppIcon';

// interface BeforeInstallPromptEvent extends Event {
//   readonly platforms: string[];
//   readonly userChoice: Promise<{
//     outcome: 'accepted' | 'dismissed';
//     platform: string;
//   }>;
//   prompt(): Promise<void>;
// }

// interface NavigatorWithInstall extends Navigator {
//   install?: () => Promise<void>;
//   standalone?: boolean;
// }

// const emptySubscribe = () => () => {};

// function getIsStandalone(): boolean {
//   if (typeof window === 'undefined') return false;
//   const nav = window.navigator as NavigatorWithInstall;
//   return (
//     window.matchMedia('(display-mode: standalone)').matches ||
//     Boolean(nav.standalone)
//   );
// }

// export function ServiceWorkerRegister() {
//   useEffect(() => {
//     if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
//       return;
//     }

//     const register = () => {
//       void navigator.serviceWorker
//         .register('/sw.js', { scope: '/' })
//         .catch(() => {
//           // Non-fatal in private browsing or restricted origins
//         });
//     };

//     if (document.readyState === 'complete') {
//       register();
//     } else {
//       window.addEventListener('load', register, { once: true });
//       return () => window.removeEventListener('load', register);
//     }
//   }, []);

//   return null;
// }

// export function PwaInstallButton({
//   compact = false,
//   className = '',
// }: {
//   compact?: boolean;
//   className?: string;
// }) {
//   const isMounted = useSyncExternalStore(
//     emptySubscribe,
//     () => true,
//     () => false,
//   );
//   const [deferredPrompt, setDeferredPrompt] =
//     useState<BeforeInstallPromptEvent | null>(null);
//   const [isBusy, setIsBusy] = useState(false);
//   const [installed, setInstalled] = useState(false);
//   const [statusMessage, setStatusMessage] = useState('');

//   const supportsWebInstall =
//     isMounted &&
//     typeof window !== 'undefined' &&
//     typeof (window.navigator as NavigatorWithInstall).install === 'function';

//   useEffect(() => {
//     if (typeof window === 'undefined') return;

//     const handleBeforeInstall = (event: Event) => {
//       event.preventDefault();
//       setDeferredPrompt(event as BeforeInstallPromptEvent);
//     };

//     const handleAppInstalled = () => {
//       setDeferredPrompt(null);
//       setInstalled(true);
//       setStatusMessage('TripSplit was installed.');
//     };

//     window.addEventListener('beforeinstallprompt', handleBeforeInstall);
//     window.addEventListener('appinstalled', handleAppInstalled);
//     return () => {
//       window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
//       window.removeEventListener('appinstalled', handleAppInstalled);
//     };
//   }, []);

//   const standalone = isMounted ? getIsStandalone() : false;
//   const canPromptInstall =
//     isMounted &&
//     !installed &&
//     !standalone &&
//     (supportsWebInstall || deferredPrompt !== null);

//   if (!canPromptInstall) {
//     return statusMessage ? (
//       <span role="status" className="sr-only">
//         {statusMessage}
//       </span>
//     ) : null;
//   }

//   const handleInstallClick = async () => {
//     if (isBusy) return;
//     setIsBusy(true);
//     setStatusMessage('');

//     try {
//       const nav = window.navigator as NavigatorWithInstall;
//       if (supportsWebInstall && typeof nav.install === 'function') {
//         await nav.install();
//         setInstalled(true);
//         setStatusMessage('The app was installed or opened.');
//       } else if (deferredPrompt) {
//         const promptEvent = deferredPrompt;
//         setDeferredPrompt(null);
//         await promptEvent.prompt();
//         const { outcome } = await promptEvent.userChoice;
//         if (outcome === 'accepted') {
//           setInstalled(true);
//           setStatusMessage('The app was installed.');
//         } else {
//           setStatusMessage('Installation canceled.');
//         }
//       }
//     } catch (error) {
//       if (error instanceof DOMException && error.name === 'AbortError') {
//         setStatusMessage('Installation was canceled or could not complete.');
//       } else {
//         setStatusMessage('Installation could not start.');
//       }
//     } finally {
//       setIsBusy(false);
//     }
//   };

//   return (
//     <>
//       <button
//         type="button"
//         onClick={() => void handleInstallClick()}
//         aria-disabled={isBusy ? 'true' : undefined}
//         aria-label="Install TripSplit app"
//         className={`inline-flex items-center justify-center rounded-xl border font-semibold transition-colors cursor-pointer ${className}`}
//         style={{
//           minHeight: 'var(--token-semantic-sizes-touch-target-min)',
//           paddingInline: compact
//             ? 'var(--token-primitive-spacing-2)'
//             : 'var(--token-primitive-spacing-3-5)',
//           gap: compact
//             ? 'var(--token-primitive-spacing-1)'
//             : 'var(--token-primitive-spacing-1-5)',
//           fontSize: 'var(--token-semantic-typography-xs-size)',
//           backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
//           borderColor: 'var(--token-semantic-colors-border-strong)',
//           color: 'var(--token-semantic-colors-interaction-primary-default)',
//         }}
//       >
//         <AppIcon name="download" size={compact ? 14 : 15} />
//         <span>{isBusy ? 'Installing...' : compact ? 'Install' : 'Install App'}</span>
//       </button>
//       <span role="status" className="sr-only">
//         {statusMessage}
//       </span>
//     </>
//   );
// }
