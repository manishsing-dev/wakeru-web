import { z } from 'zod';
import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/hooks/queryKeys';

export type MasterWorkspaceTab =
  | 'items'
  | 'categories'
  | 'geo'
  | 'mappings'
  | 'blueprints'
  | 'policies'
  | 'regions';

export const MASTER_WORKSPACE_TABS: Array<{
  id: MasterWorkspaceTab;
  label: string;
  description: string;
}> = [
  {
    id: 'items',
    label: 'Master Lists',
    description: 'Categories, amenities, price units, destinations, vehicles, languages & KYC docs',
  },
  {
    id: 'geo',
    label: 'Geography',
    description: 'Cascading Countries, States/Provinces & Cities directory',
  },
  {
    id: 'categories',
    label: 'Categories',
    description: 'Top-level MasterCategory definitions & taxonomy containers',
  },
  {
    id: 'mappings',
    label: 'Category Mappings',
    description: 'Link amenities, units & vehicle types to Business Categories',
  },
  {
    id: 'blueprints',
    label: 'Service Blueprints',
    description: 'Scheduling, pricing, fulfillment & booking modes per Service Type',
  },
  {
    id: 'policies',
    label: 'Cancellation Policies',
    description: 'Refund window tiers & host penalty rules',
  },
  {
    id: 'regions',
    label: 'Regions & FX',
    description: 'Regional launch flags, currencies & live FX rates',
  },
];

export const SLUG_REGEX = /^[a-z0-9_-]+$/;

export const masterCategoryFormSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2, 'Slug must be at least 2 characters')
    .max(50, 'Slug cannot exceed 50 characters')
    .regex(SLUG_REGEX, 'Slug must contain lowercase letters, numbers, - or _'),
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name cannot exceed 100 characters'),
  description: z.string().trim().max(500).optional(),
  icon: z.string().trim().max(50).optional(),
  sortOrder: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const masterItemFormSchema = z.object({
  masterCategoryId: z.string().trim().min(1, 'Master Category is required'),
  slug: z
    .string()
    .trim()
    .min(2, 'Slug must be at least 2 characters')
    .max(60, 'Slug cannot exceed 60 characters')
    .regex(SLUG_REGEX, 'Slug must contain lowercase letters, numbers, - or _'),
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name cannot exceed 100 characters'),
  description: z.string().trim().max(1000).optional(),
  icon: z.string().trim().max(50).optional(),
  sortOrder: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
  metadataJson: z.string().optional(),
});

export const SCHEDULING_MODES = [
  'DATE_RANGE',
  'TIME_SLOT',
  'ROUTE_DISPATCH',
  'QUANTITY_ORDER',
  'QUOTE_MILESTONE',
] as const;

export const PRICING_MODELS = [
  'PER_DURATION',
  'PER_PERSON_OR_UNIT',
  'BASE_PLUS_DISTANCE',
  'FLAT_PACKAGE',
  'VENDOR_QUOTE',
] as const;

export const FULFILLMENT_MODES = [
  'QR_CHECKIN',
  'OTP_START_END',
  'VAULT_UNLOCK',
  'DELIVERY_PROOF',
] as const;

export const BOOKING_FLOW_MODES = [
  'INSTANT_BOOK',
  'REQUEST_TO_BOOK',
  'QUOTE_FIRST',
] as const;

export const CANCELLATION_DEFAULTS = [
  'flexible_24h',
  'moderate_72h',
  'strict',
] as const;

export const blueprintFormSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2, 'Blueprint slug is required')
    .max(60)
    .regex(SLUG_REGEX, 'Slug must contain lowercase letters, numbers, - or _'),
  masterItemId: z.string().trim().optional(),
  schedulingMode: z.enum(SCHEDULING_MODES),
  pricingModel: z.enum(PRICING_MODELS),
  fulfillmentMode: z.enum(FULFILLMENT_MODES),
  bookingFlowMode: z.enum(BOOKING_FLOW_MODES),
  cancellationDefault: z.enum(CANCELLATION_DEFAULTS).default('flexible_24h'),
  requiredKycDocsCsv: z.string().optional(),
  version: z.number().int().min(1).default(1),
  isActive: z.boolean().default(true),
});

export const cancellationPolicyTierSchema = z.object({
  minHoursBeforeStart: z.number().min(0, 'Hours must be >= 0'),
  refundPct: z.number().min(0, 'Min 0%').max(100, 'Max 100%'),
});

export const cancellationPolicyFormSchema = z.object({
  policyKey: z
    .string()
    .trim()
    .min(2, 'Policy key must be at least 2 characters')
    .max(60)
    .regex(SLUG_REGEX, 'Policy key must use lowercase letters, numbers, - or _'),
  displayName: z
    .string()
    .trim()
    .min(2, 'Display name must be at least 2 characters')
    .max(160),
  hostCancelPenaltyScore: z.number().int().min(0).max(100).default(10),
  isActive: z.boolean().default(true),
  tiersJson: z
    .array(cancellationPolicyTierSchema)
    .min(1, 'At least one refund tier is required'),
});

export const CATEGORY_METADATA_HINTS: Record<
  string,
  Array<{ key: string; label: string; placeholder: string }>
> = {
  geo_countries: [
    { key: 'iso2', label: 'ISO2 Code', placeholder: 'IN' },
    { key: 'marketplaceRegion', label: 'Marketplace Region', placeholder: 'IN' },
    { key: 'currency', label: 'Currency', placeholder: 'INR' },
    { key: 'phoneCode', label: 'Phone Code', placeholder: '+91' },
  ],
  geo_states: [
    { key: 'countryIso2', label: 'Country ISO2', placeholder: 'IN' },
    { key: 'stateCode', label: 'State Code', placeholder: 'GA' },
  ],
  geo_cities: [
    { key: 'countryIso2', label: 'Country ISO2', placeholder: 'IN' },
    { key: 'stateCode', label: 'State Code', placeholder: 'GA' },
    { key: 'lat', label: 'Latitude', placeholder: '15.2993' },
    { key: 'lng', label: 'Longitude', placeholder: '74.1240' },
  ],
  destinations: [
    { key: 'city', label: 'City', placeholder: 'Goa' },
    { key: 'state', label: 'State / Region', placeholder: 'Goa' },
    { key: 'country', label: 'Country', placeholder: 'India' },
    { key: 'regionCode', label: 'Marketplace Region', placeholder: 'IN' },
  ],
};

export function invalidateAllMasterCaches(queryClient: QueryClient): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (
        k &&
        (k.startsWith('wakeru:master_bootstrap:') ||
          k.startsWith('wakeru:geo:') ||
          k.startsWith('wakeru_master_bootstrap_') ||
          k.startsWith('wakeru_geo_'))
      ) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  }
  void queryClient.invalidateQueries({ queryKey: ['local', 'master'] });
  void queryClient.invalidateQueries({ queryKey: ['local', 'services', 'types'] });
  void queryClient.invalidateQueries({ queryKey: ['local', 'services', 'catalog'] });
  void queryClient.invalidateQueries({ queryKey: queryKeys.local.geoCountries });
  void queryClient.invalidateQueries({ queryKey: ['local', 'geo'] });
  void queryClient.invalidateQueries({ queryKey: queryKeys.masterAdmin.all });
  void queryClient.invalidateQueries({ queryKey: queryKeys.regions.all });
  void queryClient.invalidateQueries({ queryKey: ['admin', 'platform-flags'] });
}

export function extractErrorMessage(err: unknown, fallback: string): {
  message: string;
  isForbidden: boolean;
} {
  if (err && typeof err === 'object') {
    const record = err as Record<string, unknown>;
    const response =
      record.response && typeof record.response === 'object'
        ? (record.response as Record<string, unknown>)
        : null;
    const status =
      typeof record.status === 'number'
        ? record.status
        : typeof response?.status === 'number'
          ? response.status
          : undefined;
    const msg =
      err instanceof Error
        ? err.message
        : typeof record.message === 'string'
          ? record.message
          : fallback;
    return {
      message: msg || fallback,
      isForbidden: status === 403 || /\b403\b|forbidden|admin role/i.test(msg),
    };
  }
  return { message: fallback, isForbidden: false };
}
