'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/features/auth/AuthContext';
import { ThemeProvider } from '@/features/appearance/ThemeProvider';
import { BackgroundPatternProvider } from '@/components/background-patterns';
import { PwaInstallButton, ServiceWorkerRegister } from '@/components/pwa/PwaSupport';
import { AppDialogHost } from '@/design-system/components/AppDialogHost';
import { AppErrorBoundary } from '@/design-system/components/AppErrorBoundary';
import { ToastHost } from '@/design-system/components/ToastHost';
import { ConsentBanner } from '@/components/privacy/ConsentBanner';
import { useRegionStore } from '@/stores/region.store';
import { subscribeRegionChange } from '@/api/client';
import { setActiveQueryRegion } from '@/lib/queryScope';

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
              <AppDialogHost />
              <ToastHost />
            </AppErrorBoundary>
          </BackgroundPatternProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export { PwaInstallButton };
