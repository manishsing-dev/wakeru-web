'use client';

import { useMemo, useState } from 'react';
import { localVendorApi } from '@/api/vendor';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { Typography } from '@/design-system/components/Typography';
import { useRegionStore } from '@/stores/region.store';
import { useAuth } from '@/features/auth/AuthContext';
import { getActiveQueryScope } from '@/lib/queryScope';
import { sameClaimScope } from '@/lib/settlementClaimNotifications';
import { isExplicitListingTimeZone, listingTimeZoneReceipt } from '@/lib/listingTimeZone';
import { showToast } from '@/stores/toast.store';
import type { Business } from '@/types/local.types';

export function ListingTimeZoneEditor({ business, refresh }: { business: Business; refresh: () => void }) {
  const region = useRegionStore(state => state.regionCode);
  const { user, isAuthenticated } = useAuth();
  const scope = getActiveQueryScope();
  const ready = Boolean(isAuthenticated && user?._id === scope.userId && region === scope.region &&
    business.regionCode === region && business.vendorId && business.id);
  const saved = isExplicitListingTimeZone(business.timeZone) ? business.timeZone : business.timeZone === null ? null : undefined;
  const [choice, setChoice] = useState(saved || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const zones = useMemo(() => {
    const values = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
    return Array.from(new Set(['UTC', ...values])).sort();
  }, []);
  const editable = ready && saved !== undefined && business.businessDetailsAccess === 'editor';
  const valid = isExplicitListingTimeZone(choice);
  return (
    <Card variant="outlined" padding="md" className="space-y-3">
      <Typography variant="h3" weight="bold" color="textPrimary">Listing time zone</Typography>
      <Typography variant="caption" color="textSecondary">
        {ready && saved ? `Saved time zone: ${saved}` : ready && saved === null ? 'Not configured. No listing-local date or time is assumed.' : 'Current listing time zone is unavailable.'}
      </Typography>
      {editable ? (
        <form className="space-y-3" onSubmit={async event => {
          event.preventDefault();
          if (busy || !valid || choice === saved || !sameClaimScope(scope, getActiveQueryScope()) || saved === undefined) return;
          setBusy(true); setError('');
          try {
            const expected = { id: business.id, vendorId: business.vendorId, regionCode: region, timeZone: choice };
            const result = await localVendorApi.setListingTimeZone(business.id, { timeZone: choice, expectedTimeZone: saved }, { regionCode: region, skipRetry: true, skipAuthRefresh: true });
            if (!sameClaimScope(scope, getActiveQueryScope()) || !listingTimeZoneReceipt(result, expected)) throw new Error('Time zone save was not confirmed.');
            const readback = await localVendorApi.getBusinessById(business.id, { view: 'full', regionCode: region });
            if (!sameClaimScope(scope, getActiveQueryScope()) || !listingTimeZoneReceipt(readback, expected)) throw new Error('Current listing time zone could not be verified.');
            showToast.success('Time zone saved', choice);
            refresh();
          } catch (e) {
            if (!sameClaimScope(scope, getActiveQueryScope())) return;
            setError(e instanceof Error ? e.message : 'Time zone save was not confirmed.');
          } finally { if (sameClaimScope(scope, getActiveQueryScope())) setBusy(false); }
        }}>
          <label className="block space-y-1 text-sm" htmlFor="listing-time-zone">
            <span>Choose the time zone where the listing operates</span>
            <input id="listing-time-zone" className="w-full rounded-lg border p-2 bg-transparent" list="listing-time-zone-options"
              placeholder="e.g. Asia/Kolkata" autoComplete="off" value={choice}
              onChange={e => setChoice(e.target.value)} disabled={busy || Boolean(error)}
              aria-invalid={Boolean(choice && !valid)} aria-describedby="listing-time-zone-hint" />
          </label>
          <datalist id="listing-time-zone-options">{zones.map(zone => <option key={zone} value={zone} />)}</datalist>
          <p id="listing-time-zone-hint" className="text-sm">Use an IANA name for the actual listing location. This does not change existing booking or offer timestamps.</p>
          {choice && !valid ? <p role="alert" className="text-sm">Enter a valid named IANA time zone.</p> : null}
          {error ? <div className="space-y-2"><p role="alert" className="text-sm">{error} Refresh and check the saved value before retrying.</p><Button type="button" variant="outline" onClick={refresh}>Refresh listing</Button></div> : null}
          <Button type="submit" disabled={!valid || choice === saved || busy || Boolean(error)} isLoading={busy} variant="primary">Save time zone</Button>
        </form>
      ) : null}
      {ready && saved !== undefined && !editable ? <Typography variant="caption" color="textSecondary">An authorized listing manager or owner can edit this setting.</Typography> : null}
    </Card>
  );
}
