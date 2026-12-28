'use client';

import { useEffect, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/features/auth/AuthContext';
import { ThemeProvider } from '@/features/appearance/ThemeProvider';
import { BackgroundPatternProvider } from '@/components/background-patterns';
import { PwaInstallButton, ServiceWorkerRegister } from '@/components/pwa/PwaSupport';
import { AppErrorBoundary } from '@/design-system/components/AppErrorBoundary';
import { ConsentBanner } from '@/components/privacy/ConsentBanner';
import { useRegionStore } from '@/stores/region.store';
import { subscribeRegionChange } from '@/api/client';
import { setActiveQueryRegion } from '@/lib/queryScope';
import { useDialogQueue } from '@/stores/dialog.store';
import { useToastStore } from '@/stores/toast.store';

const AppDialogHost = dynamic(() => import('@/design-system/components/AppDialogHost').then(m => m.AppDialogHost), { ssr: false });
const ToastHost = dynamic(() => import('@/design-system/components/ToastHost').then(m => m.ToastHost), { ssr: false });

function RouteOverlays() {
  const pathname = usePathname();
  const activeDialog = useDialogQueue(s => Boolean(s.active));
  const hasToasts = useToastStore(s => s.toasts.length > 0);
  // Landing has its own menu dialog. Keep global overlays available if actually
  // needed (for instance after sign-out), without preloading their animation runtime.
  return <>
    {(pathname !== '/' || activeDialog) && <AppDialogHost />}
    {(pathname !== '/' || hasToasts) && <ToastHost />}
  </>;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            gcTime: 10 * 60_000,
            refetchOnWindowFocus: false,
            refetchOnReconnect: true,
            retry: false,
            retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 8000),
          },
          mutations: {
            retry: 0,
          },
        },
      }),
  );

  useEffect(() => {
    useRegionStore.getState().rehydrate();
    return subscribeRegionChange((region) => {
      setActiveQueryRegion(region);
      void queryClient.cancelQueries();
      queryClient.clear();
    });
  }, [queryClient]);

  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BackgroundPatternProvider>
            <AppErrorBoundary>
              <ServiceWorkerRegister />
              {children}
              <ConsentBanner />
              <RouteOverlays />
            </AppErrorBoundary>
          </BackgroundPatternProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export { PwaInstallButton };
