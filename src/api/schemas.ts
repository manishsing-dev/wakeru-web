import { z } from 'zod';

export class ContractValidationError extends Error {
  readonly endpoint: string;
  readonly issues: z.ZodIssue[];

  constructor(endpoint: string, issues: z.ZodIssue[]) {
    const summary = issues
      .slice(0, 4)
      .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('; ');
    super(`API contract mismatch on ${endpoint}: ${summary}`);
    this.name = 'ContractValidationError';
    this.endpoint = endpoint;
    this.issues = issues;
  }
}

export const PaginationMetaSchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).default(20),
    total: z.coerce.number().int().min(0).default(0),
    pages: z.coerce.number().int().min(0).optional(),
    totalPages: z.coerce.number().int().min(0).optional(),
    hasMore: z.boolean().optional(),
  })
  .passthrough();

export interface NormalizedPagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
  totalPages: number;
  hasMore: boolean;
}

export function normalizePaginationMeta(
  raw: unknown,
  fallbackCount = 0,
): NormalizedPagination {
  const parsed = PaginationMetaSchema.safeParse(raw && typeof raw === 'object' ? raw : {});
  const page = parsed.success ? parsed.data.page : 1;
  const limit = parsed.success ? parsed.data.limit : Math.max(fallbackCount, 20);
  const total = parsed.success
    ? Math.max(parsed.data.total, fallbackCount)
    : fallbackCount;
  const rawPages = parsed.success
    ? parsed.data.totalPages ?? parsed.data.pages
    : undefined;
  const computedPages =
    rawPages !== undefined
      ? rawPages
      : total > 0 && limit > 0
        ? Math.ceil(total / limit)
        : 0;
  const hasMore =
    parsed.success && typeof parsed.data.hasMore === 'boolean'
      ? parsed.data.hasMore
      : page < computedPages;

  return {
    page,
    limit,
    total,
    pages: computedPages,
    totalPages: computedPages,
    hasMore,
  };
}

export function validateContract<T extends z.ZodTypeAny>(
  schema: T,
  payload: unknown,
  endpoint: string,
  options?: { strict?: boolean },
): z.infer<T> {
  const result = schema.safeParse(payload);
  if (result.success) {
    return result.data;
  }

  const strict =
    options?.strict ??
    (typeof process !== 'undefined' && process.env.NODE_ENV === 'test');

  if (strict) {
    throw new ContractValidationError(endpoint, result.error.issues);
  }

  if (typeof process !== 'undefined' && process.env.NODE_ENV === 'development') {
    console.warn(`[API Contract Drift] ${endpoint}:`, result.error.issues);
  }

  return payload as z.infer<T>;
}

// ── Domain Request & Response Schemas ──────────────────────────────────────────

export const RegionCodeSchema = z.enum(['IN', 'US', 'EU', 'SEA']);

export const FriendTripInvitePayloadSchema = z.object({
  tripId: z.string().min(1),
  friendUids: z.array(z.string().min(1)).min(1).max(50),
  message: z.string().max(300).optional(),
});

export const FriendTripInviteRespondPayloadSchema = z.object({
  tripId: z.string().min(1),
  response: z.enum(['interested', 'going', 'maybe', 'declined']),
  inviterUid: z.string().min(1),
});

export const BusinessIssueTypeSchema = z.enum([
  'fake_info',
  'closed',
  'inappropriate',
  'other',
]);

export const ReportBusinessPayloadSchema = z.object({
  issueType: BusinessIssueTypeSchema,
  details: z.string().max(1000).optional(),
});

export const LocationItemSchema = z
  .object({
    name: z.string().optional(),
    displayName: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    country: z.string().optional(),
    countryCode: z.string().optional(),
    currency: z.string().optional(),
    lat: z.coerce.number().optional(),
    lng: z.coerce.number().optional(),
  })
  .passthrough();

export const LocationSearchResponseSchema = z.union([
  z.array(LocationItemSchema),
  z
    .object({
      results: z.array(LocationItemSchema).optional(),
      items: z.array(LocationItemSchema).optional(),
    })
    .passthrough(),
]);

export function normalizeLocationResults(
  raw: unknown,
): Array<z.infer<typeof LocationItemSchema>> {
  const validated = validateContract(
    LocationSearchResponseSchema,
    raw ?? [],
    'GET /location/search',
  );
  if (Array.isArray(validated)) return validated;
  return validated.results ?? validated.items ?? [];
}

export const MySettlementsResponseSchema = z
  .object({
    transactions: z.array(z.record(z.string(), z.unknown())).optional(),
    settlements: z.array(z.record(z.string(), z.unknown())).optional(),
    toReceive: z.array(z.record(z.string(), z.unknown())).optional(),
    toPay: z.array(z.record(z.string(), z.unknown())).optional(),
    summary: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

export const LendingDetailsEnvelopeSchema = z
  .object({
    record: z.record(z.string(), z.unknown()).optional(),
    debt: z.record(z.string(), z.unknown()).optional(),
    repayments: z.array(z.record(z.string(), z.unknown())).optional(),
  })
  .passthrough();

export const InsightsGroupComparisonSchema = z
  .object({
    mySpending: z.coerce.number().optional(),
    averageSpending: z.coerce.number().optional(),
    difference: z.coerce.number().optional(),
    userShare: z.coerce.number().optional(),
    groupAverage: z.coerce.number().optional(),
    percentile: z.coerce.number().optional(),
  })
  .passthrough();

export const TripInsightsEnvelopeSchema = z
  .object({
    totalSpent: z.coerce.number().optional(),
    dailyAverage: z.coerce.number().optional(),
    topCategory: z
      .union([
        z.string(),
        z.object({ category: z.string(), total: z.coerce.number() }).passthrough(),
      ])
      .optional(),
    predictions: z.record(z.string(), z.unknown()).optional(),
    spendingPatterns: z.record(z.string(), z.unknown()).optional(),
    categoryInsights: z.record(z.string(), z.unknown()).optional(),
    memberInsights: z.record(z.string(), z.unknown()).optional(),
    recommendations: z.array(z.unknown()).optional(),
    funFacts: z.array(z.unknown()).optional(),
  })
  .passthrough();

export const VendorReservationsEnvelopeSchema = z.union([
  z.array(z.record(z.string(), z.unknown())),
  z
    .object({
      reservations: z.array(z.record(z.string(), z.unknown())).optional(),
      items: z.array(z.record(z.string(), z.unknown())).optional(),
      pagination: PaginationMetaSchema.optional(),
    })
    .passthrough(),
]);

export const TravelerBookingsEnvelopeSchema = z.union([
  z.array(z.record(z.string(), z.unknown())),
  z
    .object({
      bookings: z.array(z.record(z.string(), z.unknown())).optional(),
      items: z.array(z.record(z.string(), z.unknown())).optional(),
      pagination: PaginationMetaSchema.optional(),
    })
    .passthrough(),
]);

export const VendorLedgerEnvelopeSchema = z
  .object({
    items: z.array(z.record(z.string(), z.unknown())).default([]),
    total: z.coerce.number().optional(),
    page: z.coerce.number().optional(),
    limit: z.coerce.number().optional(),
    pagination: PaginationMetaSchema.optional(),
  })
  .passthrough();

export const CommunityBlueprintsEnvelopeSchema = z
  .object({
    blueprints: z.array(z.record(z.string(), z.unknown())).default([]),
    pagination: PaginationMetaSchema.optional(),
  })
  .passthrough();

export const PlatformFlagsSchema = z
  .object({
    adsEnabled: z.boolean().default(false),
    marketplaceEnabled: z.boolean().default(false),
    vendorRegistrationEnabled: z.boolean().default(true),
    regions: z.array(z.record(z.string(), z.unknown())).optional(),
    updatedAt: z.string().optional(),
  })
  .passthrough();

export const RegionLaunchConfigSchema = z
  .object({
    regionCode: RegionCodeSchema,
    displayName: z.string(),
    defaultCurrency: z.string(),
    countryCodes: z.array(z.string()).default([]),
    isActive: z.boolean(),
    readOnlyMode: z.boolean(),
    marketplaceEnabled: z.boolean(),
    checkoutEnabled: z.boolean(),
  })
  .passthrough();

export const MasterCategorySchema = z
  .object({
    id: z.string(),
    slug: z.string(),
    name: z.string(),
    description: z.string().nullable().optional(),
    icon: z.string().nullable().optional(),
    sortOrder: z.coerce.number().int().default(0),
    isActive: z.boolean().default(true),
  })
  .passthrough();

export const MasterItemSchema = z
  .object({
    id: z.string(),
    masterCategoryId: z.string().optional(),
    slug: z.string(),
    name: z.string(),
    description: z.string().nullable().optional(),
    icon: z.string().nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).nullable().optional(),
    sortOrder: z.coerce.number().int().default(0),
    isActive: z.boolean().default(true),
  })
  .passthrough();

export const PlanPricingTierSchema = z
  .object({
    amount: z.coerce.number().min(0),
    yearlyAmount: z.coerce.number().min(0).optional(),
  })
  .passthrough();

export const PlanSchema = z
  .object({
    _id: z.string().optional(),
    id: z.string().optional(),
    key: z.string(),
    name: z.string(),
    description: z.string().optional(),
    status: z.enum(['active', 'draft', 'archived']).optional(),
    displayOrder: z.coerce.number().optional(),
    isDefault: z.boolean().optional(),
    isPublic: z.boolean().optional(),
    pricing: z
      .object({
        amount: z.coerce.number().default(0),
        yearlyAmount: z.coerce.number().optional(),
        currency: z.string().default('INR'),
        billingInterval: z
          .enum(['month', 'year', 'lifetime', 'free'])
          .default('month'),
        tiers: z.record(z.string(), PlanPricingTierSchema).optional(),
      })
      .passthrough(),
    limits: z.record(z.string(), z.coerce.number()).default({}),
    features: z.record(z.string(), z.boolean()).default({}),
  })
  .passthrough();

export const BusinessSummarySchema = z
  .object({
    id: z.string(),
    businessName: z.string(),
    category: z.string().default('stay'),
    city: z.string().default(''),
    country: z.string().optional(),
    verificationStatus: z.string().default('pending'),
    kycState: z.string().optional(),
    status: z.string().default('draft'),
    isVerified: z.boolean().optional(),
    isOpen: z.boolean().optional(),
    reviewCount: z.coerce.number().int().min(0).optional(),
    completenessScore: z.coerce.number().min(0).max(100).optional(),
    coverImage: z.string().nullable().optional(),
    updatedAt: z.string().optional(),
    createdAt: z.string().optional(),
  })
  .passthrough();

export const MasterItemSummarySchema = z
  .object({
    id: z.string(),
    masterCategoryId: z.string().optional(),
    masterCategorySlug: z.string().optional(),
    slug: z.string(),
    name: z.string(),
    description: z.string().nullable().optional(),
    icon: z.string().nullable().optional(),
    sortOrder: z.coerce.number().int().default(0),
    isActive: z.boolean().default(true),
  })
  .passthrough();

export const AdminOverviewSchema = z
  .object({
    totalBusinesses: z.coerce.number().int().min(0).default(0),
    verifiedBusinesses: z.coerce.number().int().min(0).default(0),
    pendingBusinesses: z.coerce.number().int().min(0).default(0),
    activeBusinesses: z.coerce.number().int().min(0).default(0),
    totalVendors: z.coerce.number().int().min(0).default(0),
    pendingCampaigns: z.coerce.number().int().min(0).default(0),
    activeCampaigns: z.coerce.number().int().min(0).default(0),
    pendingMedia: z.coerce.number().int().min(0).default(0),
    pendingServices: z.coerce.number().int().min(0).default(0),
    openReviewReports: z.coerce.number().int().min(0).default(0),
    pendingBookings: z.coerce.number().int().min(0).default(0),
    recentAudits: z.coerce.number().int().min(0).default(0),
    masterCategories: z.coerce.number().int().min(0).default(0),
    masterItems: z.coerce.number().int().min(0).default(0),
    activeMasterItems: z.coerce.number().int().min(0).default(0),
  })
  .passthrough();

const DashboardCountSchema=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const VendorDashboardSummarySchema = z
  .object({
    todayNewRequests: DashboardCountSchema,
    pendingRequestsTotal: DashboardCountSchema,
    upcomingBookings: DashboardCountSchema,
    monthEarningsMinor: DashboardCountSchema.nullable(),
    currency: z.string().nullable(),
    financialSummaryAccess:z.enum(['restricted','legacy_recorded_reservation_prices_unverified']),
    averageRating: z.number().min(0).max(5).nullable(),
    totalReviews: DashboardCountSchema,
    unreadMessages: DashboardCountSchema,
    businessesCount: DashboardCountSchema,
    verifiedCount: DashboardCountSchema,
    underReviewCount: DashboardCountSchema,
  })
  .superRefine((data,ctx)=>{
    // Actual scoped business findMany returns these three complete counts.
    if(data.verifiedCount>data.businessesCount||data.underReviewCount!==data.businessesCount-data.verifiedCount)
      ctx.addIssue({code:'custom',path:['businessesCount'],message:'Current business counts do not reconcile'});
    if(data.financialSummaryAccess==='restricted'&&(data.monthEarningsMinor!==null||data.currency!==null))
      ctx.addIssue({code:'custom',path:['monthEarningsMinor'],message:'Restricted dashboard cannot contain monetary values'});
  })
  .transform(data=>({
    financialSummaryAccess:data.financialSummaryAccess,
    businessesCount:data.businessesCount,verifiedCount:data.verifiedCount,underReviewCount:data.underReviewCount,
    // Current backend independently catches failures as zero for these
    // metrics and reports a legacy nominal monetary aggregate. No completion
    // marker exists. Neither a reported value nor zero is verified here.
    todayNewRequests:null as number|null,pendingRequestsTotal:null as number|null,upcomingBookings:null as number|null,
    averageRating:null as number|null,totalReviews:null as number|null,unreadMessages:null as number|null,
    monthEarningsMinor:null as number|null,currency:null as string|null,
  }));
