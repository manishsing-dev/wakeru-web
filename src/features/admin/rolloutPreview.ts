export interface RolloutFlagsSnapshot {
  marketplaceEnabled?: boolean;
  vendorRegistrationEnabled?: boolean;
  adsEnabled?: boolean;
}

export interface RolloutRegionSnapshot {
  regionCode: string;
  displayName?: string;
  marketplaceEnabled?: boolean;
  checkoutEnabled?: boolean;
  readOnlyMode?: boolean;
}

export type EffectiveFlagState = 'ON' | 'OFF' | 'UNAVAILABLE';

export interface EffectiveRolloutRow {
  regionCode: string;
  displayName: string;
  client: 'Web (wakeru-web)' | 'Mobile (TripSplitNative)';
  marketplace: EffectiveFlagState;
  checkout: EffectiveFlagState;
  vendorRegistration: EffectiveFlagState;
  ads: EffectiveFlagState;
  observationNote: string;
}

export function computeEffectiveRolloutRows(
  flags: RolloutFlagsSnapshot | null | undefined,
  regions: RolloutRegionSnapshot[],
): EffectiveRolloutRow[] {
  const unavailable = !flags;
  const globalMarketplace = Boolean(flags?.marketplaceEnabled);
  const globalVendorReg = flags ? flags.vendorRegistrationEnabled !== false : false;
  const globalAds = Boolean(flags?.adsEnabled);

  const toState = (value: boolean): EffectiveFlagState =>
    unavailable ? 'UNAVAILABLE' : value ? 'ON' : 'OFF';

  return regions.flatMap((region) => {
    const readOnly = Boolean(region.readOnlyMode);
    const regionalMarketplace = Boolean(region.marketplaceEnabled);
    const regionalCheckout = Boolean(region.checkoutEnabled);

    const marketplace = toState(globalMarketplace && regionalMarketplace && !readOnly);
    const checkout = toState(
      globalMarketplace && regionalMarketplace && regionalCheckout && !readOnly,
    );
    const vendorRegistration = toState(globalVendorReg && !readOnly);
    const ads = toState(globalAds && !readOnly);
    const displayName = region.displayName || region.regionCode;

    return [
      {
        regionCode: region.regionCode,
        displayName,
        client: 'Web (wakeru-web)',
        marketplace,
        checkout,
        vendorRegistration,
        ads,
        observationNote: unavailable
          ? 'Flags unavailable — refresh before publishing'
          : readOnly
            ? 'Read-only override active'
            : 'Computed from current admin config',
      },
      {
        regionCode: region.regionCode,
        displayName,
        client: 'Mobile (TripSplitNative)',
        marketplace,
        checkout,
        vendorRegistration,
        ads,
        observationNote: unavailable
          ? 'Flags unavailable — device keeps last cached /config/flags'
          : 'Maps marketplace_enabled / vendor_registration_enabled / ads_enabled; offline clients may retain stale cache',
      },
    ];
  });
}
