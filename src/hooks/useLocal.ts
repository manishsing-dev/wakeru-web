import { verifiedDiscoveryList, sameDiscoveryListScope, discoveryListScope } from '@/lib/discoveryListProof';
import { validMarketplaceAvailabilityRequest, verifiedMarketplaceAvailability } from '@/lib/marketplaceAvailabilityProof';
import {reservationMatchesFilter,type VendorReservationFilter} from '@/lib/vendorReservationProof';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from './queryKeys';
import { localDiscoverApi } from '@/api/discover';
import { localMasterApi, localServicesApi } from '@/api/master';
import { localVendorApi } from '@/api/vendor';
import { APIError, type RegionCode } from '@/api/client';
import { verifiedCreatedDraft, verifiedListingDetail } from '@/lib/vendorDraftFlow';
import { requireVendorServiceDirectory } from '@/lib/vendorServiceDirectory';
import { beginDraftAttempt, completeDraftAttempt, draftReceiptContext, releaseDefinitivelyRejectedDraft } from '@/lib/vendorDraftReceipt';
import { collectVerifiedLeads, verifiedInboxConversations, verifiedListingChoices } from '@/lib/verifiedVendorLeads';
import { exactKycSubmission, validPrivateKycUpload, verifiedAdminKycRows, verifiedVendorKycRead } from '@/lib/privateKycProof';
import { localAdminApi } from '@/api/admin';
import { isAdminUser } from '@/lib/roleHelpers';
import { useAuth } from '@/features/auth/AuthContext';
import { useRegionStore } from '@/stores/region.store';
import { getActiveQueryScope, getActiveQueryScopeRevision, type QueryScope } from '@/lib/queryScope';
import { safeVendorReservation,type SafeVendorReservation } from '@/lib/vendorReservationProof';
import { currentVendorBookingDetail,currentVendorBookingListRow } from '@/lib/vendorBookingReview';
import { vendorFinanceScope,ownedVendorRow,ownedVendorRows,ownedVendorPayoutSettings,type VendorFinanceScope } from '@/lib/vendorFinanceScope';
import { verifiedVendorAnalytics } from '@/lib/verifiedVendorAnalytics';
import { sameClaimScope } from '@/lib/settlementClaimNotifications';
import { liveReservationVoucher } from '@/lib/reservationVoucherProof';
import { ownedBookingStatus } from '@/lib/ownedBookingStatus';
import {
  buildMasterLookupIndex,
  filterActiveSorted,
  getOfflineGeoCities,
  getOfflineGeoCountries,
  getOfflineGeoStates,
  getOfflineMasterBootstrapFallback,
  resolveMasterLabel,
  type TranslatableMasterEntry,
} from '@/constants/masterFallback';
import {
  applyOptimisticBookingStatusUpdate,
  type VendorStatusActionInput,
} from '@/lib/bookingHelpers';
import type {
  BookingRequest,
  Business,
  BusinessConversation,
  BusinessMedia,
  BusinessMessage,
  BusinessOffer,
  BusinessReview,
  BusinessService,
  Campaign,
  MasterBootstrapPayload,
  MasterCity,
  MasterCountry,
  MasterFxRates,
  MasterItem,
  MasterLookupEntry,
  MasterState,
  Reservation,
  ResolvedServiceCatalog,
  VendorProfile,
} from '@/types/local.types';

const MASTER_BOOTSTRAP_STORAGE_PREFIX = 'wakeru:master_bootstrap:';
const GEO_STORAGE_PREFIX = 'wakeru:geo:';
const FX_STORAGE_PREFIX = 'wakeru:fx:';
const BOOKINGS_VAULT_KEY = 'wakeru:voucher_bookings_v1';
const MASTER_STALE_TIME_MS = 1000 * 60 * 60 * 12;
const MASTER_GC_TIME_MS = 1000 * 60 * 60 * 24;
const GEO_STALE_TIME_MS = 1000 * 60 * 60 * 12;
const FX_STALE_TIME_MS = 1000 * 60 * 30;

function readStorageJson<T>(key: string): T | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return undefined;
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

function writeStorageJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

function extractArray<T>(raw: unknown, nestedKeys: string[] = []): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.data)) return obj.data as T[];
    for (const k of nestedKeys) {
      if (Array.isArray(obj[k])) return obj[k] as T[];
    }
    if (obj.data && typeof obj.data === 'object') {
      const inner = obj.data as Record<string, unknown>;
      for (const k of nestedKeys) {
        if (Array.isArray(inner[k])) return inner[k] as T[];
      }
    }
  }
  return [];
}

function saveCachedBookings(items: BookingRequest[]): void {
  if (!Array.isArray(items) || items.length === 0) return;
  const existing = readStorageJson<Record<string, BookingRequest>>(BOOKINGS_VAULT_KEY) || {};
  for (const item of items) {
    if (item?.id) existing[item.id] = item;
  }
  writeStorageJson(BOOKINGS_VAULT_KEY, existing);
}

function getCachedBookings(): BookingRequest[] {
  const map = readStorageJson<Record<string, BookingRequest>>(BOOKINGS_VAULT_KEY);
  return map ? Object.values(map) : [];
}


// ============================================================
// Discovery & Business Hooks
// ============================================================

// Discovery responses can include viewer ownership. Keep them bound to both
// the requested region and current account generation, including anonymous.
function useDiscoveryList(
  kind: 'nearby' | 'destination',
  params: { lat?: number; lng?: number; radius?: number; category?: string; city?: string; country?: string },
  requested: boolean,
) {
  const { user, isAuthenticated, isInitialized } = useAuth();
  const region = useRegionStore(s => s.regionCode);
  const hydrated = useRegionStore(s => s.hydrated);
  const identity = isAuthenticated ? user?._id : 'anon';
  const captured = discoveryListScope({ ...getActiveQueryScope(), revision: getActiveQueryScopeRevision() }, region);
  const ready = isInitialized && hydrated;
  const exact = () => identity === captured.userId && region === captured.region &&
    sameDiscoveryListScope(captured, discoveryListScope({ ...getActiveQueryScope(), revision: getActiveQueryScopeRevision() }, useRegionStore.getState().regionCode)) &&
    useRegionStore.getState().regionCode === region;
  const enabled = requested && ready && exact();
  const query = useQuery({
    queryKey: ['local', kind, params, captured.userId, region, captured.revision],
    queryFn: async ({ signal }) => {
      if (!enabled || !exact()) throw new Error('Discovery scope unavailable');
      const response = kind === 'nearby'
        ? await localDiscoverApi.getNearbyBusinesses(params.lat!, params.lng!, params.radius, params.category, region, signal)
        : await localDiscoverApi.getDestinationBusinesses(params.city!, params.country!, params.category, region, signal);
      if (signal.aborted || !exact()) throw new Error('Discovery scope changed');
      const rows = verifiedDiscoveryList(response, region);
      if (!rows) throw new Error('Discovery results unavailable');
      return rows;
    },
    enabled,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  // No stale successful rows after an invalid/refused response or scope change.
  return {
    ...query,
    data: enabled && exact() && !query.isError ? query.data : undefined,
    isError: requested && ready && (!enabled || !exact() || query.isError),
    isLoading: requested && (!ready || (enabled && query.isLoading)),
  };
}

export function useNearbyBusinesses(
  lat?: number,
  lng?: number,
  radius?: number,
  category?: string,
) {
  return useDiscoveryList('nearby', { lat, lng, radius, category }, lat !== undefined && lng !== undefined);
}

export function useDestinationBusinesses(
  city?: string,
  country = 'India',
  category?: string,
) {
  return useDiscoveryList('destination', { city, country, category }, Boolean(city));
}

export function useBusinessDetail(id?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.business(id || ''),
    queryFn: async () => {
      if (!id) return null;
      const res = await localDiscoverApi.getBusinessDetail(id);
      return res.data ?? null;
    },
    enabled: Boolean(id) && enabled,
    staleTime: 2 * 60 * 1000,
    retry: 1,
  });
}

export function useBusinessServices(businessId?: string) {
  return useQuery({
    queryKey: queryKeys.local.services(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localDiscoverApi.getBusinessServices(businessId);
      return extractArray<BusinessService>(res, ['services']);
    },
    enabled: Boolean(businessId),
    staleTime: 5 * 60 * 1000,
  });
}

export function useBusinessOffers(businessId?: string) {
  return useQuery({
    queryKey: queryKeys.local.offers(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localDiscoverApi.getBusinessOffers(businessId);
      return extractArray<BusinessOffer>(res, ['offers']);
    },
    enabled: Boolean(businessId),
    staleTime: 5 * 60 * 1000,
  });
}

export function useBusinessReviews(businessId?: string) {
  return useQuery<BusinessReview[]>({
    queryKey: queryKeys.local.reviews(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localDiscoverApi.getBusinessReviews(businessId);
      return extractArray<BusinessReview>(res, ['reviews']);
    },
    enabled: Boolean(businessId),
    staleTime: 3 * 60 * 1000,
  });
}

export function useReviewsSummary(businessId?: string) {
  return useQuery({
    queryKey: queryKeys.local.reviewsSummary(businessId || ''),
    queryFn: async () => {
      if (!businessId) return null;
      const res = await localDiscoverApi.getReviewsSummary(businessId);
      return res.data ?? null;
    },
    enabled: Boolean(businessId),
    staleTime: 5 * 60 * 1000,
  });
}

export function useCompareBusinesses(ids?: string) {
  return useQuery({
    queryKey: queryKeys.local.compare(ids || ''),
    queryFn: async () => {
      if (!ids) return [];
      const res = await localDiscoverApi.compareBusinesses(ids);
      return extractArray<Business>(res, ['businesses']);
    },
    enabled: Boolean(ids),
  });
}

// ============================================================
// Traveler Bookings & Reservations Hooks
// ============================================================

export function useTravelerBookings() {
  return useQuery({
    queryKey: queryKeys.local.travelerBookings,
    queryFn: async () => {
      try {
        const res = await localDiscoverApi.getTravelerBookings();
        const bookings = extractArray<BookingRequest>(res, ['bookings', 'requests']);
        saveCachedBookings(bookings);
        return bookings;
      } catch (err) {
        const cached = getCachedBookings();
        if (cached.length > 0) return cached;
        throw err;
      }
    },
    initialData: () => {
      const cached = getCachedBookings();
      return cached.length > 0 ? cached : undefined;
    },
    initialDataUpdatedAt: 0,
  });
}

/** Checkout detail is live owned data only, never a stale vault cache after denial. */
export function useTravelerBookingDetail(id?: string) {
  const scope=getActiveQueryScope();
  return useQuery({
    queryKey:queryKeys.local.travelerBookingDetail(id||''),
    queryFn:async()=>{
      if(!id)return null;
      const res=await localDiscoverApi.getTravelerBookingDetail(id);
      if(!sameClaimScope(scope,getActiveQueryScope()))throw Error('Booking account changed');
      const data=res?.data??null;
      if(data){
        const owned=data as BookingRequest & {travelerUserId?:string|null;regionCode?:string|null};
        if(owned.id!==id||!(owned.travelerUserId===scope.userId||(owned.travelerUserId===null&&Boolean(owned.travelerHash)))||
          (owned.regionCode!=null&&owned.regionCode!==scope.region))throw Error('Booking ownership or identity unavailable');
      }
      return data;
    },
    enabled:Boolean(id)&&scope.userId!=='anon',
    staleTime:0,
    retry:false,
  });
}

/** Authoritative read-only payment state; no stale or cached checkout decisions. */
export function useOwnedBookingPaymentStatus(id?:string){
  const scope=getActiveQueryScope();
  return useQuery({
    queryKey:[...queryKeys.local.travelerBookingDetail(id||''),'payment-status'],
    queryFn:async()=>{
      if(!id)return null;
      const result=await localDiscoverApi.getTravelerBookingPaymentStatus(id);
      if(!sameClaimScope(scope,getActiveQueryScope()))throw Error('Booking account changed');
      const status=ownedBookingStatus(result?.data,id);
      if(!status)throw Error('Owned payment status unavailable');
      return status;
    },
    enabled:Boolean(id)&&scope.userId!=='anon',
    staleTime:0,
    retry:false,
  });
}

/** Current-owner live reservation metadata only. Existing vault storage is left
 * untouched; it cannot prove account/region ownership or credential validity. */
export function useTravelerReservationDetail(id?:string){
  const scope=getActiveQueryScope();
  return useQuery({
    queryKey:queryKeys.local.travelerReservationDetail(id||''),
    queryFn:async()=>{
      if(!id)return null;
      const result=await localDiscoverApi.getTravelerReservationDetail(id);
      if(!sameClaimScope(scope,getActiveQueryScope()))throw Error('Reservation account changed');
      const voucher=liveReservationVoucher(result?.data,id,scope);
      if(!voucher)throw Error('Reservation ownership or identity unavailable');
      return voucher;
    },
    enabled:Boolean(id)&&scope.userId!=='anon',
    staleTime:0,
    retry:false,
  });
}

export function useCreateBookingRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      payload,regionCode,
    }: {
      businessId: string;
      payload: Parameters<typeof localDiscoverApi.createBookingRequest>[1];regionCode?:RegionCode;
    }) => localDiscoverApi.createBookingRequest(businessId, payload,regionCode),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.travelerBookings,
      });
    },
  });
}

export function useServiceAvailability(
  businessId?: string,
  params?: {
    serviceId?: string;
    checkIn?: string;
    checkOut?: string;
    unitsNeeded?: number;
  },
) {
  const request = {
    businessId: businessId || '',
    serviceId: params?.serviceId || '',
    checkIn: params?.checkIn || '',
    checkOut: params?.checkOut || '',
    unitsNeeded: params?.unitsNeeded ?? 1,
  };
  const region=useRegionStore(s=>s.regionCode),scope=getActiveQueryScope(),revision=getActiveQueryScopeRevision();
  const exactScope=()=>scope.userId!=='anon'&&scope.region===region&&getActiveQueryScopeRevision()===revision;
  const enabled = validMarketplaceAvailabilityRequest(request)&&exactScope();
  const query = useQuery({
    queryKey: ['local', 'availability',region,scope.userId,revision, request.businessId, request.serviceId, request.checkIn, request.checkOut, request.unitsNeeded],
    queryFn: async () => {
      if(!enabled||!exactScope())return null;
      const res = await localDiscoverApi.checkAvailability(request.businessId, { serviceId: request.serviceId, checkIn: request.checkIn, checkOut: request.checkOut, unitsNeeded: request.unitsNeeded },region);
      if(!exactScope())throw new Error('Availability scope changed');
      const verified = verifiedMarketplaceAvailability(res,request);
      if (!verified) throw new Error('Availability evidence unavailable');
      return verified;
    },
    enabled,
    // A current inventory reading does not reserve the unit. Never reuse another quantity's proof.
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: enabled ? 15_000 : false,
    retry: false,
  });
  // Fence display to the exact verified response and expire it even when no
  // render or network response occurs. A new response must earn fresh proof.
  const [freshProof, setFreshProof] = useState<typeof query.data>(undefined);
  useEffect(() => {
    const proof = query.data;
    if (!enabled || query.isFetching || query.isError || !proof) return;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const verify = setTimeout(() => {
      const remaining = Date.parse(proof.checkedAt) + 30_000 - Date.now();
      if (!Number.isFinite(remaining) || remaining <= 0) {
        setFreshProof(undefined);
        return;
      }
      setFreshProof(proof);
      expiry = setTimeout(() => setFreshProof(undefined), remaining);
    }, 0);
    return () => { clearTimeout(verify); if (expiry !== undefined) clearTimeout(expiry); };
  }, [enabled, query.data, query.isFetching, query.isError]);
  const valid = enabled && !query.isFetching && !query.isError && query.data !== undefined && freshProof === query.data;
  return { ...query, data: valid ? query.data : undefined };
}

export function useCancelBookingRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: string | { requestId: string; reason?: string }) => {
      const requestId = typeof input === 'string' ? input : input.requestId;
      const reason = typeof input === 'string' ? undefined : input.reason;
      return localDiscoverApi.cancelBookingRequest(requestId, reason);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.travelerBookings,
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'traveler', 'booking'],
      });
      void queryClient.invalidateQueries({ queryKey: ['local', 'vendor'] });
      void queryClient.invalidateQueries({
        queryKey: ['vendor', 'all-inbound-bookings'],
      });
    },
  });
}

export function useCreateReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      payload,
    }: {
      businessId: string;
      payload: Parameters<typeof localDiscoverApi.createReview>[1];
    }) => localDiscoverApi.createReview(businessId, payload),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.reviews(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.reviewsSummary(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorReviews(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.business(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
    },
  });
}

export function useReportBusiness() {
  return useMutation({
    mutationFn: ({
      id,
      reason,
      details,
    }: {
      id: string;
      reason: string;
      details?: string;
    }) => localDiscoverApi.reportBusiness(id, reason, details),
  });
}

export function useRecordInteraction() {
  return useMutation({
    mutationFn: ({
      id,
      type,
    }: {
      id: string;
      type: Parameters<typeof localDiscoverApi.recordInteraction>[1];
    }) => localDiscoverApi.recordInteraction(id, type),
  });
}

// ============================================================
// Master Data Hooks (Unified Versioned Bootstrap)
// ============================================================

interface StoredMasterBootstrapEnvelope {
  etag?: string;
  updatedAt: number;
  payload: MasterBootstrapPayload;
}

export function useMasterBootstrap(explicitRegion?: string) {
  const storeRegion = useRegionStore((s) => s.regionCode);
  const regionCode = (explicitRegion || storeRegion || 'IN').toUpperCase();
  const storageKey = `${MASTER_BOOTSTRAP_STORAGE_PREFIX}${regionCode}`;

  const cachedEnvelope = useMemo(
    () => readStorageJson<StoredMasterBootstrapEnvelope>(storageKey),
    [storageKey],
  );
  const fallbackPayload = useMemo(
    () =>
      cachedEnvelope?.payload || getOfflineMasterBootstrapFallback(regionCode),
    [cachedEnvelope, regionCode],
  );

  const query = useQuery<MasterBootstrapPayload>({
    queryKey: queryKeys.local.masterBootstrap(regionCode),
    queryFn: async () => {
      const latestStored =
        readStorageJson<StoredMasterBootstrapEnvelope>(storageKey);
      const ifNoneMatch =
        latestStored?.etag ||
        (latestStored?.payload?.version
          ? `"master-${regionCode}-${latestStored.payload.version}"`
          : undefined);
      try {
        const res = await localMasterApi.getBootstrap(regionCode, ifNoneMatch);
        if (res.status === 304 && latestStored?.payload) {
          return latestStored.payload;
        }
        const incoming = res.data?.data;
        if (incoming && typeof incoming === 'object' && incoming.regionCode) {
          const responseEtag =
            res.etag ||
            (incoming.version
              ? `"master-${regionCode}-${incoming.version}"`
              : undefined);
          writeStorageJson(storageKey, {
            etag: responseEtag,
            updatedAt: Date.now(),
            payload: incoming,
          } satisfies StoredMasterBootstrapEnvelope);
          return incoming;
        }
      } catch {
        // Fallback below
      }
      return (
        latestStored?.payload || getOfflineMasterBootstrapFallback(regionCode)
      );
    },
    placeholderData: fallbackPayload,
    staleTime: MASTER_STALE_TIME_MS,
    gcTime: MASTER_GC_TIME_MS,
  });

  const bootstrap = query.data || fallbackPayload;
  const allOptionsById = useMemo(
    () => buildMasterLookupIndex(bootstrap),
    [bootstrap],
  );
  const activeBusinessCategories = useMemo(
    () => filterActiveSorted(bootstrap.businessCategories),
    [bootstrap.businessCategories],
  );
  const activePriceUnits = useMemo(
    () => filterActiveSorted(bootstrap.priceUnits),
    [bootstrap.priceUnits],
  );
  const activeDestinations = useMemo(
    () => filterActiveSorted(bootstrap.destinations),
    [bootstrap.destinations],
  );
  const blueprintsBySlug = useMemo(() => {
    const map: Record<string, (typeof bootstrap.blueprints)[number]> = {};
    for (const bp of bootstrap.blueprints || []) {
      if (bp?.masterItemSlug) {
        map[bp.masterItemSlug.toLowerCase()] = bp;
      }
    }
    return map;
  }, [bootstrap]);
  const cancellationPolicies = useMemo(
    () => filterActiveSorted(bootstrap.cancellationPolicies),
    [bootstrap.cancellationPolicies],
  );
  const kycDocTypesForRegion = useMemo(
    () => filterActiveSorted(bootstrap.kycDocumentTypes),
    [bootstrap.kycDocumentTypes],
  );

  const resolveLabel = useCallback(
    (
      entryOrKey?: TranslatableMasterEntry | string | null,
      activeLocale?: string,
      fallbackLabel?: string,
    ) => {
      if (typeof entryOrKey === 'string') {
        const lookup =
          allOptionsById[entryOrKey] ||
          allOptionsById[`price_units:${entryOrKey}`] ||
          allOptionsById[`business_categories:${entryOrKey}`] ||
          allOptionsById[`amenities:${entryOrKey}`] ||
          allOptionsById[`vehicle_types:${entryOrKey}`] ||
          allOptionsById[`kyc:${entryOrKey}`] ||
          allOptionsById[`policy:${entryOrKey}`] ||
          allOptionsById[`filter:${entryOrKey}`];
        return resolveMasterLabel(
          lookup,
          activeLocale,
          fallbackLabel || entryOrKey,
        );
      }
      return resolveMasterLabel(entryOrKey, activeLocale, fallbackLabel);
    },
    [allOptionsById],
  );

  const getOptionById = useCallback(
    (idOrSlug: string, kind?: string): MasterLookupEntry | undefined => {
      if (kind && allOptionsById[`${kind}:${idOrSlug}`]) {
        return allOptionsById[`${kind}:${idOrSlug}`];
      }
      return allOptionsById[idOrSlug];
    },
    [allOptionsById],
  );

  return {
    ...query,
    bootstrap,
    version: bootstrap.version,
    regionCode: bootstrap.regionCode || regionCode,
    regionMeta: bootstrap.regionMeta,
    discoverFilters: bootstrap.discoverFilters,
    allOptionsById,
    activeBusinessCategories,
    activePriceUnits,
    activeDestinations,
    blueprintsBySlug,
    cancellationPolicies,
    kycDocTypesForRegion,
    resolveLabel,
    getOptionById,
  };
}

export function useDiscoverFilters(explicitRegion?: string) {
  const {
    discoverFilters,
    allOptionsById,
    resolveLabel,
    getOptionById,
    isLoading,
    isFetching,
    refetch,
  } = useMasterBootstrap(explicitRegion);

  return {
    filters: discoverFilters,
    priceBuckets: filterActiveSorted(discoverFilters?.priceBuckets),
    categoryFilters: discoverFilters?.categoryFilters,
    ratingThresholds: filterActiveSorted(discoverFilters?.ratingThresholds),
    sortOptions: filterActiveSorted(discoverFilters?.sortOptions),
    quickFilters: filterActiveSorted(discoverFilters?.quickFilters),
    radiusOptionsKm: discoverFilters?.radiusOptionsKm || [5, 15, 25, 50, 100],
    allOptionsById,
    resolveLabel,
    getOptionById,
    isLoading,
    isFetching,
    refetch,
  };
}

export function useMasterCategories() {
  const { bootstrap } = useMasterBootstrap();
  return useQuery({
    queryKey: queryKeys.local.masterCategories,
    queryFn: async () => {
      const res = await localMasterApi.getCategories();
      return res.data || bootstrap.categories || [];
    },
    placeholderData: bootstrap.categories,
    staleTime: MASTER_STALE_TIME_MS,
  });
}

export function useMasterAmenities(category?: string) {
  const { bootstrap } = useMasterBootstrap();
  return useQuery({
    queryKey: queryKeys.local.masterAmenities(category),
    queryFn: async () => {
      const res = await localMasterApi.getAmenities(category);
      return res.data || bootstrap.amenities || [];
    },
    placeholderData: bootstrap.amenities,
    staleTime: MASTER_STALE_TIME_MS,
  });
}

export function useMasterDestinations() {
  const { bootstrap } = useMasterBootstrap();
  return useQuery({
    queryKey: queryKeys.local.masterDestinations,
    queryFn: async () => {
      const res = await localMasterApi.getDestinations();
      return res.data || bootstrap.destinations || [];
    },
    placeholderData: bootstrap.destinations,
    staleTime: MASTER_STALE_TIME_MS,
  });
}

export function useMasterCountries(includeInactive = false) {
  const cacheKey = `${GEO_STORAGE_PREFIX}countries`;
  const placeholder = useMemo(
    () =>
      includeInactive
        ? undefined
        : readStorageJson<MasterCountry[]>(cacheKey) || getOfflineGeoCountries(),
    [cacheKey, includeInactive],
  );
  return useQuery<MasterCountry[]>({
    queryKey: [...queryKeys.local.geoCountries, includeInactive ? 'all' : 'active'],
    queryFn: async () => {
      if (includeInactive) {
        const res = await localMasterApi.getGeoCountries(true);
        if (!Array.isArray(res?.data)) {
          throw new Error('Unable to load countries from server.');
        }
        return res.data;
      }
      try {
        const res = await localMasterApi.getGeoCountries(false);
        if (Array.isArray(res?.data) && res.data.length > 0) {
          writeStorageJson(cacheKey, res.data);
          return res.data;
        }
      } catch {
        // Fallback below for non-admin traveler views
      }
      return placeholder || getOfflineGeoCountries();
    },
    placeholderData: placeholder,
    staleTime: includeInactive ? 10_000 : GEO_STALE_TIME_MS,
    ...(includeInactive ? { retry: false } : {}),
  });
}

export function useMasterStates(countryIso2?: string, includeInactive = false) {
  const iso2 = String(countryIso2 || '')
    .trim()
    .toUpperCase();
  const cacheKey = `${GEO_STORAGE_PREFIX}states:${iso2}`;
  const placeholder = useMemo(
    () =>
      includeInactive
        ? undefined
        : (iso2 && readStorageJson<MasterState[]>(cacheKey)) ||
          getOfflineGeoStates(iso2),
    [iso2, cacheKey, includeInactive],
  );
  return useQuery<MasterState[]>({
    queryKey: [
      ...queryKeys.local.geoStates(iso2 || 'IN'),
      includeInactive ? 'all' : 'active',
    ],
    queryFn: async () => {
      if (!iso2) return [];
      if (includeInactive) {
        const res = await localMasterApi.getGeoStates(iso2, true);
        if (!Array.isArray(res?.data)) {
          throw new Error('Unable to load states from server.');
        }
        return res.data;
      }
      try {
        const res = await localMasterApi.getGeoStates(iso2, false);
        if (Array.isArray(res?.data) && res.data.length > 0) {
          writeStorageJson(cacheKey, res.data);
          return res.data;
        }
      } catch {
        // Fallback below for non-admin traveler views
      }
      return placeholder || getOfflineGeoStates(iso2);
    },
    enabled: Boolean(iso2),
    placeholderData: placeholder,
    staleTime: includeInactive ? 10_000 : GEO_STALE_TIME_MS,
    ...(includeInactive ? { retry: false } : {}),
  });
}

export function useMasterCities(
  countryIso2?: string,
  stateCode?: string,
  includeInactive = false,
) {
  const iso2 = String(countryIso2 || '')
    .trim()
    .toUpperCase();
  const sCode = String(stateCode || '')
    .trim()
    .toUpperCase();
  const cacheKey = `${GEO_STORAGE_PREFIX}cities:${iso2}:${sCode}`;
  const placeholder = useMemo(
    () =>
      includeInactive
        ? undefined
        : (iso2 && sCode && readStorageJson<MasterCity[]>(cacheKey)) ||
          getOfflineGeoCities(iso2, sCode),
    [iso2, sCode, cacheKey, includeInactive],
  );

  return useQuery<MasterCity[]>({
    queryKey: [
      ...queryKeys.local.geoCities(iso2 || 'IN', sCode || 'GA'),
      includeInactive ? 'all' : 'active',
    ],
    queryFn: async () => {
      if (!iso2 || !sCode) return [];
      if (includeInactive) {
        const res = await localMasterApi.getGeoCities(iso2, sCode, true);
        if (!Array.isArray(res?.data)) {
          throw new Error('Unable to load cities from server.');
        }
        return res.data;
      }
      try {
        const res = await localMasterApi.getGeoCities(iso2, sCode, false);
        if (Array.isArray(res?.data) && res.data.length > 0) {
          writeStorageJson(cacheKey, res.data);
          return res.data;
        }
      } catch {
        // Fallback below for non-admin traveler views
      }
      return placeholder || getOfflineGeoCities(iso2, sCode);
    },
    enabled: Boolean(iso2 && sCode),
    placeholderData: placeholder,
    staleTime: includeInactive ? 10_000 : GEO_STALE_TIME_MS,
    ...(includeInactive ? { retry: false } : {}),
  });
}

export function useMasterFxRates(base = 'INR', symbols?: string[]) {
  const normBase = (base || 'INR').trim().toUpperCase();
  const cacheKey = `${FX_STORAGE_PREFIX}${normBase}`;
  const cached = useMemo(
    () => readStorageJson<MasterFxRates>(cacheKey) ?? null,
    [cacheKey],
  );

  return useQuery<MasterFxRates | null>({
    queryKey: queryKeys.local.fxRates(normBase),
    queryFn: async () => {
      try {
        const res = await localMasterApi.getFxRates(normBase, symbols);
        if (res?.data && res.data.rates) {
          writeStorageJson(cacheKey, res.data);
          return res.data;
        }
      } catch {
        // Fallback below
      }
      return cached;
    },
    placeholderData: cached,
    staleTime: FX_STALE_TIME_MS,
  });
}

export function useServiceTypes(category?: string, explicitRegion?: string) {
  const storeRegion = useRegionStore((s) => s.regionCode);
  const regionCode = (explicitRegion || storeRegion || 'IN').toUpperCase();
  return useQuery({
    queryKey: queryKeys.local.serviceTypes(category || 'all', regionCode),
    queryFn: async () => {
      const res = await localServicesApi.getServiceTypes(category, regionCode);
      return extractArray<string>(res?.data);
    },
    staleTime: 15_000,
    retry: false,
  });
}

/**
 * Loads the unified API-backed regional service catalog shared by Create and Edit Service.
 * Never substitutes hardcoded static options on failure so retry states stay honest.
 */
export function useServiceCatalog(params: {
  category?: string;
  serviceType?: string;
  regionCode?: string;
  enabled?: boolean;
}) {
  const storeRegion = useRegionStore((s) => s.regionCode);
  const regionCode = (params.regionCode || storeRegion || 'IN').toUpperCase();
  const category = params.category?.trim().toLowerCase() || '';
  const serviceType = params.serviceType?.trim().toLowerCase() || '';
  return useQuery<ResolvedServiceCatalog>({
    queryKey: queryKeys.local.serviceCatalog(category, serviceType, regionCode),
    queryFn: async () => {
      const res = await localServicesApi.getServiceCatalog({
        category: category || undefined,
        serviceType: serviceType || undefined,
        region: regionCode,
      });
      return res.data;
    },
    enabled: (params.enabled ?? true) && Boolean(category),
    staleTime: 15_000,
    retry: false,
    refetchOnWindowFocus: true,
  });
}

// ============================================================
// Vendor Portal Hooks
// ============================================================

export function useVendorSession() {
  const { vendor, hasVendorAccount, isAuthenticated } = useAuth();
  const seededVendor: VendorProfile | null =
    vendor && typeof vendor.id === 'string'
      ? {
          id: vendor.id,
          email: typeof vendor.email === 'string' ? vendor.email : '',
          name: typeof vendor.name === 'string' ? vendor.name : 'Partner',
          phone: typeof vendor.phone === 'string' ? vendor.phone : undefined,
          status:
            vendor.status === 'SUSPENDED' ||
            vendor.status === 'suspended' ||
            vendor.status === 'active'
              ? vendor.status
              : 'ACTIVE',
        }
      : null;

  return useQuery({
    queryKey: ['local', 'vendor', 'session'],
    enabled: isAuthenticated,
    staleTime: 60 * 1000,
    initialData:
      hasVendorAccount && seededVendor
        ? {
            hasVendorAccount: true,
            vendor: seededVendor,
          }
        : undefined,
    queryFn: async () => {
      const res = await localVendorApi.getSession();
      return res.data;
    },
  });
}

export function useVendorDashboard(enabled = true) {
  return useQuery({
    queryKey: ['local', 'vendor', 'dashboard'],
    queryFn: async () => {
      const res = await localVendorApi.getDashboard();
      return res.data;
    },
    enabled,
    staleTime: 20 * 1000,
  });
}

export function useVendorDashboardSummary(enabled = true) {
  return useVendorFinanceRead(queryKeys.local.vendorDashboardSummary,(scope,signal)=>
    localVendorApi.getDashboardSummary({signal,regionCode:scope.region}),enabled);
}

export function useActivateBusinessMode() {
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();
  return useMutation({
    mutationFn: async (phone?: string) => {
      const res = await localVendorApi.activateBusinessMode(phone);
      return res.data;
    },
    onSuccess: async () => {
      await refreshUser();
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorProfile,
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'session'],
      });
    },
  });
}

export function useVendorProfile(enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorProfile,
    queryFn: async () => {
      const res = await localVendorApi.getProfile();
      return res.data;
    },
    enabled,
    retry: 0,
  });
}

export function useVendorBusinesses(enabled = true) {
  const { user, isAuthenticated, vendor } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  const vendorId = typeof vendor?.id === 'string' ? vendor.id : undefined;
  const ready = enabled && isAuthenticated && user?._id === scope.userId && region === scope.region;
  const query = useQuery({
    queryKey: [...queryKeys.local.vendorBusinesses, scope, vendorId ?? ''],
    queryFn: async ({ signal }) => {
      if (!ready || !sameClaimScope(scope, getActiveQueryScope())) throw Error('Listing account unavailable');
      const res = await localVendorApi.getBusinesses({ signal, regionCode: region });
      if (!sameClaimScope(scope, getActiveQueryScope())) throw Error('Listing account changed');
      return verifiedListingChoices(res, region, vendorId);
    },
    enabled: ready,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  return { ...query, data: ready && query.isSuccess && !query.isFetching && !query.isPaused ? query.data : undefined,
    isLoading: enabled && (!ready || (!query.isPaused && (query.isPending || query.isFetching))) };
}

export function useVendorBusinessesSummary(
  params?: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    verified?: boolean;
    sort?: 'recent' | 'name' | 'location';
  },
  enabled = true,
) {
  const {user,isAuthenticated}=useAuth();
  const region=useRegionStore(state=>state.regionCode);
  const scope=getActiveQueryScope();
  const ready=enabled&&Boolean(isAuthenticated&&user?._id===scope.userId&&region===scope.region);
  const query=useQuery({
    queryKey:[...queryKeys.local.vendorBusinessesSummary(params),scope],
    queryFn: async ({signal})=>{
      if(!ready||!sameClaimScope(scope,getActiveQueryScope()))throw new APIError(0,'VENDOR_SCOPE_UNAVAILABLE','Listing account unavailable');
      const page=await localVendorApi.getBusinessesSummary({...params,regionCode:region,signal});
      if(!sameClaimScope(scope,getActiveQueryScope()))throw new APIError(0,'VENDOR_SCOPE_CHANGED','Listing account changed');
      return page;
    },
    enabled:ready,staleTime:15*1000,retry:false,
  });
  return {...query,data:ready&&!query.isError?query.data:undefined,
    isLoading:enabled&&(!ready||query.isLoading),
    error:query.error};
}

export function useVendorBusinessDetail(
  id?: string,
  enabled = true,
  view: 'summary' | 'full' = 'full',
) {
  const {user,isAuthenticated}=useAuth();
  const region=useRegionStore(state=>state.regionCode);
  const scope=getActiveQueryScope();
  const ready=Boolean(id)&&enabled&&Boolean(isAuthenticated&&user?._id===scope.userId&&region===scope.region);
  const query=useQuery({
    queryKey:[...queryKeys.local.vendorBusiness(id||''),view,scope],
    queryFn:async({signal})=>{
      if(!id||!ready||!sameClaimScope(scope,getActiveQueryScope()))throw new APIError(0,'VENDOR_SCOPE_UNAVAILABLE','Listing account unavailable');
      const res=await localVendorApi.getBusinessById(id,{view,signal,regionCode:region});
      if(!sameClaimScope(scope,getActiveQueryScope())||!verifiedListingDetail(res,id,region))
        throw new APIError(0,'VENDOR_LISTING_UNCONFIRMED','Listing identity could not be verified');
      return res.data;
    },enabled:ready,retry:false,staleTime:0,refetchOnMount:'always',
  });
  return {...query,data:ready&&!query.isError&&!query.isFetching?query.data:undefined,
    isLoading:Boolean(id)&&enabled&&(!ready||query.isLoading||query.isFetching)};
}


export function useVendorOverview(id?: string) {
  return useQuery({
    queryKey: queryKeys.local.vendorOverview(id || ''),
    queryFn: async () => {
      if (!id) return null;
      const res = await localVendorApi.getOverview(id);
      return res.data ?? null;
    },
    enabled: Boolean(id),
  });
}

export function useVendorCompleteness(id?: string) {
  return useQuery({
    queryKey: queryKeys.local.vendorCompleteness(id || ''),
    queryFn: async () => {
      if (!id) return null;
      const res = await localVendorApi.getCompleteness(id);
      return res.data ?? null;
    },
    enabled: Boolean(id),
  });
}

export function useVendorSetupChecklist(businessId?: string) {
  return useQuery({
    queryKey: queryKeys.local.vendorSetupChecklist(businessId || ''),
    queryFn: async () => {
      if (!businessId) return null;
      const res = await localVendorApi.getSetupChecklist(businessId);
      return res.data ?? null;
    },
    enabled: Boolean(businessId),
  });
}

export function useVendorMedia(businessId?: string) {
  return useQuery({
    queryKey: queryKeys.local.vendorMedia(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localVendorApi.getMedia(businessId);
      return extractArray<BusinessMedia>(res, ['media']);
    },
    enabled: Boolean(businessId),
  });
}

export function useVendorOffers(businessId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorOffers(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localVendorApi.getOffers(businessId);
      return extractArray<BusinessOffer>(res, ['offers']);
    },
    enabled: Boolean(businessId) && enabled,
  });
}

export function useVendorServices(businessId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorServices(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localVendorApi.getServices(businessId);
      return requireVendorServiceDirectory<BusinessService>(res);
    },
    enabled: Boolean(businessId) && enabled,
  });
}

export function useVendorLeads(businessId?: string, enabled = true) {
  const { user, isAuthenticated } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  const ready = enabled && Boolean(businessId) && isAuthenticated && user?._id === scope.userId && region === scope.region;
  const query = useQuery({
    queryKey: [...queryKeys.local.vendorLeads(businessId || ''), scope],
    queryFn: async ({ signal }) => {
      if (!businessId || !ready || !sameClaimScope(scope, getActiveQueryScope())) throw Error('Inquiry account unavailable');
      const result = await collectVerifiedLeads(async (page, limit) => {
        if (!sameClaimScope(scope, getActiveQueryScope())) throw Error('Inquiry account changed');
        const response = await localVendorApi.getLeads(businessId, { page, limit }, { signal, regionCode: region });
        if (!sameClaimScope(scope, getActiveQueryScope())) throw Error('Inquiry account changed');
        return response;
      });
      return result;
    },
    enabled: ready,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const verified = ready && query.isSuccess && !query.isFetching && !query.isPaused;
  return { ...query, data: verified ? query.data?.items : undefined,
    total: verified ? query.data?.total : undefined,
    isLoading: enabled && Boolean(businessId) && (!ready || (!query.isPaused && (query.isPending || query.isFetching))) };
}

/** Business overview needs only an authoritative count, not the full private CRM. */
export function useVendorLeadCount(businessId?: string, enabled = true) {
  const { user, isAuthenticated } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  const ready = enabled && Boolean(businessId) && isAuthenticated && user?._id === scope.userId && region === scope.region;
  const query = useQuery({
    queryKey: [...queryKeys.local.vendorLeads(businessId || ''), 'count', scope],
    queryFn: async ({ signal }) => {
      if (!businessId || !ready || !sameClaimScope(scope, getActiveQueryScope())) throw Error('Inquiry account unavailable');
      const result = await localVendorApi.getLeads(businessId, { page: 1, limit: 1 }, { signal, regionCode: region });
      if (!sameClaimScope(scope, getActiveQueryScope())) throw Error('Inquiry account changed');
      return result.pagination.total;
    },
    enabled: ready,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  return { ...query, data: ready && query.isSuccess && !query.isFetching && !query.isPaused ? query.data : undefined,
    isLoading: enabled && Boolean(businessId) && (!ready || (!query.isPaused && (query.isPending || query.isFetching))) };
}

export function useVendorBookingDetail(requestId?: string, enabled = true,scope?:VendorFinanceScope) {
  return useVendorFinanceRead(['local','vendor','bookingDetail',requestId||''],async(verified,signal)=>{
    if(!requestId)throw Error('Booking details unavailable');
    const res=await localVendorApi.getBookingRequestDetail(requestId,{signal,regionCode:verified.region});
    if(!currentVendorBookingDetail(res,verified,requestId))throw Error('Current booking ownership unavailable');
    return res.data;
  },Boolean(requestId)&&enabled,scope);
}

export function useVendorBookingRequests(businessId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorBookings(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localVendorApi.getBookingRequests(businessId);
      return extractArray<BookingRequest>(res, ['requests', 'bookings']);
    },
    enabled: Boolean(businessId) && enabled,
  });
}

export function useVendorReservations(businessId?: string) {
  return useQuery({
    queryKey: queryKeys.local.vendorReservations(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localVendorApi.getReservations(businessId);
      return extractArray<Reservation>(res, ['reservations']);
    },
    enabled: Boolean(businessId),
  });
}

export function useVendorReviews(businessId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorReviews(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      try {
        const res = await localVendorApi.getReviews(businessId);
        return extractArray<BusinessReview>(res, ['reviews']);
      } catch {
        return [];
      }
    },
    enabled: Boolean(businessId) && enabled,
  });
}

export function useVendorCampaigns(businessId?: string) {
  return useQuery({
    queryKey: queryKeys.local.vendorCampaigns(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      try {
        const res = await localVendorApi.getCampaigns(businessId);
        return extractArray<Campaign>(res, ['campaigns']);
      } catch {
        return [];
      }
    },
    enabled: Boolean(businessId),
  });
}

/** Legacy analytics has no authoritative period, completeness or denomination
 * contract. Require explicit scoped business metadata before even requesting it,
 * and never cache an unverified metrics payload. */
export function useVendorAnalytics(businessId:string,timeframe:'7d'|'30d'|'90d'|'1y',scope:VendorFinanceScope){
  return useVendorFinanceRead(['local','vendor','analytics',businessId,timeframe],async(verified,signal)=>{
    const business=await localVendorApi.getBusinessById(businessId,{view:'summary',signal,regionCode:verified.region});
    const data=business.data as unknown as Record<string,unknown>|null;
    if(business.success!==true||!data||data.id!==businessId||data.vendorId!==verified.vendorId||data.regionCode!==verified.region)
      return {availability:'scope_unverified' as const};
    if(signal.aborted||!sameClaimScope(verified,getActiveQueryScope()))throw Error('Analytics account changed');
    const res=await localVendorApi.getAnalytics(businessId,timeframe,{signal,regionCode:verified.region});
    if(res.success!==true)throw Error('Analytics report unavailable');
    if(signal.aborted||!sameClaimScope(verified,getActiveQueryScope()))throw Error('Analytics account changed');
    const report=verifiedVendorAnalytics(res.data,verified,businessId,timeframe);
    return report?{availability:'verified' as const,report}:{availability:'report_unverified' as const};
  },Boolean(businessId),scope);
}

// ============================================================
// Vendor Mutations
// ============================================================

export function useCreateVendorBusiness() {
  const queryClient = useQueryClient();
  const { vendor } = useAuth();
  const region = useRegionStore((state) => state.regionCode);
  return useMutation({
    retry: false,
    mutationFn: async (data: Partial<Business> & Record<string, unknown>) => {
      const active = getActiveQueryScope();
      if (active.region !== region || active.userId === 'anon') {
        throw new APIError(403, 'DRAFT_SCOPE_UNAVAILABLE', 'Verify the current partner account and region before creating a listing.');
      }
      const contextVendorId = typeof vendor?.id === 'string' ? vendor.id : null;
      const session = await localVendorApi.getSession({ regionCode: region });
      const scope = vendorFinanceScope(session.data, active.userId, active.region, contextVendorId);
      if (session.success !== true || !scope || !sameClaimScope(active, getActiveQueryScope())) {
        throw new APIError(403, 'DRAFT_SCOPE_UNAVAILABLE', 'Verify the current partner account and region before creating a listing.');
      }
      let context:Awaited<ReturnType<typeof draftReceiptContext>>;
      try {
        context=await draftReceiptContext({userId:active.userId,vendorId:scope.vendorId,region:scope.region},data);
        if(typeof navigator==='undefined'||!navigator.locks||typeof localStorage==='undefined')throw Error('Secure cross-tab draft recovery unavailable.');
      }catch(err){
        throw new APIError(0,'DRAFT_CREATE_UNCONFIRMED',err instanceof Error?err.message:'Secure draft receipt unavailable.');
      }
      return navigator.locks.request(context.slot,async()=>{
        if(!sameClaimScope(active,getActiveQueryScope()))throw new APIError(403,'DRAFT_SCOPE_UNAVAILABLE','Verify the current partner account and region before creating a listing.');
        const supported=session.data.draftReceiptsVersion===1;
        let attempt;
        try{attempt=beginDraftAttempt(context,supported,localStorage);}
        catch(err){throw new APIError(409,'DRAFT_CREATE_UNCONFIRMED',err instanceof Error?err.message:'Saved draft receipt unavailable.');}
        let res;
        try{
          res=await localVendorApi.createBusiness(data,{
            regionCode:scope.region,skipRetry:true,skipAuthRefresh:true,
            ...(supported?{idempotencyKey:attempt.key}:{}),
          });
        }catch(err){
          // Only first-attempt definitive validation rejection allows editing.
          // After uncertain or replayed requests retain the same key.
          try{releaseDefinitivelyRejectedDraft(attempt,err,localStorage);}
          catch{throw new APIError(0,'DRAFT_CREATE_UNCONFIRMED','Draft receipt could not be verified. Check your saved listings.');}
          throw err;
        }
        if (!sameClaimScope(active,getActiveQueryScope()) || !verifiedCreatedDraft(res,scope,data) ||
            (supported && res.draftRequestKey!==attempt.key)) {
          throw new APIError(0,'DRAFT_CREATE_UNCONFIRMED','The draft result could not be verified. Check your saved listings before creating another one.');
        }
        try{completeDraftAttempt(attempt,localStorage);}
        catch{throw new APIError(0,'DRAFT_CREATE_UNCONFIRMED','Draft receipt could not be saved. Check your saved listings.');}
        return res;
      });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.local.vendorBusinesses });
      void queryClient.invalidateQueries({ queryKey: queryKeys.local.vendorDashboardSummary });
    },
  });
}

export function useUpdateVendorBusiness() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      data,
      reviewScope,
    }: {
      id: string;
      data: Partial<Business> & Record<string, unknown>;
      reviewScope?: { scope: QueryScope; region: RegionCode };
    }) => {
      if (reviewScope && (!sameClaimScope(reviewScope.scope, getActiveQueryScope()) || reviewScope.scope.region !== reviewScope.region)) {
        throw Error('The listing account changed. Reopen verification.');
      }
      const response = await localVendorApi.updateBusiness(id, data, reviewScope ? {
        regionCode: reviewScope.region, skipRetry: true, skipAuthRefresh: true,
      } : undefined);
      if (reviewScope && (!sameClaimScope(reviewScope.scope, getActiveQueryScope()) || response.success !== true || response.data?.id !== id)) {
        throw Error('The current listing update could not be confirmed.');
      }
      return response;
    },
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorSetupChecklist(variables.id),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.id),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.business(variables.id),
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'dashboard'],
      });
    },
  });
}

export function useAllVendorBookingRequests(options?: {
  statusGroup?: 'new' | 'accepted' | 'upcoming' | 'past' | 'all';
  search?: string;
  page?: number;
  limit?: number;
  enabled?: boolean;
}) {
  const statusGroup = options?.statusGroup || 'all';
  const page = options?.page || 1;
  const limit = options?.limit || 30;
  const search = options?.search?.trim() || '';
  return useQuery({
    queryKey: [
      'vendor',
      'all-inbound-bookings',
      statusGroup,
      page,
      limit,
      search,
    ],
    queryFn: async () => {
      const res = await localVendorApi.getAllBookingRequests({
        statusGroup,
        page,
        limit,
        ...(search ? { search } : {}),
      });
      return extractArray<BookingRequest>(res, ['requests', 'bookings']);
    },
    enabled: options?.enabled !== false,
    staleTime: 15 * 1000,
  });
}

export function useVendorBookingRequestsPaged(options?: {
  statusGroup?: 'new' | 'accepted' | 'upcoming' | 'past' | 'all';
  search?: string;
  page?: number;
  limit?: number;
  enabled?: boolean;
  scope?:VendorFinanceScope;
}) {
  const statusGroup = options?.statusGroup || 'all';
  const page = options?.page || 1;
  const limit = options?.limit || 20;
  const search = options?.search?.trim() || '';
  return useVendorFinanceRead(['vendor','all-inbound-bookings','paged',statusGroup,page,limit,search],async(verified,signal)=>{
    const res=await localVendorApi.getAllBookingRequests({statusGroup,page,limit,...(search?{search}:{})},{signal,regionCode:verified.region});
    const items=Array.isArray(res.data)?res.data:Array.isArray(res.requests)?res.requests:null;
    const pagination=res.pagination;
    if(res.success!==true||!items||!items.every(item=>currentVendorBookingListRow(item,verified))||!pagination||
      pagination.page!==page||pagination.limit!==limit||!Number.isSafeInteger(pagination.total)||pagination.total<0||
      !Number.isSafeInteger(pagination.totalPages)||pagination.totalPages!==Math.max(1,Math.ceil(pagination.total/limit))||items.length>limit||items.length>pagination.total)
      throw Error('Current booking inbox scope or pagination unavailable');
    const counts=res.counts;
    return {items,pagination:{...pagination,totalPages:Math.max(1,pagination.totalPages)},
      counts:counts&&[counts.new,counts.upcoming,counts.past].every(value=>Number.isSafeInteger(value)&&value>=0)?counts:undefined};
  },options?.enabled!==false,options?.scope);
}

export function useUpdateBookingRequestStatus(scope?:VendorFinanceScope) {
  const queryClient = useQueryClient();
  const current=()=>!scope||sameClaimScope(scope,getActiveQueryScope());
  const currentReview=(reviewed?:VendorFinanceScope)=>!reviewed||Boolean(scope&&scope.userId===reviewed.userId&&scope.region===reviewed.region&&scope.vendorId===reviewed.vendorId&&sameClaimScope(reviewed,getActiveQueryScope()));
  const matchingScope=(query:{queryKey:readonly unknown[]})=>{
    if(!scope)return true;
    const tail=query.queryKey.at(-1) as Partial<VendorFinanceScope>|undefined;
    return Boolean(tail&&tail.userId===scope.userId&&tail.region===scope.region&&tail.vendorId===scope.vendorId);
  };
  const inboundFilter={queryKey:['vendor','all-inbound-bookings'],predicate:matchingScope};
  const vendorFilter={queryKey:['local','vendor'],predicate:(query:{queryKey:readonly unknown[]})=>query.queryKey[2]!=='finance-session'&&matchingScope(query)};
  return useMutation({
    mutationFn: ({
      requestId,
      status,
      rejectionReason,idempotencyKey,reviewedScope,expectedStatus,expectedVersion,
    }: {
      requestId: string;
      status: VendorStatusActionInput;
      rejectionReason?: string;
      idempotencyKey?: string;
      reviewedScope?:VendorFinanceScope;
      expectedStatus?:string;
      expectedVersion?:number;
    }) => {
      if(!current()||!currentReview(reviewedScope)||idempotencyKey&&!scope)throw Error('Current vendor booking account changed');
      return localVendorApi.updateBookingRequestStatus(requestId,status,rejectionReason,scope?{regionCode:scope.region,skipRetry:true,skipAuthRefresh:true,idempotencyKey}:undefined,{expectedStatus,expectedVersion});
    },
    onMutate: async ({ requestId, status, rejectionReason,reviewedScope,expectedStatus }) => {
      if(expectedStatus||status.toUpperCase()==='COMPLETED'||!current()||!currentReview(reviewedScope))return;
      await queryClient.cancelQueries(inboundFilter);
      await queryClient.cancelQueries(vendorFilter);
      if(!current()||!currentReview(reviewedScope))return;

      const previousAllInbound=queryClient.getQueriesData(inboundFilter);
      const previousVendor=queryClient.getQueriesData(vendorFilter);

      queryClient.setQueriesData(
        inboundFilter,
        (old) => {
          if (
            old &&
            typeof old === 'object' &&
            'items' in old &&
            Array.isArray((old as { items?: unknown }).items)
          ) {
            const paged = old as { items: BookingRequest[] };
            return {
              ...old,
              items: applyOptimisticBookingStatusUpdate(
                paged.items,
                requestId,
                status,
                rejectionReason,
              ),
            };
          }
          return applyOptimisticBookingStatusUpdate(
            old,
            requestId,
            status,
            rejectionReason,
          );
        },
      );
      queryClient.setQueriesData(vendorFilter, (old) => {
        if (!Array.isArray(old)) return old;
        return applyOptimisticBookingStatusUpdate(
          old,
          requestId,
          status,
          rejectionReason,
        );
      });

      return { previousAllInbound, previousVendor };
    },
    onError: (_err, _vars, context) => {
      if (context?.previousAllInbound) {
        context.previousAllInbound.forEach(([key, data]) => {
          queryClient.setQueryData(key, data);
        });
      }
      if (context?.previousVendor) {
        context.previousVendor.forEach(([key, data]) => {
          queryClient.setQueryData(key, data);
        });
      }
    },
    onSettled: (_data,_error,variables) => {
      if(!current()||!currentReview(variables.reviewedScope)||variables.status.toUpperCase()==='COMPLETED')return;
      void queryClient.invalidateQueries(vendorFilter);
      void queryClient.invalidateQueries(inboundFilter);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.travelerBookings,
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'traveler', 'booking'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'traveler', 'reservation'],
      });
    },
  });
}


export function useReplyToReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reviewId, reply }: { reviewId: string; reply: string }) =>
      localVendorApi.replyToReview(reviewId, reply),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['local', 'vendor'] });
    },
  });
}

export function useRequestBusinessVerification() {
  const queryClient = useQueryClient();
  const { user, isAuthenticated } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  return useMutation({
    gcTime: 0,
    mutationFn: async ({
      businessId,
      documents = [],
      enforceRequiredDocs = true,
    }: {
      businessId: string;
      documents?: Array<{
        documentType: string;
        documentUrl: string;
        issuedAt?: string;
        expiresAt?: string;
        metadataJson?: Record<string, unknown>;
      }>;
      enforceRequiredDocs?: boolean;
    }) => {
      if (!isAuthenticated || user?._id !== scope.userId || region !== scope.region ||
          !sameClaimScope(scope, getActiveQueryScope())) throw Error('Verification account unavailable');
      if (documents.some(doc => !validPrivateKycUpload({ success: true, data: {
        ...doc, uploadReceipt: doc.metadataJson?.uploadReceipt,
      } }, businessId, doc.documentType))) throw Error('Upload the document again using a verified private receipt.');
      const result = await localVendorApi.requestVerification(businessId, documents, enforceRequiredDocs, { regionCode: region });
      if (!sameClaimScope(scope, getActiveQueryScope()) || !exactKycSubmission(result, businessId)) {
        throw Error('The verification submission could not be confirmed. Refresh before retrying.');
      }
      return result;
    },
    onSuccess: (_res, variables) => {
      if (!sameClaimScope(scope, getActiveQueryScope())) return;
      void queryClient.invalidateQueries({ queryKey: ['local', 'vendor', 'verification', variables.businessId] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.local.vendorOverview(variables.businessId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.local.vendorBusiness(variables.businessId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.local.vendorBusinesses });
    },
  });
}

export function useUploadKycDocumentFile() {
  const { user, isAuthenticated } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  return useMutation({
    gcTime: 0,
    mutationFn: async ({
      businessId,
      file,
      documentType,
      issuedAt,
      expiresAt,
    }: {
      businessId: string;
      file: File;
      documentType: string;
      issuedAt?: string;
      expiresAt?: string;
    }) => {
      if (!isAuthenticated || user?._id !== scope.userId || region !== scope.region ||
          !sameClaimScope(scope, getActiveQueryScope())) throw Error('Verification account unavailable');
      const result = await localVendorApi.uploadKycDocumentFile(businessId, file, {
        documentType, issuedAt, expiresAt,
      }, { regionCode: region });
      if (!sameClaimScope(scope, getActiveQueryScope()) || !validPrivateKycUpload(result, businessId, documentType) ||
          result.data.metadataJson?.mimeType !== file.type || result.data.metadataJson?.fileSizeBytes !== file.size ||
          result.data.metadataJson?.originalName !== file.name ||
          (issuedAt ?? null) !== (result.data.issuedAt ?? null) || (expiresAt ?? null) !== (result.data.expiresAt ?? null)) {
        throw Error('The upload did not return a verified private receipt. It cannot be submitted.');
      }
      return result;
    },
  });
}

export function useUploadBusinessMediaFile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      file,
      mediaType,
      isCover,
      altText,
    }: {
      businessId: string;
      file: File;
      mediaType?: string;
      isCover?: boolean;
      altText?: string;
    }) =>
      localVendorApi.uploadMediaFile(businessId, file, {
        mediaType,
        isCover,
        altText,
      }),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
    },
  });
}

export function useCreateVendorService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      data,
    }: {
      businessId: string;
      data: Partial<BusinessService>;
    }) => localVendorApi.createService(businessId, data),
    onSuccess: async (result, variables) => {
      const key = queryKeys.local.vendorServices(variables.businessId);
      const created = result?.data;
      if (created?.id && queryClient.getQueryData<BusinessService[]>(key)) {
        await queryClient.cancelQueries({ queryKey: key, exact: true });
        queryClient.setQueryData<BusinessService[]>(key, previous =>
          [...(previous ?? []).filter(item => item.id !== created.id), created],
        );
      } else {
        void queryClient.invalidateQueries({ queryKey: key });
      }
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.services(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'services', 'manage', variables.businessId],
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorOverview(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'dashboard'],
      });
    },
  });
}

export function useUpdateVendorService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      serviceId,
      data,
    }: {
      businessId: string;
      serviceId: string;
      data: Partial<BusinessService>;
    }) => localVendorApi.updateService(serviceId, data),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorServices(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.services(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'services', 'manage', variables.businessId],
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
    },
  });
}

export function useDeleteVendorService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ serviceId }: { businessId: string; serviceId: string }) =>
      localVendorApi.deleteService(serviceId),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorServices(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.services(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'services', 'manage', variables.businessId],
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
    },
  });
}

export function useDuplicateVendorService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ serviceId }: { businessId: string; serviceId: string }) =>
      localVendorApi.duplicateService(serviceId),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorServices(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.services(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'services', 'manage', variables.businessId],
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorSetupChecklist(variables.businessId),
      });
    },
  });
}

export function useSubmitVendorService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ serviceId }: { businessId: string; serviceId: string }) =>
      localVendorApi.submitServiceForReview(serviceId),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorServices(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.services(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'services', 'manage', variables.businessId],
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorSetupChecklist(variables.businessId),
      });
    },
  });
}

export function useUploadVendorMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      data,
    }: {
      businessId: string;
      data: Partial<BusinessMedia>;
    }) => localVendorApi.uploadMedia(businessId, data),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorMedia(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.business(variables.businessId),
      });
    },
  });
}

export function useDeleteVendorMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ mediaId }: { businessId: string; mediaId: string }) =>
      localVendorApi.deleteMedia(mediaId),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorMedia(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
    },
  });
}

export function useSetCoverMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      mediaId,
    }: {
      businessId: string;
      mediaId: string;
    }) => localVendorApi.setCoverMedia(businessId, mediaId),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorMedia(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
    },
  });
}

export function useReorderVendorMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      updates,
    }: {
      businessId: string;
      updates: { id: string; sortOrder: number }[];
    }) => localVendorApi.reorderMedia(businessId, updates),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorMedia(variables.businessId),
      });
    },
  });
}

export function useCreateVendorOffer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      data,
    }: {
      businessId: string;
      data: Partial<BusinessOffer>;
    }) => localVendorApi.createOffer(businessId, data),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorOffers(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.offers(variables.businessId),
      });
    },
  });
}

export function useUpdateVendorOfferStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      offerId,
      status,
    }: {
      offerId: string;
      status: 'active' | 'inactive' | 'expired';
      businessId: string;
    }) => localVendorApi.updateOfferStatus(offerId, status),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorOffers(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.offers(variables.businessId),
      });
    },
  });
}

export function useDeleteVendorOffer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ offerId }: { offerId: string; businessId: string }) =>
      localVendorApi.deleteOffer(offerId),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorOffers(variables.businessId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.offers(variables.businessId),
      });
    },
  });
}

// ============================================================
// Admin Operations Hooks
// ============================================================

export function useAdminOverview(enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.adminOverview,
    queryFn: async ({ signal }) => localAdminApi.getOverview(signal),
    enabled,
    staleTime: 15 * 1000,
  });
}

export function useAdminBusinesses(page = 1, status?: string) {
  return useQuery({
    queryKey: queryKeys.local.adminBusinesses(page, { status: status || 'ALL' }),
    queryFn: async ({ signal }) => {
      const res = await localAdminApi.getBusinesses({ page, limit: 20, status, view: 'summary', signal });
      return res.data || [];
    },
    placeholderData: keepPreviousData,
  });
}

export function useAdminBusinessesPaged(params: {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  enabled?: boolean;
}) {
  const { enabled = true, ...filters } = params;
  const { user, isAuthenticated } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  const ready = enabled && isAuthenticated && isAdminUser(user) && user?._id === scope.userId && region === scope.region;
  const page = filters.page ?? 1;
  const limit = filters.limit ?? 20;
  const query = useQuery({
    queryKey: [...queryKeys.local.adminBusinesses(page, filters), scope],
    queryFn: async ({ signal }) => {
      if (!ready || !sameClaimScope(scope, getActiveQueryScope())) throw Error('Administrator account unavailable');
      const result = await localAdminApi.getBusinesses({ ...filters, view: 'summary', signal, regionCode: region });
      const meta = result.pagination;
      if (!sameClaimScope(scope, getActiveQueryScope()) || result.success !== true || !Array.isArray(result.data) || !meta ||
          meta.page !== page || meta.limit !== limit || !Number.isSafeInteger(meta.total) || meta.total < 0 ||
          ![Math.ceil(meta.total/limit),Math.max(1,Math.ceil(meta.total/limit))].includes(meta.totalPages) ||
          result.data.length !== Math.min(limit,Math.max(0,meta.total-(page-1)*limit)) ||
          new Set(result.data.map(b=>b.id)).size !== result.data.length ||
          !result.data.every(b=>typeof b.id==='string' && b.id && typeof b.businessName==='string' && b.businessName)) {
        throw Error('Current listing review queue could not be verified.');
      }
      return result;
    },
    enabled: ready,
    staleTime: 0,
    retry: false,
    refetchOnMount: 'always',
  });
  return {...query,data:ready&&query.isSuccess&&!query.isFetching&&!query.isPaused?query.data:undefined,
    isLoading:enabled&&(!ready||(!query.isPaused&&(query.isPending||query.isFetching)))};
}

export function useAdminBusinessDetail(id?: string, view: 'summary' | 'full' = 'summary') {
  const { user, isAuthenticated } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  const ready = Boolean(id) && isAuthenticated && isAdminUser(user) && user?._id === scope.userId && region === scope.region;
  const query = useQuery({
    queryKey: [...queryKeys.local.adminBusiness(id || ''), view, scope] as const,
    queryFn: async ({ signal }) => {
      if (!id || !ready || !sameClaimScope(scope, getActiveQueryScope())) throw Error('Inspector account unavailable');
      const response = await localAdminApi.getBusinessById(id, { view, signal, regionCode: region });
      if (!sameClaimScope(scope, getActiveQueryScope()) || response.success !== true || response.data?.id !== id) {
        throw Error('The inspected listing could not be verified.');
      }
      return response.data;
    },
    enabled: ready,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  return { ...query, data: ready && query.isSuccess && !query.isFetching && !query.isPaused ? query.data : undefined,
    isLoading: Boolean(id) && (!ready || (!query.isPaused && (query.isPending || query.isFetching))) };
}

export function useAdminBusinessSection<T = Record<string, unknown>>(
  id?: string,
  section?: 'media' | 'services' | 'offers' | 'verifications' | 'campaigns',
  page = 1,
  enabled = true,
) {
  const { user, isAuthenticated } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  const ready = Boolean(id && section && enabled) && isAuthenticated && isAdminUser(user) && user?._id === scope.userId && region === scope.region;
  const query = useQuery({
    queryKey: [...queryKeys.local.adminBusinessSection(id || '', section || 'media', page), scope],
    queryFn: async ({ signal }) => {
      if (!id || !section || !ready || !sameClaimScope(scope, getActiveQueryScope())) throw Error('Inspector account unavailable');
      const result = await localAdminApi.getBusinessSection<T>(id, section, { page, limit: 20, signal, regionCode: region });
      if (!sameClaimScope(scope, getActiveQueryScope()) || result.success !== true || !Array.isArray(result.data) ||
          (section === 'verifications' && !verifiedAdminKycRows(result, id, page, 20))) {
        throw Error('The inspected listing section could not be verified.');
      }
      return result;
    },
    enabled: ready,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
  });
  return { ...query, data: ready && query.isSuccess && !query.isFetching && !query.isPaused ? query.data : undefined,
    isLoading: Boolean(id && section && enabled) && (!ready || (!query.isPaused && (query.isPending || query.isFetching))) };
}

export function useAdminMediaQueue(filters?: { page?: number; limit?: number; status?: string }, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.adminMediaQueue(filters),
    queryFn: async ({ signal }) => {
      const res = await localAdminApi.getMediaQueue({ ...filters, view: 'summary', signal });
      return res.data || [];
    },
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useAdminServices(
  filters?: { page?: number; limit?: number; status?: string; businessId?: string; search?: string },
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.local.adminServicesQueue(filters),
    queryFn: async ({ signal }) => {
      const res = await localAdminApi.getServicesQueue({ ...filters, signal });
      return res.data || [];
    },
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useReviewAdminService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      serviceId,
      action,
      reason,
    }: {
      serviceId: string;
      action: 'approve' | 'reject';
      reason?: string;
    }) => localAdminApi.reviewService(serviceId, action, reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['local', 'admin', 'services'] });
      void queryClient.invalidateQueries({ queryKey: ['local', 'admin', 'business'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.local.adminOverview });
    },
  });
}

export function useAdminVendors(page = 1, filters?: { limit?: number; search?: string; status?: string }, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.adminVendors(page, filters),
    queryFn: async ({ signal }) => {
      const res = await localAdminApi.getVendors({ page, limit: 20, ...filters, signal });
      return res.data || [];
    },
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useAdminReviewReports(status = 'pending', enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.adminReviewReports({ status }),
    queryFn: async ({ signal }) => {
      const res = await localAdminApi.getReviewReports({ status, page: 1, limit: 20, signal });
      return res.data || [];
    },
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useAdminCampaigns(filters?: { page?: number; limit?: number; status?: string; search?: string }, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.adminCampaigns(filters),
    queryFn: async ({ signal }) => {
      const res = await localAdminApi.getCampaigns({ page: 1, limit: 20, view: 'summary', ...filters, signal });
      return res.data || [];
    },
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useAdminDemandInsights(city?: string) {
  return useQuery({
    queryKey: queryKeys.local.adminDemandInsights(city),
    queryFn: async () => {
      const res = await localAdminApi.getDemandInsights(city);
      return res.data || [];
    },
  });
}

export function useVerifyBusiness() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      status,
      rejectionReason,
    }: {
      id: string;
      status: 'VERIFIED' | 'REJECTED' | 'REVOKED';
      rejectionReason?: string;
    }) => localAdminApi.verifyBusiness(id, status, rejectionReason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['local', 'admin'] });
    },
  });
}

export function useReviewMedia() {
  const queryClient=useQueryClient();
  return useMutation({
    retry:false,
    mutationFn:({id,status,expectedStatus}:{id:string;status:'APPROVED'|'REJECTED'|'HIDDEN';expectedStatus?:'PENDING'|'APPROVED'|'REJECTED'|'HIDDEN'})=>
      localAdminApi.reviewMedia(id,status,undefined,expectedStatus),
    onSettled:()=>{void queryClient.invalidateQueries({queryKey:['local','admin']});},
  });
}

export function useSuspendVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: string | { id: string; reason?: string }) =>
      typeof input === 'string'
        ? localAdminApi.suspendVendor(input)
        : localAdminApi.suspendVendor(input.id, input.reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['local', 'admin'] });
      void queryClient.invalidateQueries({ queryKey: ['local', 'discover'] });
    },
  });
}

export function useReinstateVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: string | { id: string; reason?: string }) =>
      typeof input === 'string'
        ? localAdminApi.reinstateVendor(input)
        : localAdminApi.reinstateVendor(input.id, input.reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['local', 'admin'] });
      void queryClient.invalidateQueries({ queryKey: ['local', 'discover'] });
    },
  });
}

// ============================================================
// Inbox Chat, Payouts, Holds, Checkout, Organization & Wallet Hooks
// ============================================================

export function useVendorInboxConversations(
  businessId?: string,
  enabled = true,
  allowedBusinessIds?: readonly string[],
) {
  const { user, isAuthenticated } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  const allowed = allowedBusinessIds ? [...new Set(allowedBusinessIds)].sort() : undefined;
  const ready = enabled && allowed !== undefined && isAuthenticated && user?._id === scope.userId && region === scope.region;
  const query = useQuery({
    queryKey: ['local', 'vendor', 'inbox', businessId || 'all', scope, allowed],
    queryFn: async ({ signal }) => {
      if (!ready || !sameClaimScope(scope, getActiveQueryScope())) throw Error('Inbox account unavailable');
      const result = await localVendorApi.getInboxConversations(businessId, { signal, regionCode: region });
      if (!sameClaimScope(scope, getActiveQueryScope())) throw Error('Inbox account changed');
      return verifiedInboxConversations(result, businessId, region, allowed);
    },
    enabled: ready,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  return { ...query, data: ready && query.isSuccess && !query.isFetching && !query.isPaused ? query.data : undefined,
    isLoading: enabled && (!ready || (!query.isPaused && (query.isPending || query.isFetching))) };
}

export function useTravelerConversations(enabled = true) {
  return useQuery({
    queryKey: ['local', 'traveler', 'inbox'],
    queryFn: async () => {
      const res = await localDiscoverApi.getConversations();
      return Array.isArray(res?.data) ? res.data : [];
    },
    enabled,
    staleTime: 10 * 1000,
  });
}

interface ConversationMessagesState {
  conversation: BusinessConversation | null;
  messages: BusinessMessage[];
}

export function useConversationMessages(
  conversationId?: string,
  asTraveler = false,
) {
  return useQuery<ConversationMessagesState>({
    queryKey: [
      'local',
      'inbox',
      'messages',
      conversationId || '',
      asTraveler ? 'traveler' : 'vendor',
    ],
    queryFn: async () => {
      if (!conversationId) return { conversation: null, messages: [] };
      const res = asTraveler
        ? await localDiscoverApi.getConversationMessages(conversationId)
        : await localVendorApi.getConversationMessages(conversationId);
      return res?.data || { conversation: null, messages: [] };
    },
    enabled: Boolean(conversationId),
    staleTime: 5 * 1000,
    refetchInterval: 20 * 1000,
  });
}

export function useSendConversationMessage(asTraveler = false) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      conversationId,
      body,
      bookingRequestId,
    }: {
      conversationId: string;
      body: string;
      bookingRequestId?: string;
    }) =>
      asTraveler
        ? localDiscoverApi.sendConversationMessage(
            conversationId,
            body,
            bookingRequestId,
          )
        : localVendorApi.sendConversationMessage(
            conversationId,
            body,
            bookingRequestId,
          ),
    onSuccess: (res, variables) => {
      queryClient.setQueryData<ConversationMessagesState | undefined>(
        [
          'local',
          'inbox',
          'messages',
          variables.conversationId,
          asTraveler ? 'traveler' : 'vendor',
        ],
        (prev) => {
          const newMsg = res?.data?.message;
          const updatedConv = res?.data?.conversation;
          if (!newMsg) return prev;
          const existingMsgs = Array.isArray(prev?.messages)
            ? prev.messages
            : [];
          if (existingMsgs.some((m) => m?.id === newMsg.id)) {
            return {
              conversation: updatedConv || prev?.conversation || null,
              messages: existingMsgs,
            };
          }
          return {
            conversation: updatedConv || prev?.conversation || null,
            messages: [...existingMsgs, newMsg],
          };
        },
      );
      void queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'inbox'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'traveler', 'inbox'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'dashboard'],
      });
    },
  });
}

export function useStartTravelerConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      message,
      bookingRequestId,
    }: {
      businessId: string;
      message?: string;
      bookingRequestId?: string;
    }) =>
      localDiscoverApi.startConversation(businessId, {
        message,
        bookingRequestId,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['local', 'traveler', 'inbox'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'inbox'],
      });
    },
  });
}

/** Only a fresh session for the currently active actor and region can authorize finance reads. */
export function useVendorFinanceSession(enabled=true){
  const {user,vendor,isAuthenticated}=useAuth();
  const region=useRegionStore(state=>state.regionCode);
  const active=getActiveQueryScope();
  const contextVendorId=typeof vendor?.id==='string'?vendor.id:null;
  const activeActor=Boolean(isAuthenticated&&user?._id&&user._id===active.userId&&region===active.region);
  const query=useQuery({
    queryKey:['local','vendor','finance-session',active,contextVendorId],
    enabled:enabled&&activeActor,
    queryFn:async({signal})=>{
      if(!activeActor||!sameClaimScope(active,getActiveQueryScope()))throw Error('Vendor finance session unavailable');
      const res=await localVendorApi.getSession({signal,regionCode:region});
      if(!sameClaimScope(active,getActiveQueryScope())||res.success!==true)
        throw Error('Vendor finance session unavailable');
      const scope=vendorFinanceScope(res.data,active.userId,active.region,contextVendorId);
      if(!scope||!res.data.vendor)throw Error('Vendor finance ownership or region unavailable');
      // Store only the verified identifying metadata, never the returned auth token.
      return {scope,vendor:{id:scope.vendorId,email:res.data.vendor.email,mongoUserId:res.data.vendor.mongoUserId}};
    },staleTime:0,retry:false,refetchOnMount:'always',
  });
  const data=enabled&&activeActor&&!query.isError&&!query.isFetching?query.data:undefined;
  return {...query,data,scope:data?.scope??null,isLoading:enabled&&activeActor&&(query.isLoading||query.isFetching),isError:enabled&&(!activeActor||query.isError)};
}

function useVendorFinanceRead<T>(key:readonly unknown[],load:(scope:VendorFinanceScope,signal:AbortSignal)=>Promise<T>,enabled=true,suppliedScope?:VendorFinanceScope){
  const session=useVendorFinanceSession(enabled&&!suppliedScope);
  const active=getActiveQueryScope();
  const scope=suppliedScope??session.scope;
  const ready=enabled&&scope!==null&&sameClaimScope(scope,active);
  const query=useQuery({
    queryKey:[...key,scope??{...active,vendorId:'unverified'}],
    enabled:ready,staleTime:0,retry:false,refetchOnMount:'always',
    queryFn:async({signal})=>{
      if(!scope||!sameClaimScope(scope,getActiveQueryScope()))throw Error('Vendor finance ownership unavailable');
      const data=await load(scope,signal);
      if(!sameClaimScope(scope,getActiveQueryScope()))throw Error('Vendor finance account changed');
      return data;
    },
  });
  // React Query may retain a former successful value after a denied refresh.
  return {...query,financeScope:ready?scope:null,data:ready&&!query.isError&&!query.isFetching?query.data:undefined,
    isLoading:enabled&&(session.isLoading||query.isLoading||query.isFetching),
    isError:enabled&&(session.isError||query.isError||(!scope&&!session.isLoading))};
}

export function useVendorPayouts(enabled = true,scope?:VendorFinanceScope) {
  return useVendorFinanceRead(['local','vendor','payouts'],async (verified,signal)=>{
    const res=await localVendorApi.getPayoutSettings({signal,regionCode:verified.region});
    if(res.success!==true||!ownedVendorPayoutSettings(res.data,verified))throw Error('Vendor payout settings ownership unavailable');
    return res.data;
  },enabled,scope);
}

export function useUpdateVendorPayouts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      payload: Parameters<typeof localVendorApi.updatePayoutSettings>[0],
    ) => localVendorApi.updatePayoutSettings(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'payouts'],
      });
    },
  });
}

export function useVendorAvailabilityOverrides(
  businessId?: string,
  serviceId?: string,
) {
  return useQuery({
    queryKey: [
      'local',
      'vendor',
      'availability',
      businessId || '',
      serviceId || 'all',
    ],
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localVendorApi.getAvailabilityOverrides(
        businessId,
        serviceId ? { serviceId } : undefined,
      );
      return Array.isArray(res?.data) ? res.data : [];
    },
    enabled: Boolean(businessId),
    staleTime: 20 * 1000,
  });
}

export function useUpsertAvailabilityOverride() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      data,
    }: {
      businessId: string;
      data: Parameters<typeof localVendorApi.upsertAvailabilityOverride>[1];
    }) => localVendorApi.upsertAvailabilityOverride(businessId, data),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'availability', variables.businessId],
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
    },
  });
}

export function useDeleteAvailabilityOverride() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ overrideId }: { overrideId: string; businessId: string }) =>
      localVendorApi.deleteAvailabilityOverride(overrideId),
    onSuccess: (_res, variables) => {
      void queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'availability', variables.businessId],
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
    },
  });
}

export function useServiceBlueprints() {
  const { bootstrap } = useMasterBootstrap();
  return useQuery({
    queryKey: queryKeys.local.blueprints,
    queryFn: async () => {
      const res = await localMasterApi.getBlueprints();
      return res?.data || bootstrap.blueprints || [];
    },
    placeholderData: bootstrap.blueprints,
    staleTime: MASTER_STALE_TIME_MS,
  });
}

export function useServiceBlueprint(slug?: string) {
  const { blueprintsBySlug } = useMasterBootstrap();
  const cachedBp = slug ? blueprintsBySlug[slug.toLowerCase()] : undefined;
  return useQuery({
    queryKey: queryKeys.local.blueprint(slug || 'hotel'),
    queryFn: async () => {
      if (!slug) return null;
      const res = await localMasterApi.getBlueprintBySlug(slug);
      return res?.data || cachedBp || null;
    },
    placeholderData: cachedBp,
    enabled: Boolean(slug),
    staleTime: MASTER_STALE_TIME_MS,
  });
}

export function useOrganizationPortfolio(slug?: string) {
  return useQuery({
    queryKey: queryKeys.local.organization(slug || ''),
    queryFn: async () => {
      if (!slug) return null;
      const res = await localDiscoverApi.getOrganizationPortfolio(slug);
      return res?.data || null;
    },
    enabled: Boolean(slug),
    staleTime: 2 * 60 * 1000,
  });
}

export function useServiceTimeSlots(
  serviceId?: string,
  params?: { from?: string; to?: string },
) {
  return useQuery({
    queryKey: [
      ...queryKeys.local.serviceTimeSlots(serviceId || ''),
      params?.from || '',
      params?.to || '',
    ],
    queryFn: async () => {
      if (!serviceId) return [];
      const res = await localDiscoverApi.getServiceTimeSlots(serviceId, params);
      return res?.data || [];
    },
    enabled: Boolean(serviceId),
    staleTime: 30 * 1000,
  });
}

export function useCreateServiceHold() {
  return useMutation({
    mutationFn: ({
      serviceId,
      payload,regionCode,
    }: {
      serviceId: string;
      payload: Parameters<typeof localDiscoverApi.createServiceHold>[1];regionCode?:RegionCode;
    }) => localDiscoverApi.createServiceHold(serviceId, payload,regionCode),
  });
}

export function useReleaseServiceHold() {
  return useMutation({
    mutationFn: (holdId: string) => localDiscoverApi.releaseServiceHold(holdId),
  });
}

export function useCheckoutBooking() {
  const queryClient=useQueryClient();
  return useMutation({
    mutationFn:({bookingRequestId,paymentMode,idempotencyKey,scope}:{
      bookingRequestId:string;paymentMode:'PAY_AT_HOST';idempotencyKey:string;scope:QueryScope;
    })=>{
      if(paymentMode!=='PAY_AT_HOST'||!sameClaimScope(scope,getActiveQueryScope()))throw Error('Checkout is unavailable for this account or payment mode.');
      return localDiscoverApi.checkoutBooking(bookingRequestId,{paymentMode,idempotencyKey});
    },
    onSettled:(_res,_error,vars)=>{
      if(!sameClaimScope(vars.scope,getActiveQueryScope()))return;
      // Never write an unverified checkout response into the offline voucher cache.
      void queryClient.invalidateQueries({queryKey:queryKeys.local.travelerBookings});
      void queryClient.invalidateQueries({queryKey:queryKeys.local.travelerBookingDetail(vars.bookingRequestId)});
    },
  });
}

export function useVendorOrganization(enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorOrganization,
    queryFn: async () => {
      const res = await localVendorApi.getOrganization();
      return res?.data || null;
    },
    enabled,
    staleTime: 60 * 1000,
  });
}

export function useUpdateVendorOrganization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      legalName?: string;
      displayName?: string;
      logoUrl?: string | null;
      bio?: string | null;
      yearsActive?: number;
    }) => localVendorApi.updateOrganization(data),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorOrganization,
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
      if (res?.data?.slug) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.local.organization(res.data.slug),
        });
      }
    },
  });
}

export function useVendorServiceTimeSlots(
  serviceId?: string,
  params?: { from?: string; to?: string },
) {
  return useQuery({
    queryKey: [
      'local',
      'vendor',
      'services',
      serviceId || '',
      'time-slots',
      params?.from || '',
      params?.to || '',
    ],
    queryFn: async () => {
      if (!serviceId) return [];
      const res = await localVendorApi.getTimeSlots(serviceId, params);
      return res?.data || [];
    },
    enabled: Boolean(serviceId),
    staleTime: 20 * 1000,
  });
}

export function useVendorWallet(scope?:VendorFinanceScope) {
  return useVendorFinanceRead(queryKeys.local.vendorWallet,async (verified,signal)=>{
    const res=await localVendorApi.getWallet({signal,regionCode:verified.region});
    if(res.success!==true||!ownedVendorRow(res.data,verified,false)||(res.data.regionCode!==undefined&&!ownedVendorRow(res.data,verified,true)))throw Error('Wallet ownership unavailable');
    return res.data;
  },true,scope);
}

export function useVendorLedger(page = 1, limit = 25,scope?:VendorFinanceScope) {
  return useVendorFinanceRead([...queryKeys.local.vendorLedger(page),limit],async (verified,signal)=>{
    const res=await localVendorApi.getLedger(page,limit,{signal,regionCode:verified.region});
    if(res.success!==true||!ownedVendorRows(res.data?.items,verified))throw Error('Ledger ownership unavailable');
    return res.data;
  },true,scope);
}

export function useCreateVendorPayoutBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (amountMinor?: string | number) =>
      localVendorApi.createPayoutBatch(amountMinor),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorWallet,
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'ledger'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'payouts'],
      });
    },
  });
}

export function useVendorGstStatements(params?:{from?:string;to?:string},scope?:VendorFinanceScope) {
  return useVendorFinanceRead([...queryKeys.local.vendorGstStatements,params?.from||'',params?.to||''],async (verified,signal)=>{
    const res=await localVendorApi.getGstStatements(params,{signal,regionCode:verified.region});
    if(res.success!==true||!ownedVendorRow(res.data,verified,false))throw Error('Tax statement ownership unavailable');
    return res.data;
  },true,scope);
}

export function useUpsertVendorTimeSlots() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      serviceId,
      slots,
    }: {
      serviceId: string;
      slots: Parameters<typeof localVendorApi.upsertTimeSlots>[1];
    }) => localVendorApi.upsertTimeSlots(serviceId, slots),
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.serviceTimeSlots(vars.serviceId),
      });
    },
  });
}

export function useEligibleCampaigns(
  category?: string,
  city?: string,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.local.eligibleCampaigns({ category, city }),
    queryFn: async () => {
      const res = await localDiscoverApi.getEligibleCampaigns(category, city);
      return extractArray<Record<string, unknown>>(res?.data);
    },
    enabled,
    staleTime: 60 * 1000,
    retry: 1,
  });
}

export function useRecordAdEvent() {
  return useMutation({
    mutationFn: ({
      campaignId,
      type,
      meta,
    }: {
      campaignId: string;
      type: 'impression' | 'click' | 'view' | 'business_view';
      meta?: Parameters<typeof localDiscoverApi.recordAdEvent>[2];
    }) => localDiscoverApi.recordAdEvent(campaignId, type, meta),
  });
}

export function useReportReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reviewId, reason }: { reviewId: string; reason: string }) =>
      localDiscoverApi.reportReview(reviewId, reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['local', 'reviews'] });
    },
  });
}

export function useRegisterVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { email: string; password: string; phone?: string }) =>
      localVendorApi.register(data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['local', 'vendor'] });
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    },
  });
}

export function useUpdateVendorProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<VendorProfile>) =>
      localVendorApi.updateProfile(data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['local', 'vendor'] });
    },
  });
}

export function useSendVendorPhoneOtp() {
  return useMutation({
    mutationFn: (phone: string) => localVendorApi.sendPhoneOtp(phone),
  });
}

export function useVerifyVendorPhoneOtp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ code, phone }: { code: string; phone?: string }) =>
      localVendorApi.verifyPhoneOtp(code, phone),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['local', 'vendor'] });
    },
  });
}

export function useBusinessVerification(businessId?: string) {
  const { user, isAuthenticated } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  const ready = Boolean(businessId) && isAuthenticated && user?._id === scope.userId && region === scope.region;
  const query = useQuery({
    queryKey: ['local', 'vendor', 'verification', businessId, scope],
    queryFn: async ({ signal }) => {
      if (!businessId || !ready || !sameClaimScope(scope, getActiveQueryScope())) throw Error('Verification account unavailable');
      const result = await localVendorApi.getVerification(businessId, { signal, regionCode: region });
      if (!sameClaimScope(scope, getActiveQueryScope()) || !verifiedVendorKycRead(result, businessId, region)) {
        throw Error('The current listing verification information could not be verified.');
      }
      return result.data;
    },
    enabled: ready,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
  });
  return { ...query, data: ready && query.isSuccess && !query.isFetching && !query.isPaused ? query.data : undefined,
    isLoading: Boolean(businessId) && (!ready || (!query.isPaused && (query.isPending || query.isFetching))) };
}

export function useBusinessFreshness(businessId?: string) {
  return useQuery({
    queryKey: ['local', 'vendor', 'freshness', businessId],
    queryFn: async () => {
      if (!businessId) return null;
      const res = await localVendorApi.getFreshness(businessId);
      return res?.data ?? null;
    },
    enabled: Boolean(businessId),
    staleTime: 60 * 1000,
  });
}

export function useUpdateMediaOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      mediaId,
      order,
    }: {
      mediaId: string;
      order: number;
      businessId?: string;
    }) => localVendorApi.updateMediaOrder(mediaId, order),
    onSuccess: (_res, vars) => {
      if (vars.businessId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.local.vendorMedia(vars.businessId),
        });
      }
      void queryClient.invalidateQueries({ queryKey: ['local', 'vendor'] });
    },
  });
}

export function useSetMediaCover() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ mediaId }: { mediaId: string; businessId?: string }) =>
      localVendorApi.setMediaCover(mediaId),
    onSuccess: (_res, vars) => {
      if (vars.businessId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.local.vendorMedia(vars.businessId),
        });
      }
      void queryClient.invalidateQueries({ queryKey: ['local', 'vendor'] });
    },
  });
}

export function useVendorOfferDetail(offerId?: string | null) {
  return useQuery({
    queryKey: ['local', 'vendor', 'offer', offerId],
    queryFn: async () => {
      if (!offerId) return null;
      const res = await localVendorApi.getOfferDetail(offerId);
      return res?.data ?? null;
    },
    enabled: Boolean(offerId),
    staleTime: 30 * 1000,
  });
}

export function useUpdateVendorOffer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      offerId,
      data,
    }: {
      offerId: string;
      businessId?: string;
      data: Partial<BusinessOffer> & {expectedListingTimeZone?:string};
    }) => localVendorApi.updateOffer(offerId, data),
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'offer', vars.offerId],
      });
      if (vars.businessId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.local.vendorOffers(vars.businessId),
        });
      }
      void queryClient.invalidateQueries({ queryKey: ['local', 'vendor'] });
    },
  });
}

export function useVendorReservationPage(businessId:string,page:number,limit:number,scope:VendorFinanceScope,filter:VendorReservationFilter={}){
  return useVendorFinanceRead(['local','vendor','reservations',businessId,page,limit,filter.status??null,filter.arrivalFromUtc??null,filter.arrivalThroughUtc??null,filter.arrivalFromLocal??null,filter.arrivalThroughLocal??null,filter.arrivalTimeZone??null],async(verified,signal)=>{
    const res=await localVendorApi.getReservations(businessId,{page,limit,...filter},{signal,regionCode:verified.region});
    if(res.success!==true||!Array.isArray(res.data))throw Error('Current reservations unavailable');
    const items=res.data.map(value=>safeVendorReservation(value,businessId,verified.region));
    if(items.some(value=>value===null)||new Set(items.map(value=>value?.id)).size!==items.length||items.some(value=>value&&!reservationMatchesFilter(value,filter)))throw Error('Reservation page scope or filter proof unavailable');
    return {items:items as SafeVendorReservation[],pagination:res.pagination};
  },true,scope);
}
export function useVendorReservationDetail(businessId:string,reservationId:string|null,scope:VendorFinanceScope) {
  return useVendorFinanceRead(['local','vendor','reservation',businessId,reservationId],async(verified,signal)=>{
    if(!reservationId)throw Error('Reservation identity unavailable');
    const res=await localVendorApi.getReservationDetail(reservationId,{signal,regionCode:verified.region});
    const detail=res.success===true?safeVendorReservation(res.data,businessId,verified.region,reservationId):null;
    if(!detail)throw Error('Current owned reservation unavailable');
    return detail;
  },Boolean(reservationId),scope);
}

export function usePublicBusinessServices(businessId?: string) {
  return useQuery({
    queryKey: ['local', 'services', 'public', businessId],
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localServicesApi.getPublicBusinessServices(businessId);
      return extractArray<BusinessService>(res?.data);
    },
    enabled: Boolean(businessId),
    staleTime: 60 * 1000,
  });
}

export function usePublicBusinessServicesByType(
  businessId?: string,
  type?: string,
) {
  return useQuery({
    queryKey: ['local', 'services', 'public', businessId, 'type', type],
    queryFn: async () => {
      if (!businessId || !type) return [];
      const res = await localServicesApi.getBusinessServicesByType(
        businessId,
        type,
      );
      return extractArray<BusinessService>(res?.data);
    },
    enabled: Boolean(businessId && type),
    staleTime: 60 * 1000,
  });
}

export function useVendorManageServices(businessId?: string) {
  return useQuery({
    queryKey: ['local', 'services', 'manage', businessId],
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localServicesApi.manageBusinessServices(businessId);
      return requireVendorServiceDirectory<BusinessService>(res);
    },
    enabled: Boolean(businessId),
    staleTime: 30 * 1000,
  });
}

export function useCreateServiceCatalogItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      data,
    }: {
      businessId: string;
      data: Partial<BusinessService>;
    }) => localServicesApi.createBusinessService(businessId, data),
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({
        queryKey: ['local', 'services'],
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorServices(vars.businessId),
      });
    },
  });
}

export function useUpdateServiceCatalogItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      serviceId,
      data,
    }: {
      serviceId: string;
      businessId?: string;
      data: Partial<BusinessService>;
    }) => localServicesApi.updateService(serviceId, data),
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({
        queryKey: ['local', 'services'],
      });
      if (vars.businessId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.local.vendorServices(vars.businessId),
        });
      }
    },
  });
}

export function useDeleteServiceCatalogItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ serviceId }: { serviceId: string; businessId?: string }) =>
      localServicesApi.deleteService(serviceId),
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({
        queryKey: ['local', 'services'],
      });
      if (vars.businessId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.local.vendorServices(vars.businessId),
        });
      }
    },
  });
}

export function useMasterDiscoverFilters(explicitRegion?: string) {
  return useQuery({
    queryKey: ['local', 'master', 'discover-filters', explicitRegion],
    queryFn: async () => {
      const res = await localMasterApi.getDiscoverFilters(explicitRegion);
      return res.data ?? null;
    },
    staleTime: MASTER_STALE_TIME_MS,
  });
}

export function useBusinessCategories() {
  return useQuery({
    queryKey: ['local', 'master', 'business-categories'],
    queryFn: async () => {
      const res = await localMasterApi.getBusinessCategories();
      return res.data ?? [];
    },
    staleTime: 1000 * 60 * 15,
  });
}

export function useMasterCategoryItems(slug?: string) {
  return useQuery({
    queryKey: ['local', 'master', 'category-items', slug],
    queryFn: async () => {
      if (!slug) return [];
      const res = await localMasterApi.getCategoryItems(slug);
      return res.data ?? [];
    },
    enabled: Boolean(slug),
    staleTime: 1000 * 60 * 15,
  });
}

export function useMasterPriceUnits(serviceType?: string, category?: string) {
  return useQuery({
    queryKey: ['local', 'master', 'units', { serviceType, category }],
    queryFn: async () => {
      const res = await localMasterApi.getPriceUnits(serviceType, category);
      return res.data ?? [];
    },
    staleTime: 1000 * 60 * 15,
  });
}

export function useBusinessMasterItems(businessId?: string) {
  return useQuery<MasterItem[]>({
    queryKey: ['local', 'master', 'business-items', businessId],
    queryFn: async () => {
      if (!businessId) return [];
      const res = (await localMasterApi.getBusinessMasterItems(businessId)) as unknown;
      const items = res && typeof res === 'object' && 'data' in res ? res.data : res;
      // An empty list is a valid selection. Never infer one from a broken read.
      if ((res && typeof res === 'object' && 'success' in res && res.success === false) ||
          !Array.isArray(items) || items.some(item => typeof item?.id !== 'string' || !item.id.trim())) {
        throw new Error('Invalid business amenities response.');
      }
      return items as MasterItem[];
    },
    enabled: Boolean(businessId),
  });
}

export function useUpdateBusinessMasterItems() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      masterItemIds,
    }: {
      businessId: string;
      masterItemIds: string[];
    }) => localMasterApi.updateBusinessMasterItems(businessId, masterItemIds),
    onSuccess: (_res, { businessId }) => {
      void queryClient.invalidateQueries({
        queryKey: ['local', 'master', 'business-items', businessId],
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorOverview(businessId),
      });
    },
  });
}


// Phase 5: Staff Team (F-11), Support Tickets (F-13), Invoices & Admin Payouts (F-15)

export function useVendorBusinessMembers(businessId?: string) {
  return useQuery({
    queryKey: queryKeys.local.vendorMembers(businessId || ''),
    queryFn: async () => {
      if (!businessId) return null;
      const res = await localVendorApi.getBusinessMembers(businessId);
      return res.data ?? null;
    },
    enabled: Boolean(businessId),
  });
}

export function useInviteBusinessMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      data,
    }: {
      businessId: string;
      data: { email: string; role: 'manager' | 'staff' };
    }) => localVendorApi.inviteBusinessMember(businessId, data),
    onSuccess: (_res, { businessId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorMembers(businessId),
      });
    },
  });
}

export function useUpdateBusinessMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      memberId,
      data,
    }: {
      businessId: string;
      memberId: string;
      data: { role?: 'manager' | 'staff'; status?: 'active' | 'suspended' };
    }) => localVendorApi.updateBusinessMember(businessId, memberId, data),
    onSuccess: (_res, { businessId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorMembers(businessId),
      });
    },
  });
}

export function useRemoveBusinessMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ businessId, memberId }: { businessId: string; memberId: string }) =>
      localVendorApi.removeBusinessMember(businessId, memberId),
    onSuccess: (_res, { businessId }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorMembers(businessId),
      });
    },
  });
}

export function useVendorInvoices(scope?:VendorFinanceScope) {
  return useVendorFinanceRead(queryKeys.local.vendorInvoices,async (verified,signal)=>{
    const res=await localVendorApi.getInvoices({signal,regionCode:verified.region});
    if(res.success!==true||!ownedVendorRows(res.data,verified))throw Error('Invoice ownership unavailable');
    return res.data;
  },true,scope);
}

export function useVendorSupportTickets(filters?: { status?: string; page?: number; limit?: number }) {
  return useQuery({
    queryKey: queryKeys.local.vendorSupportTickets(filters),
    queryFn: async () => {
      const res = await localVendorApi.listSupportTickets(filters);
      return res.data ?? [];
    },
    placeholderData: keepPreviousData,
  });
}

export function useVendorSupportTicketsPaged(filters?: {
  status?: string;
  page?: number;
  limit?: number;
}) {
  const page = filters?.page || 1;
  const limit = filters?.limit || 20;
  return useQuery({
    queryKey: queryKeys.local.vendorSupportTickets({
      status: filters?.status || 'ALL',
      page,
      limit,
    }),
    queryFn: async () => {
      const res = await localVendorApi.listSupportTickets({
        status: filters?.status,
        page,
        limit,
      });
      const items = res.data ?? [];
      const pagination = res.pagination ?? {
        page,
        limit,
        total: items.length,
        totalPages: Math.max(1, Math.ceil(items.length / limit)),
        hasMore: false,
      };
      return { items, pagination };
    },
    placeholderData: keepPreviousData,
  });
}

export function useVendorSupportTicketDetail(ticketId?: string) {
  return useQuery({
    queryKey: queryKeys.local.vendorSupportTicketDetail(ticketId || ''),
    queryFn: async () => {
      if (!ticketId) return null;
      const res = await localVendorApi.getSupportTicketDetail(ticketId);
      return res.data ?? null;
    },
    enabled: Boolean(ticketId),
  });
}

export function useCreateVendorSupportTicket() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      businessId?: string;
      bookingRequestId?: string;
      category?: string;
      priority?: string;
      subject: string;
      description: string;
    }) => localVendorApi.createSupportTicket(data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['local', 'vendor', 'support-tickets'] });
    },
  });
}

export function useReplyVendorSupportTicket() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      ticketId,
      body,
      clientMessageId,
    }: {
      ticketId: string;
      body: string;
      clientMessageId?: string;
    }) => localVendorApi.replySupportTicket(ticketId, body, clientMessageId),
    onSuccess: (_res, { ticketId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.local.vendorSupportTicketDetail(ticketId) });
      void queryClient.invalidateQueries({ queryKey: ['local', 'vendor', 'support-tickets'] });
    },
  });
}

export function useCloseVendorSupportTicket() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ticketId: string) => localVendorApi.closeSupportTicket(ticketId),
    onSuccess: (_res, ticketId) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.local.vendorSupportTicketDetail(ticketId) });
      void queryClient.invalidateQueries({ queryKey: ['local', 'vendor', 'support-tickets'] });
    },
  });
}

export function useAdminPayoutAccounts(
  filters?: { kycStatus?: string; search?: string; page?: number; limit?: number },
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.local.adminPayoutAccounts(filters),
    queryFn: async ({ signal }) => {
      const res = await localAdminApi.getPayoutAccounts({ ...filters, signal });
      return res.data ?? [];
    },
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useAdminPayoutFinanceScope(){
  const {user,isAuthenticated}=useAuth();
  const region=useRegionStore(state=>state.regionCode);
  const active=getActiveQueryScope();
  return isAuthenticated&&isAdminUser(user)&&user?._id===active.userId&&region===active.region?{userId:active.userId,region}:null;
}
export function useAdminPayoutAccountsPaged(
  filters?: {kycStatus?:string;search?:string;page?:number;limit?:number},enabled=true,
){
  const scope=useAdminPayoutFinanceScope();
  return useQuery({
    queryKey:[...queryKeys.local.adminPayoutAccounts({...filters,_paged:1} as typeof filters),scope],
    queryFn:async({signal})=>{
      if(!scope||!sameClaimScope(scope,getActiveQueryScope()))throw Error('Admin finance access unavailable');
      const res=await localAdminApi.getPayoutAccounts({...filters,signal,regionCode:scope.region});
      if(!sameClaimScope(scope,getActiveQueryScope())||res.success!==true||!Array.isArray(res.data)||!res.data.every(row=>row.regionCode===scope.region))throw Error('Admin payout account scope unavailable');
      return res;
    },enabled:enabled&&Boolean(scope),staleTime:0,retry:false,refetchOnMount:'always',
  });
}

export function useReviewAdminPayoutKyc(){
  const queryClient=useQueryClient(),scope=useAdminPayoutFinanceScope();
  return useMutation({
    mutationFn:async({accountId,data}:{accountId:string;data:{status:'VERIFIED'|'REJECTED';payoutsEnabled?:boolean;reason?:string}})=>{
      if(!scope||!sameClaimScope(scope,getActiveQueryScope())||data.payoutsEnabled===true)throw Error('Current admin review required');
      const res=await localAdminApi.reviewPayoutAccountKyc(accountId,data,scope.region);
      if(!sameClaimScope(scope,getActiveQueryScope()))throw Error('Admin account changed');
      return res;
    },
    onSuccess:()=>void queryClient.invalidateQueries({queryKey:['local','admin','payout-accounts']}),
  });
}

export function useAdminPayoutBatches(
  filters?: { status?: string; vendorAccountId?: string; page?: number; limit?: number },
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.local.adminPayoutBatches(filters),
    queryFn: async ({ signal }) => {
      const res = await localAdminApi.getPayoutBatches({ ...filters, signal });
      return res.data ?? [];
    },
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useAdminPayoutBatchesPaged(
  filters?:{status?:string;vendorAccountId?:string;page?:number;limit?:number},enabled=true,
){
  const scope=useAdminPayoutFinanceScope();
  return useQuery({
    queryKey:[...queryKeys.local.adminPayoutBatches({...filters,_paged:1} as typeof filters),scope],
    queryFn:async({signal})=>{
      if(!scope||!sameClaimScope(scope,getActiveQueryScope()))throw Error('Admin finance access unavailable');
      const res=await localAdminApi.getPayoutBatches({...filters,signal,regionCode:scope.region});
      if(!sameClaimScope(scope,getActiveQueryScope())||res.success!==true||!Array.isArray(res.data)||!res.data.every(row=>row.regionCode===scope.region))throw Error('Admin payout batch scope unavailable');
      return res;
    },enabled:enabled&&Boolean(scope),staleTime:0,retry:false,refetchOnMount:'always',
  });
}

export function useUpdateAdminPayoutBatchStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      batchId,
      data,
    }: {
      batchId: string;
      data: { status: 'PROCESSING' | 'PAID_OUT' | 'FAILED'; providerPayoutId?: string };
    }) => localAdminApi.updatePayoutBatchStatus(batchId, data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['local', 'admin', 'payout-batches'] });
    },
  });
}

export function useGenerateAdminPayoutInvoice(){
  const queryClient=useQueryClient(),scope=useAdminPayoutFinanceScope();
  return useMutation({
    mutationFn:async(batchId:string)=>{
      if(!scope||!sameClaimScope(scope,getActiveQueryScope()))throw Error('Current admin review required');
      const res=await localAdminApi.generatePayoutBatchInvoice(batchId,scope.region);
      if(!sameClaimScope(scope,getActiveQueryScope()))throw Error('Admin account changed');
      return res;
    },
    onSuccess:()=>void queryClient.invalidateQueries({queryKey:['local','admin','payout-batches']}),
  });
}

export function useAdminSupportTickets(
  filters?: { status?: string; priority?: string; category?: string; search?: string; page?: number; limit?: number },
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.local.adminSupportTickets(filters),
    queryFn: async ({ signal }) => {
      const res = await localAdminApi.listSupportTickets({ ...filters, signal });
      return res.data ?? [];
    },
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useAdminSupportTicketsPaged(
  filters?: { status?: string; priority?: string; category?: string; search?: string; page?: number; limit?: number },
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.local.adminSupportTickets({ ...filters, _paged: 1 } as typeof filters),
    queryFn: ({ signal }) => localAdminApi.listSupportTickets({ ...filters, signal }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useAdminSupportTicketDetail(ticketId?: string) {
  return useQuery({
    queryKey: queryKeys.local.adminSupportTicketDetail(ticketId || ''),
    queryFn: async () => {
      if (!ticketId) return null;
      const res = await localAdminApi.getSupportTicketDetail(ticketId);
      return res.data ?? null;
    },
    enabled: Boolean(ticketId),
  });
}

export function useAdminReplySupportTicket() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ticketId, body, isInternal }: { ticketId: string; body: string; isInternal?: boolean }) =>
      localAdminApi.replySupportTicket(ticketId, body, isInternal),
    onSuccess: (_res, { ticketId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.local.adminSupportTicketDetail(ticketId) });
      void queryClient.invalidateQueries({ queryKey: ['local', 'admin', 'support-tickets'] });
    },
  });
}

export function useAdminUpdateSupportTicketStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ticketId, data }: { ticketId: string; data: { status: string; resolutionNote?: string } }) =>
      localAdminApi.updateSupportTicketStatus(ticketId, data),
    onSuccess: (_res, { ticketId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.local.adminSupportTicketDetail(ticketId) });
      void queryClient.invalidateQueries({ queryKey: ['local', 'admin', 'support-tickets'] });
    },
  });
}
