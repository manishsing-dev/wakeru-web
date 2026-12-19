'use client';

import React, { Suspense } from 'react';
import { VendorOnboardingWizard } from '@/features/vendor/VendorOnboardingWizard';
import { Skeleton } from '@/design-system/components/Feedback';

export default function VendorOnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl space-y-4">
          <Skeleton height={80} />
          <Skeleton height={280} />
        </div>
      }
    >
      <VendorOnboardingWizard />
    </Suspense>
  );
}
