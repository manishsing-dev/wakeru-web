import apiClient, { getApiBaseUrl, getRegionCode } from './client';
import {
  MasterCategorySchema,
  MasterItemSchema,
  MasterItemSummarySchema,
  normalizePaginationMeta,
  type NormalizedPagination,
  validateContract,
} from './schemas';
import type {
  BusinessService,
  DiscoverFiltersPayload,
  MasterBootstrapPayload,
  MasterCategory,
  MasterCity,
  MasterCountry,
  MasterDestination,
  MasterFxRates,
  MasterItem,
  MasterState,
  ResolvedServiceCatalog,
  ServiceBlueprint,
} from '@/types/local.types';

export interface BootstrapFetchResult {
  status: number;
  etag?: string | null;
  data?: {
    success: boolean;
    version?: string;
    data: MasterBootstrapPayload;
  };
}

export const localMasterApi = {
  getBootstrap: async (
    region?: string,
    etag?: string,
  ): Promise<BootstrapFetchResult> => {
    const query = region ? `?region=${encodeURIComponent(region)}` : '';
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Region-Code': getRegionCode(),
    };
    if (etag) {
      headers['If-None-Match'] = etag;
    }
    const response = await fetch(
      `${getApiBaseUrl()}/master/bootstrap${query}`,
      {
        method: 'GET',
        headers,
        credentials: 'include',
        cache: 'no-store',
      },
    );
    const responseEtag = response.headers.get('etag');
    if (response.status === 304) {
      return { status: 304, etag: responseEtag || etag };
    }
    const data = (await response.json()) as BootstrapFetchResult['data'];
    return {
      status: response.status,
      etag: responseEtag,
      data,
    };
  },

  getDiscoverFilters: (region?: string) =>
    apiClient.get<{ success: boolean; data: DiscoverFiltersPayload }>(
      '/master/discover-filters',
      {
        params: region ? { region } : undefined,
      },
    ),

  getCategories: async () => {
    const res = await apiClient.get<{ success: boolean; data: MasterCategory[] }>(
      '/master/categories',
    );
    const raw = (res.data ?? []) as unknown;
    const list = Array.isArray(raw) ? raw : [];
    const validated = list.map((item) =>
      validateContract(MasterCategorySchema, item, 'GET /master/categories'),
    );
    return { ...res, data: validated as unknown as MasterCategory[] };
  },

  getBusinessCategories: () =>
    apiClient.get<{ success: boolean; data: MasterItem[] }>(
      '/master/business-categories',
    ),

  getCategoryItems: (slug: string) =>
    apiClient.get<{ success: boolean; data: MasterItem[] }>(
      `/master/categories/${slug}/items`,
    ),

  getAmenities: (category?: string) =>
    apiClient.get<{ success: boolean; data: MasterItem[] }>(
      '/master/amenities',
      {
        params: { category },
      },
    ),

  getPriceUnits: (serviceType?: string, category?: string) =>
    apiClient.get<{ success: boolean; data: MasterItem[] }>('/master/units', {
      params: { serviceType, category },
    }),

  getDestinations: () =>
    apiClient.get<{ success: boolean; data: MasterDestination[] }>(
      '/master/destinations',
    ),

  getBlueprints: () =>
    apiClient.get<{ success: boolean; data: ServiceBlueprint[] }>(
      '/master/blueprints',
    ),

  getBlueprintBySlug: (slug: string) =>
    apiClient.get<{ success: boolean; data: ServiceBlueprint }>(
      `/master/blueprints/${encodeURIComponent(slug)}`,
    ),

  getGeoCountries: (includeInactive = false) =>
    apiClient.get<{ success: boolean; data: MasterCountry[] }>(
      '/master/geo/countries',
      includeInactive ? { params: { includeInactive: 'true' } } : undefined,
    ),

  getGeoStates: (iso2: string, includeInactive = false) =>
    apiClient.get<{ success: boolean; data: MasterState[] }>(
      `/master/geo/countries/${encodeURIComponent(iso2)}/states`,
      includeInactive ? { params: { includeInactive: 'true' } } : undefined,
    ),

  getGeoCities: (iso2: string, stateCode: string, includeInactive = false) =>
    apiClient.get<{ success: boolean; data: MasterCity[] }>(
      `/master/geo/countries/${encodeURIComponent(iso2)}/states/${encodeURIComponent(stateCode)}/cities`,
      includeInactive ? { params: { includeInactive: 'true' } } : undefined,
    ),

  getFxRates: (base = 'INR', symbols?: string[]) =>
    apiClient.get<{ success: boolean; data: MasterFxRates }>(
      '/master/fx-rates',
      {
        params: {
          base,
          ...(symbols && symbols.length > 0
            ? { symbols: symbols.join(',') }
            : {}),
        },
      },
    ),

  getCategoryConfig: (categorySlug: string) =>
    apiClient.get<Record<string, unknown>>(
      `/master/business-categories/${encodeURIComponent(categorySlug)}/config`,
    ),

  getBusinessMasterItems: (businessId: string) =>
    apiClient.get<MasterItem[]>(
      `/master/businesses/${encodeURIComponent(businessId)}/items`,
    ),

  updateBusinessMasterItems: (businessId: string, masterItemIds: string[]) =>
    apiClient.put<MasterItem[]>(
      `/master/vendor/businesses/${encodeURIComponent(businessId)}/master-items`,
      { masterItemIds },
    ),
};

export interface MasterAdminCategoryInput {
  slug: string;
  name: string;
  description?: string;
  icon?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface MasterAdminItemInput {
  masterCategoryId: string;
  slug: string;
  name: string;
  description?: string;
  icon?: string;
  metadata?: Record<string, unknown>;
  sortOrder?: number;
  isActive?: boolean;
}

export interface MasterAdminCategoryMappingInput {
  businessCategoryId: string;
  masterItemId: string;
  isRequired?: boolean;
  isDefault?: boolean;
  sortOrder?: number;
  isActive?: boolean;
}

export interface MasterAdminStats {
  totalCategories?: number;
  totalItems?: number;
  activeItems?: number;
  totalMappings?: number;
  totalBlueprints?: number;
  categoryCount?: number;
  itemCount?: number;
  [key: string]: unknown;
}

export const masterAdminApi = {
  getStats: () => apiClient.get<MasterAdminStats>('/master/admin/stats'),

  createCategory: (data: MasterAdminCategoryInput) =>
    apiClient.post<MasterCategory>('/master/admin/categories', data),

  updateCategory: (id: string, data: Partial<MasterAdminCategoryInput>) =>
    apiClient.put<MasterCategory>(
      `/master/admin/categories/${encodeURIComponent(id)}`,
      data,
    ),

  listItems: async (params?: {
    categorySlug?: string;
    masterCategoryId?: string;
    isActive?: 'true' | 'false';
    search?: string;
    page?: number;
    limit?: number;
    sort?: string;
    order?: 'asc' | 'desc';
    view?: 'summary' | 'full';
    fields?: string;
    signal?: AbortSignal;
  }) => {
    const { signal, ...query } = params || {};
    const res = await apiClient.get<{
      success: boolean;
      data: MasterItem[];
      pagination?: NormalizedPagination;
    }>(
      '/master/admin/items',
      {
        params: query,
        ...(signal ? { signal } : {}),
      },
    );
    const list = Array.isArray(res.data) ? res.data : [];
    const schema = query.view === 'summary' ? MasterItemSummarySchema : MasterItemSchema;
    return {
      ...res,
      data: list.map((item) =>
        validateContract(schema, item, 'GET /master/admin/items'),
      ) as unknown as MasterItem[],
      pagination: res.pagination ? normalizePaginationMeta(res.pagination, list.length) : undefined,
    };
  },

  listItemsPaged: async (params?: {
    categorySlug?: string;
    masterCategoryId?: string;
    isActive?: 'true' | 'false';
    search?: string;
    page?: number;
    limit?: number;
    sort?: 'sortOrder' | 'name' | 'slug' | 'isActive' | 'updatedAt';
    order?: 'asc' | 'desc';
    view?: 'summary' | 'full';
    signal?: AbortSignal;
  }) => {
    const res = await masterAdminApi.listItems({
      page: 1,
      limit: 20,
      view: 'summary',
      ...params,
    });
    return {
      items: res.data || [],
      pagination: normalizePaginationMeta(res.pagination, (res.data || []).length),
    };
  },

  getItemById: async (id: string, signal?: AbortSignal) => {
    const res = await apiClient.get<{ success: boolean; data: MasterItem }>(
      `/master/admin/items/${encodeURIComponent(id)}`,
      signal ? { signal } : undefined,
    );
    return validateContract(
      MasterItemSchema,
      res.data,
      'GET /master/admin/items/:id',
    ) as unknown as MasterItem;
  },

  syncDefaults: () =>
    apiClient.post<{ success: boolean; data: MasterAdminStats }>(
      '/master/admin/sync-defaults',
      {},
    ),

  createItem: (data: MasterAdminItemInput) =>
    apiClient.post<MasterItem>('/master/admin/items', data),

  updateItem: (
    id: string,
    data: Partial<Omit<MasterAdminItemInput, 'slug' | 'masterCategoryId' | 'isActive'>>,
  ) =>
    apiClient.put<MasterItem>(
      `/master/admin/items/${encodeURIComponent(id)}`,
      data,
    ),

  setItemStatus: (id: string, isActive: boolean) =>
    apiClient.patch<MasterItem>(
      `/master/admin/items/${encodeURIComponent(id)}/status`,
      { isActive },
    ),

  deleteItem: (id: string) =>
    apiClient.delete<{ success: boolean; message?: string }>(
      `/master/admin/items/${encodeURIComponent(id)}`,
    ),

  createCategoryMapping: (data: MasterAdminCategoryMappingInput) =>
    apiClient.post<Record<string, unknown>>(
      '/master/admin/category-mappings',
      data,
    ),

  removeCategoryMapping: (id: string) =>
    apiClient.delete<{ message?: string }>(
      `/master/admin/category-mappings/${encodeURIComponent(id)}`,
    ),

  upsertBlueprint: (
    slug: string,
    data: {
      id?: string;
      masterItemId?: string;
      schedulingMode:
        | 'DATE_RANGE'
        | 'TIME_SLOT'
        | 'ROUTE_DISPATCH'
        | 'QUANTITY_ORDER'
        | 'QUOTE_MILESTONE';
      pricingModel:
        | 'PER_DURATION'
        | 'PER_PERSON_OR_UNIT'
        | 'BASE_PLUS_DISTANCE'
        | 'FLAT_PACKAGE'
        | 'VENDOR_QUOTE';
      fulfillmentMode:
        | 'QR_CHECKIN'
        | 'OTP_START_END'
        | 'VAULT_UNLOCK'
        | 'DELIVERY_PROOF';
      bookingFlowMode: 'INSTANT_BOOK' | 'REQUEST_TO_BOOK' | 'QUOTE_FIRST';
      requiredKycDocs?: string[];
      vendorFormSchema?: { fields: Array<Record<string, unknown>> };
      travelerFormSchema?: { fields: Array<Record<string, unknown>> };
      cancellationDefault?: 'flexible_24h' | 'moderate_72h' | 'strict';
      version?: number;
      isActive?: boolean;
    },
  ) =>
    apiClient.put<ServiceBlueprint>(
      `/master/admin/blueprints/${encodeURIComponent(slug)}`,
      data,
    ),

  upsertCancellationPolicy: (
    policyKey: string,
    data: {
      displayName: string;
      tiersJson: Array<{ minHoursBeforeStart: number; refundPct: number }>;
      hostCancelPenaltyScore?: number;
      isActive?: boolean;
    },
  ) =>
    apiClient.put<Record<string, unknown>>(
      `/master/admin/cancellation-policies/${encodeURIComponent(policyKey)}`,
      data,
    ),
};

export const localServicesApi = {
  getServiceTypes: (category?: string, region?: string) => {
    const resolvedRegion = region || getRegionCode();
    return apiClient.get<{ success: boolean; data: string[] }>('/services/types', {
      params: category ? { category } : undefined,
      headers: { 'X-Region-Code': resolvedRegion },
    });
  },

  getServiceCatalog: async (params: {
    category?: string;
    serviceType?: string;
    region?: string;
  }) => {
    const region = params.region || getRegionCode();
    const res = await apiClient.get<{
      success: boolean;
      version?: string;
      data: ResolvedServiceCatalog;
    }>('/services/catalog', {
      params: {
        ...(params.category ? { category: params.category } : {}),
        ...(params.serviceType ? { serviceType: params.serviceType } : {}),
        region,
      },
      headers: {
        'X-Region-Code': region,
      },
      cache: 'no-store',
    });
    if (
      !res?.success ||
      !res.data ||
      !Array.isArray(res.data.serviceTypes) ||
      !Array.isArray(res.data.priceUnits) ||
      !Array.isArray(res.data.facilities)
    ) {
      throw new Error('Invalid service catalog response.');
    }
    return res;
  },

  getPublicBusinessServices: (businessId: string) =>
    apiClient.get<{ success: boolean; data: BusinessService[] }>(
      `/services/businesses/${businessId}`,
    ),

  getBusinessServicesByType: (businessId: string, type: string) =>
    apiClient.get<{ success: boolean; data: BusinessService[] }>(
      `/services/businesses/${businessId}/type/${encodeURIComponent(type)}`,
    ),

  createBusinessService: (businessId: string, data: Partial<BusinessService>) =>
    apiClient.post<{ success: boolean; data: BusinessService }>(
      `/services/businesses/${businessId}`,
      data,
    ),

  manageBusinessServices: (businessId: string) =>
    apiClient.get<{ success: boolean; data: BusinessService[] }>(
      `/services/businesses/${businessId}/manage`,
    ),

  updateService: (serviceId: string, data: Partial<BusinessService>) =>
    apiClient.put<{ success: boolean; data: BusinessService }>(
      `/services/${serviceId}`,
      data,
    ),

  deleteService: (serviceId: string) =>
    apiClient.delete<{ success: boolean }>(`/services/${serviceId}`),
};

export const masterApi = localMasterApi;
export const servicesApi = localServicesApi;
