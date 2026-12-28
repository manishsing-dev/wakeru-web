'use client';
import { useRegionStore } from '@/stores/region.store';
import { queryKeys } from '@/hooks/queryKeys';
import { verifiedLaunchChecklist } from '@/lib/vendorWorkspaceProof';
import { usePreviewRead } from './usePreviewRead';

export function useVerifiedLaunchChecklist(businessId?: string, enabled = true) {
  const id = businessId ?? '';
  const region = useRegionStore(state => state.regionCode);
  return usePreviewRead(id, Boolean(id) && enabled, `/vendor/businesses/${id}/setup-checklist`,
    raw => verifiedLaunchChecklist(raw, id, region), queryKeys.local.vendorSetupChecklist(id));
}
