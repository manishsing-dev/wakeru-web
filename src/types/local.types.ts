export type BusinessCategory =
  | 'STAY'
  | 'DINING'
  | 'TRANSPORT'
  | 'RENTAL'
  | 'ACTIVITY'
  | 'hotel'
  | 'resort'
  | 'homestay'
  | 'hostel'
  | 'restaurant'
  | 'cafe'
  | 'bakery'
  | 'cab'
  | 'taxi'
  | 'bike_rental'
  | 'car_rental'
  | 'tour_guide'
  | 'tour_operator'
  | 'activity_provider'
  | 'shop'
  | 'travel_agent'
  | 'photographer'
  | (string & {});

export type VerificationStatus =
  | 'PENDING'
  | 'VERIFIED'
  | 'REJECTED'
  | 'REVOKED';

export type MediaModerationStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'HIDDEN';

export type BookingStatus =
  | 'REQUESTED'
  | 'PENDING'
  | 'ACCEPTED'
  | 'CONFIRMED'
  | 'DECLINED'
  | 'REJECTED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED';

export type ReservationStatus =
  | 'confirmed'
  | 'accepted'
  | 'completed'
  | 'cancelled'
  | 'canceled'
  | 'CONFIRMED'
  | 'ACCEPTED'
  | 'COMPLETED'
  | 'CANCELLED';

export type LeadStatus =
  | 'new'
  | 'contacted'
  | 'interested'
  | 'converted'
  | 'closed'
  | 'NEW'
  | 'CONTACTED'
  | 'INTERESTED'
  | 'CONVERTED'
  | 'CLOSED';

export interface BusinessLocation {
  latitude: number;
  longitude: number;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  coordinates?: [number, number];
}

export interface BusinessMedia {
  id: string;
  businessId: string;
  url: string;
  provider?: string;
  mediaType: 'image' | 'video' | 'logo' | 'cover';
  altText?: string;
  isCover?: boolean;
  sortOrder: number;
  moderationStatus: MediaModerationStatus;
  rejectionReason?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface BusinessOffer {
  id: string;
  businessId: string;
  title: string;
  description?: string;
  discountType: 'PERCENTAGE' | 'FIXED' | 'SPECIAL' | string;
  discountValue?: number;
  currency?: string;
  status: 'active' | 'inactive' | 'expired';
  terms?: string;
  redemptionInstructions?: string;
  startAt?: string | null;
  endAt?: string | null;
  createdAt?: string;
}

export type ServiceStatus =
  | 'draft'
  | 'pending_review'
  | 'rejected'
  | 'published'
  | 'paused'
  | 'archived';

export interface BusinessServiceAttributes {
  roomType?: string;
  bedType?: string;
  maxGuests?: number;
  hasAc?: boolean;
  amenities?: string[];
  cuisine?: string;
  isVeg?: boolean;
  isVegan?: boolean;
  mealPeriod?: string;
  vehicleType?: string;
  transmission?: string;
  fuelType?: string;
  seatingCapacity?: number;
  inclusions?: string[];
  duration?: string;
  groupType?: string;
  [key: string]: unknown;
}

export interface BusinessService {
  id: string;
  businessId: string;
  name?: string;
  serviceName?: string;
  serviceType?: string;
  description?: string;
  priceMinor?: number;
  basePriceMinor?: number;
  currency?: string;
  capacity?: number;
  maxCapacity?: number;
  totalInventory?: number;
  unit?: string;
  priceUnit?: string;
  blueprintId?: string | null;
  instantBook?: boolean;
  serviceTypeLocked?: boolean;
  serviceTypeLockReason?: string;
  status?: ServiceStatus;
  isAvailable?: boolean;
  archivedAt?: string | null;
  rejectionReason?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  videoUrl?: string;
  imageUrl?: string;
  imageUrls?: string[];
  facilities?: string[];
  images?: Array<{ url: string; altText?: string }>;
  attributes?: BusinessServiceAttributes;
  createdAt?: string;
}

export interface BusinessReview {
  id: string;
  businessId: string;
  travelerHash: string;
  rating: number;
  title?: string;
  comment?: string;
  provenance:
    | 'VERIFIED_BOOKING'
    | 'VERIFIED_SERVICE'
    | 'VERIFIED_STAY'
    | 'DIRECT'
    | string;
  serviceId?: string;
  serviceName?: string;
  serviceType?: string;
  createdAt: string;
  vendorReply?:
    | string
    | { replyText: string; repliedAt?: string; vendorId?: string };
  vendorRepliedAt?: string;
}

export interface ReviewSummary {
  averageRating: number;
  totalReviews: number;
  ratingDistribution: Record<number, number>;
  cleanlinessRating?: number;
  serviceRating?: number;
  valueRating?: number;
}

export interface BusinessCounts {
  services: number;
  publishedServices?: number;
  draftServices?: number;
  photos: number;
  offers: number;
  activeOffers?: number;
  reviews: number;
  pendingRequests: number;
  reservations?: number;
  leads?: number;
}

export interface CompletenessChecklistItem {
  key: string;
  label: string;
  completed: boolean;
  weight: number;
  actionHint: string;
}

export interface BusinessCompleteness {
  score: number;
  completedChecklist: string[];
  suggestedActions: string[];
  missingFields: string[];
  summaryText: string;
  checklist?: CompletenessChecklistItem[];
}

export interface VendorOrganizationSummary {
  id: string;
  slug: string;
  displayName: string;
  legalName?: string;
  legalStatus: string;
  aggregateRating: number;
  totalVerifiedReviews: number;
  yearsActive: number;
}

export interface Business {
  id: string;
  timeZone?: string | null;
  businessDetailsAccess?: 'editor' | 'read_only';
  listingPaymentMode?: 'DIRECT' | 'WAKERU_COLLECTED' | null;
  vendorId: string;
  ownerMongoUserId?: string | null;
  isOwnedByCurrentUser?: boolean;
  businessName: string;
  category: BusinessCategory;
  subcategory?: string;
  description?: string;
  location?: BusinessLocation;
  address: string;
  city: string;
  state?: string;
  country: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  googleMapsUrl?: string;
  phone?: string;
  whatsapp?: string;
  whatsappNumber?: string;
  email?: string;
  website?: string;
  websiteUrl?: string;
  videoUrl?: string;
  status: 'active' | 'suspended' | 'closed' | 'draft' | 'inactive' | string;
  isOpen?: boolean;
  openingHours?: Record<string, unknown> | null;
  policies?: Record<string, unknown> | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  verificationStatus:
    | VerificationStatus
    | 'pending'
    | 'verified'
    | 'rejected'
    | 'revoked'
    | 'under_review'
    | string;
  rejectionReason?: string;
  verifiedAt?: string;
  createdAt: string;
  updatedAt: string;
  media?: BusinessMedia[];
  offers?: BusinessOffer[];
  services?: BusinessService[];
  reviews?: BusinessReview[];
  counts?: BusinessCounts;
  completeness?: BusinessCompleteness;
  completenessScore?: number;
  servicesCount?: number;
  photosCount?: number;
  offersCount?: number;
  pendingRequestsCount?: number;
  rating?: number;
  reviewCount?: number;
  isSponsored?: boolean;
  campaignId?: string;
  servingToken?: string;
  distanceKm?: number;
  priceMinor?: number;
  currency?: string;
  blueprintId?: string | null;
  regionCode?: string;
  kycState?:
    | 'DRAFT'
    | 'KYC_SUBMITTED'
    | 'UNDER_REVIEW'
    | 'APPROVED_LIVE'
    | 'REJECTED'
    | 'SUSPENDED_DOCS_EXPIRED'
    | string
    | null;
  organizationId?: string | null;
  organization?: VendorOrganizationSummary | null;
}

export interface VendorOrganizationPortfolio extends VendorOrganizationSummary {
  regionCode: string;
  logoUrl?: string | null;
  bio?: string | null;
  businessesCount: number;
  businesses: Business[];
}

export interface BlueprintFieldDef {
  key: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'enum' | 'date';
  required?: boolean;
  options?: string[];
  min?: number;
  max?: number;
  unit?: string;
}

export interface BlueprintFormSchema {
  fields: BlueprintFieldDef[];
}

export interface ServiceBlueprint {
  id: string;
  masterItemId: string;
  masterItemSlug: string;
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
    | 'VENDOR_QUOTE'
    | string;
  fulfillmentMode:
    | 'QR_CHECKIN'
    | 'OTP_START_END'
    | 'VAULT_UNLOCK'
    | 'DELIVERY_PROOF';
  bookingFlowMode:
    | 'INSTANT_BOOK'
    | 'REQUEST_TO_BOOK'
    | 'QUOTE_FIRST'
    | string;
  requiredKycDocs: string[];
  vendorFormSchema: BlueprintFormSchema;
  travelerFormSchema: BlueprintFormSchema;
  cancellationDefault: string;
  version: number;
  isActive: boolean;
}

export type CatalogMappingStatus =
  | 'active'
  | 'retired'
  | 'unknown'
  | 'unmapped'
  | 'incompatible'
  | 'legacy_alias';

export interface ServiceCapabilities {
  schedulingMode: ServiceBlueprint['schedulingMode'];
  pricingModel: ServiceBlueprint['pricingModel'];
  fulfillmentMode: ServiceBlueprint['fulfillmentMode'];
  bookingFlowMode: ServiceBlueprint['bookingFlowMode'];
  supportsUnitInventory: boolean;
  supportsTimeSlots: boolean;
  supportsCapacity: boolean;
  usesDateRange: boolean;
  isQuoteOnly: boolean;
  usesRouteDispatch: boolean;
  usesQuantityOrder: boolean;
}

export interface CatalogServiceTypeOption {
  slug: string;
  id?: string;
  label: string;
  description?: string;
  defaultUnit?: string;
  isActive: boolean;
  blueprintSlug: string | null;
  capabilities: ServiceCapabilities | null;
}

export interface CatalogPriceUnitOption {
  slug: string;
  id?: string;
  value: string;
  label: string;
  description?: string;
  isActive: boolean;
  serviceTypes: string[];
  categories?: string[];
}

export interface CatalogFacilityOption {
  slug: string;
  id?: string;
  label: string;
  categorySlug: string;
  isActive: boolean;
  isDefault?: boolean;
  serviceTypes?: string[];
}

export interface ResolvedServiceCatalog {
  regionCode: string;
  version: string;
  source: 'database' | 'defaults';
  businessCategory: {
    slug: string;
    id?: string;
    name?: string;
    isActive?: boolean;
    mappingStatus: 'mapped' | 'unmapped' | 'unknown' | 'retired';
  };
  serviceTypes: CatalogServiceTypeOption[];
  priceUnits: CatalogPriceUnitOption[];
  facilities: CatalogFacilityOption[];
  selectedService?: {
    serviceType: string;
    canonicalServiceType: string | null;
    isLegacyAlias: boolean;
    isKnown: boolean;
    isActive: boolean;
    isAllowedForCategory: boolean;
    mappingStatus: CatalogMappingStatus;
    warning?: string;
    blueprint: ServiceBlueprint | null;
    capabilities: ServiceCapabilities | null;
  };
}

export interface ServiceTimeSlot {
  id: string;
  regionCode: string;
  serviceId: string;
  slotDate: string;
  startTime: string;
  endTime?: string | null;
  totalSeats: number;
  heldSeats: number;
  bookedSeats: number;
  availableSeats: number;
  isBlocked: boolean;
}

export interface InventoryHold {
  id: string;
  regionCode: string;
  businessId: string;
  serviceId: string;
  travelerUserId: string;
  schedulingMode: string;
  startAt: string;
  endAt: string;
  slotId?: string | null;
  quantity: number;
  status: 'ACTIVE' | 'COMMITTED' | 'EXPIRED' | 'RELEASED' | string;
  expiresAt: string;
}

export interface DigitalKey {
  code: string;
  pin?: string;
  doorName?: string;
  validUntil?: string;
  wifiSsid?: string;
  wifiPassword?: string;
  bluetoothBeaconId?: string;
}

export interface FulfillmentPayload {
  mode: 'VAULT_UNLOCK' | 'OTP_START_END' | 'QR_CHECKIN' | 'DELIVERY_PROOF';
  vaultPin?: string;
  wifiSsid?: string | null;
  wifiPassword?: string | null;
  exactAddress?: string | null;
  checkInInstructions?: string;
  rideStartOtp?: string;
  vehiclePlate?: string | null;
  vehicleModel?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  qrReference?: string;
  meetingPoint?: string | null;
  checkInWindow?: string;
  reference?: string;
  instructions?: string;
}

export interface BookingPriceBreakdown {
  unitPriceMinor: number;
  unitLabel: string;
  unitsCount: number;
  durationCount: number;
  durationLabel: string;
  subtotalMinor: number;
  taxMinor: number;
  discountMinor: number;
  totalMinor: number;
  currency: string;
  platformFeeMinor?: number;
  commissionMinor?: number;
  convenienceFeeMinor?: number;
  gatewayFeeMinor?: number;
  hostReceivesMinor?: number;
  travelerPaysMinor?: number;
  feeRuleId?: string;
  sacHsnCode?: string;
}

export interface BookingStatusHistoryEntry {
  status: string;
  actor: 'customer' | 'vendor' | 'system';
  actorId?: string;
  reason?: string;
  timestamp: string;
}

export interface Reservation {
  id: string;
  regionCode?: string;
  bookingRequestId: string;
  bookingReference?: string;
  businessId?: string;
  businessName?: string;
  businessAddress?: string;
  businessCity?: string;
  businessCountry?: string;
  latitude?: number;
  longitude?: number;
  googleMapsUrl?: string;
  phone?: string;
  business?: {
    id: string;
    name: string;
    location?: {
      address?: string;
      city?: string;
      state?: string;
      country?: string;
      coordinates?: [number, number];
    };
    contactInfo?: {
      phone?: string;
      email?: string;
      website?: string;
    };
  };
  service?: {
    id: string;
    serviceName: string;
    serviceType?: string;
  };
  bookingType?: string;
  status: ReservationStatus;
  startAt?: string;
  endAt?: string;
  paymentMode?: string;
  vendorConfirmedAt?: string;
  confirmedAt?: string;
  completedAt?: string;
  cancelledAt?: string | null;
  quantity?: number;
  partySize?: number;
  rejectionReason?: string;
  reason?: string;
  cancellationReason?: string;
  priceSnapshotMinor?: number;
  priceMinor?: number;
  currency?: string;
  priceBreakdown?: BookingPriceBreakdown | null;
  statusHistory?: BookingStatusHistoryEntry[] | null;
  serviceName?: string;
  bookingDate?: string;
  cancellationPolicySnapshot?: string;
  digitalKey?: DigitalKey;
  createdAt?: string;
}

export interface BookingRequest {
  id: string;
  regionCode?: string;
  bookingReference: string;
  businessId: string;
  businessName?: string;
  businessCategory?: BusinessCategory;
  business?: {
    id: string;
    name?: string;
    businessName?: string;
    category?: string;
    address?: string;
    city?: string;
    phone?: string;
    whatsappNumber?: string;
  } | null;
  service?: {
    id: string;
    serviceName?: string;
    serviceType?: string;
    priceUnit?: string;
    basePriceMinor?: number;
    attributes?: Record<string, unknown> | null;
  } | null;
  travelerHash: string;
  travelerName?: string;
  travelerPhone?: string;
  travelerEmail?: string;
  status: BookingStatus | Lowercase<BookingStatus>;
  priceSnapshotMinor: number;
  priceBreakdown?: BookingPriceBreakdown | null;
  statusHistory?: BookingStatusHistoryEntry[];
  currency: string;
  serviceId?: string;
  serviceName?: string;
  bookingType?: string;
  bookingDate: string;
  checkInDate?: string;
  checkOutDate?: string;
  startAt?: string;
  endAt?: string;
  expiresAt?: string | null;
  guestCount?: number;
  unitsCount?: number;
  notes?: string;
  travelerNote?: string;
  vendorNote?: string | null;
  cancellationTerms?: string;
  cancellationReason?: string | null;
  cancelledBy?: string | null;
  requestedDates?: {
    checkIn?: string;
    checkOut?: string;
    date?: string;
    time?: string;
    quantity?: number;
    partySize?: number;
    unitsCount?: number;
    units?: string;
    notes?: string;
    tripId?: string;
  };
  reservation?: Reservation;
  holdId?: string | null;
  tripId?: string | null;
  paymentMode?: 'ONLINE_ESCROW' | 'PAY_AT_HOST' | string;
  fulfillmentMode?:
    | 'VAULT_UNLOCK'
    | 'OTP_START_END'
    | 'QR_CHECKIN'
    | 'DELIVERY_PROOF'
    | string
    | null;
  fulfillmentPayload?: FulfillmentPayload | null;
  customInputs?: Record<string, unknown> | null;
  blueprintSnapshot?: Partial<ServiceBlueprint> | null;
  rejectionReason?: string;
  reason?: string;
  confirmedAt?: string;
  declinedAt?: string;
  cancelledAt?: string | null;
  rejectedAt?: string;
  expiredAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface BookingCheckoutResult {
  bookingPayment: {
    id: string;
    paymentMode: 'ONLINE_ESCROW' | 'PAY_AT_HOST';
    provider: string;
    providerOrderId?: string | null;
    grossAmountMinor: number;
    currency: string;
    status: string;
  };
  reservation?: Reservation | null;
  provider?: 'razorpay' | 'stripe' | 'mock' | string;
  orderId?: string | null;
  transferId?: string | null;
  clientSecret?: string | null;
  transferGroup?: string | null;
  keyId?: string;
  amountMinor?: number;
  currency?: string;
  fxSnapshot?: {
    bookingCurrency: string;
    settlementCurrency: string;
    fxRate: number;
    fxQuoteId: string;
    fxLockedAt: string;
    settlementHostReceivesMinor: number;
  } | null;
  paymentMode: 'ONLINE_ESCROW' | 'PAY_AT_HOST';
  requiresGatewayCheckout: boolean;
  deduplicated?: boolean;
}

export interface VendorWalletSummary {
  vendorAccountId: string;
  regionCode?:string;
  accountStatus?:string;
  currency:string|null;
  payoutCurrency?:string|null;
  currencyExponent?:number|null;
  providerVerificationStatus?:string;
  walletBalanceMinor:string|null;
  pendingEscrowMinor:string|null;
  balanceEvidence?: string;
  financialOperationsStatus?: string;
  razorpayLinkedAccountId?: string | null;
  kycStatus?: string;
  isVerified: boolean;
  recentPayoutBatches: Array<{
    id: string;
    totalAmountMinor: string;
    currency: string;
    status: string;
    processedAt?: string | null;
    receiptStatus?: string;
    createdAt: string;
  }>;
}

export interface VendorWalletLedgerEntry {
  id: string;
  entryType: string;
  bucket: string;
  amountMinor: string;
  balanceAfterMinor: string;
  currency: string;
  bookingCurrency?: string | null;
  settlementCurrency?: string | null;
  fxRate?: number | null;
  fxQuoteId?: string | null;
  bookingPaymentId?: string | null;
  reservationId?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export interface VendorGstStatement {
  vendorAccountId: string;
  currency: string;
  totals: {
    bookingsCount: number;
    grossVolumeMinor: string;
    platformFeeTotalMinor: string;
    taxTotalMinor: string;
    hostNetTotalMinor: string;
  };
  sacSummary: Array<{
    sacHsnCode: string;
    count: number;
    grossMinor: string;
    platformFeeMinor: string;
    taxMinor: string;
    hostNetMinor: string;
  }>;
  lineItems: Array<{
    bookingPaymentId: string;
    bookingReference?: string | null;
    businessId: string;
    businessName?: string | null;
    sacHsnCode: string;
    paymentMode: string;
    currency: string;
    grossAmountMinor: string;
    platformFeeMinor: string;
    taxMinor: string;
    hostReceivesMinor: string;
    capturedAt: string;
  }>;
}

export interface BusinessLead {
  id: string;
  businessId: string;
  travelerHash?: string;
  travelerPhone?: string;
  travelerEmail?: string;
  travelerName?: string;
  inquiry?: string;
  message?: string;
  vendorNotes?: string;
  travelerContext?: { enquiryNote?: string | null } | null;
  interactionType: 'call' | 'whatsapp' | 'directions' | 'enquiry' | 'availability_request';
  status: LeadStatus;
  /** ISO UTC calendar date; missing means server support unverified. */
  followUpDate?: string | null;
  notes?: string;
  createdAt: string;
}

export type MasterTranslationMap = Record<string, string>;

export interface MasterCategory {
  id?: string;
  slug: string;
  name: string;
  icon?: string;
  description?: string;
  order?: number;
  sortOrder?: number;
  isActive?: boolean;
  translations?: MasterTranslationMap;
}

export interface MasterItem {
  id: string;
  categoryId?: string;
  categorySlug?: string;
  masterCategorySlug?: string;
  masterCategoryId?: string;
  code?: string;
  name: string;
  slug: string;
  description?: string | null;
  icon?: string | null;
  metadata?: Record<string, unknown> | null;
  translations?: MasterTranslationMap;
  isActive?: boolean;
  sortOrder?: number;
  type?: 'AMENITY' | 'FEATURE' | 'RULE';
}

export interface MasterDestination {
  id?: string;
  slug?: string;
  city: string;
  state?: string;
  country: string;
  regionCode?: string;
  popular?: boolean;
  coverImage?: string;
  businessCount?: number;
  translations?: MasterTranslationMap;
  isActive?: boolean;
  sortOrder?: number;
}

export interface DiscoverFilterOption {
  id: string;
  slug: string;
  label: string;
  sub?: string;
  icon?: string;
  emoji?: string;
  minMinor?: number;
  maxMinor?: number;
  translations?: MasterTranslationMap;
  isActive: boolean;
  sortOrder: number;
  metadata?: Record<string, unknown> | null;
}

export interface RegionalKycDocType {
  key: string;
  label: string;
  hint: string;
  regionCodes?: string[];
  translations?: MasterTranslationMap;
  isActive: boolean;
  sortOrder: number;
}

export interface CancellationPolicyRuleDTO {
  id: string;
  policyKey: string;
  displayName: string;
  tiersJson: Array<{ minHoursBeforeStart: number; refundPct: number }>;
  summary: string;
  hostCancelPenaltyScore: number;
  translations?: MasterTranslationMap;
  isActive: boolean;
  sortOrder: number;
}

export interface MasterLookupEntry {
  id: string;
  kind: string;
  slug: string;
  label: string;
  sub?: string;
  icon?: string;
  emoji?: string;
  isActive: boolean;
  sortOrder: number;
  translations?: MasterTranslationMap;
  metadata?: Record<string, unknown> | null;
}

export interface DiscoverFiltersPayload {
  regionCode: string;
  currency: string;
  priceBuckets: DiscoverFilterOption[];
  categoryFilters: {
    DATE_RANGE: DiscoverFilterOption[];
    ROUTE_DISPATCH: DiscoverFilterOption[];
    TIME_SLOT: {
      timeWindows: DiscoverFilterOption[];
      guideLanguages: DiscoverFilterOption[];
    };
    bySchedulingMode: Record<string, DiscoverFilterOption[]>;
  };
  ratingThresholds: DiscoverFilterOption[];
  sortOptions: DiscoverFilterOption[];
  quickFilters: DiscoverFilterOption[];
  radiusOptionsKm: number[];
  allOptionsById: Record<string, DiscoverFilterOption>;
}

export interface MasterBootstrapPayload {
  version: string;
  regionCode: string;
  regionMeta: {
    regionCode: string;
    displayName: string;
    defaultCurrency: string;
    countryCodes: string[];
    marketplaceEnabled: boolean;
    checkoutEnabled: boolean;
  };
  generatedAt: string;
  categories: MasterCategory[];
  businessCategories: MasterItem[];
  serviceTypes: MasterItem[];
  priceUnits: MasterItem[];
  amenities: MasterItem[];
  vehicleTypes: MasterItem[];
  languages: MasterItem[];
  cuisines: MasterItem[];
  destinations: MasterDestination[];
  blueprints: ServiceBlueprint[];
  cancellationPolicies: CancellationPolicyRuleDTO[];
  kycDocumentTypes: RegionalKycDocType[];
  discoverFilters: DiscoverFiltersPayload;
  allOptionsById: Record<string, MasterLookupEntry>;
}

export interface MasterCountry {
  id?: string;
  slug?: string;
  isActive?: boolean;
  source?: 'db' | 'curated';
  iso2: string;
  iso3?: string;
  name: string;
  phoneCode: string;
  currency: string;
  currencySymbol?: string;
  region?: string;
  marketplaceRegion?: string;
  emoji?: string;
}

export interface MasterState {
  id?: string;
  slug?: string;
  isActive?: boolean;
  source?: 'db' | 'curated';
  countryIso2: string;
  stateCode: string;
  name: string;
}

export interface MasterCity {
  id?: string;
  slug?: string;
  isActive?: boolean;
  source?: 'db' | 'curated';
  countryIso2: string;
  stateCode: string;
  stateName?: string;
  name: string;
  lat: number;
  lng: number;
}

export interface MasterFxRates {
  base: string;
  date: string;
  source: 'frankfurter' | 'cache' | 'fallback';
  stale: boolean;
  fetchedAt: string;
  rates: Record<string, number>;
}

export interface VendorProfile {
  id: string;
  mongoUserId?: string | null;
  email: string;
  name: string;
  phone?: string;
  phoneVerifiedAt?: string | null;
  contactEmailVerified?: string | null;
  contactSmsVerified?: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'active' | 'suspended';
  createdAt?: string;
}

export interface VendorDashboardAttentionItem {
  id: string;
  type:
    | 'pending_requests'
    | 'incomplete_profile'
    | 'unread_messages'
    | 'needs_updates';
  title: string;
  subtitle: string;
  businessId?: string;
}

export interface VendorDashboardData {
  todayNewRequests: number;
  pendingRequestsTotal: number;
  upcomingBookings: number;
  monthEarningsMinor: number|null;
  currency: string|null;
  financialSummaryAccess?: 'restricted'|'legacy_recorded_reservation_prices_unverified';
  averageRating: number | null;
  totalReviews: number;
  unreadMessages: number;
  businessesCount: number;
  verifiedCount: number;
  underReviewCount: number;
  needsAttention: VendorDashboardAttentionItem[];
  businesses: Business[];
}

export interface Campaign {
  id: string;
  businessId: string;
  businessName?: string;
  title: string;
  name?: string;
  status:
    | 'draft'
    | 'pending_review'
    | 'active'
    | 'paused'
    | 'completed'
    | 'pending_approval'
    | 'rejected'
    | 'budget_exhausted'
    | 'expired';
  moderationStatus?: string;
  budgetMinor: number;
  dailyBudgetMinor?: number;
  totalBudgetMinor?: number;
  spentMinor?: number;
  spentTotalMinor?: number;
  currency: string;
  startDate: string;
  endDate?: string;
  targetCategory?: string;
  targetCity?: string;
  createdAt: string;
}

export interface DemandInsight {
  city: string;
  category: string;
  searchCount: number;
  bookingRequestCount: number;
  conversionRate: number;
}

export interface AuditLog {
  id: string;
  adminId: string;
  adminEmail?: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown>;
  createdAt: string;
}

export interface BusinessConversation {
  id: string;
  businessId: string;
  travelerUserId: string;
  travelerName?: string | null;
  bookingRequestId?: string | null;
  lastMessagePreview?: string | null;
  lastMessageAt: string;
  unreadByVendor: number;
  unreadByTraveler: number;
  status: 'open' | 'archived' | string;
  business?: {
    id: string;
    businessName: string;
    category?: string;
    city?: string;
    logoUrl?: string | null;
    coverImageUrl?: string | null;
  } | null;
}

export interface BusinessMessage {
  id: string;
  conversationId: string;
  senderType: 'customer' | 'vendor' | 'system' | string;
  senderId: string;
  body: string;
  readAt?: string | null;
  createdAt: string;
}

export interface VendorPayoutAccount {
  id: string;
  regionCode?:string;
  providerVerificationStatus?:string;
  vendorAccountId: string;
  accountHolderName?: string | null;
  upiId?: string | null;
  bankName?: string | null;
  accountNumberLast4?: string | null;
  ifscCode?: string | null;
  razorpayLinkedAccountId?: string | null;
  stripeConnectedAccountId?: string | null;
  payoutsEnabled?: boolean;
  iban?: string | null;
  swiftCode?: string | null;
  bankCountry?: string | null;
  payoutCurrency?: string;
  kycStatus?: string;
  walletBalanceMinor?: string;
  pendingEscrowMinor?: string;
  payoutSchedule: 'daily' | 'weekly' | 'monthly' | string;
  isVerified: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface VendorPayoutSettlementItem {
  id: string;
  bookingReference: string;
  status: string;
  priceSnapshotMinor: number;
  currency: string;
  confirmedAt?: string | null;
  completedAt?: string | null;
  updatedAt?: string;
  business?: { id: string; businessName: string } | null;
  service?: { id: string; serviceName: string } | null;
}

export interface VendorPayoutsResponse {
  vendorAccountId?:string;
  regionCode?:string;
  payoutAccount: VendorPayoutAccount | null;
  summary: {
    currency: string|null;
    completedEarningsMinor: number|null;
    completedCount: number;
    reservationValuesByCurrency?:Record<'completed'|'upcoming'|'month',Array<{currency:string|null;currencyExponent:number|null;amountMinor:number|null;count:number}>>;
    reservationValueBasis?:string;
    balanceEvidence?:string;
    providerVerificationStatus?:string;
    financialOperationsStatus?:string;
    upcomingConfirmedMinor: number|null;
    upcomingCount: number;
    monthEarningsMinor: number|null;
    walletBalanceMinor?: string|null;
    pendingEscrowMinor?: string|null;
  };
  recentSettlements: VendorPayoutSettlementItem[];
}

export interface ServiceAvailabilityOverride {
  id: string;
  businessId: string;
  serviceId?: string | null;
  startDate: string;
  endDate: string;
  isBlocked: boolean;
  priceOverrideMinor?: number | null;
  unitsAvailableOverride?: number | null;
  note?: string | null;
  service?: {
    id: string;
    serviceName: string;
    serviceType?: string;
    basePriceMinor?: number;
  } | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface VerificationDocumentInput {
  documentType: string;
  documentUrl: string;
  issuedAt?: string;
  expiresAt: string;
}

export interface RegionLaunchConfig {
  regionCode: string;
  countryCodes: string[];
  displayName: string;
  defaultCurrency: string;
  dbShardUrlEnvKey: string;
  isActive: boolean;
  readOnlyMode: boolean;
  marketplaceEnabled: boolean;
  checkoutEnabled: boolean;
  updatedAt?: string;
}

export interface PlatformFlags {
  adsEnabled: boolean;
  marketplaceEnabled: boolean;
  vendorRegistrationEnabled?: boolean;
  vendorContactVerificationChannel?: 'email' | 'sms';
  regions?: Record<
    string,
    {
      isActive: boolean;
      readOnlyMode: boolean;
      marketplaceEnabled: boolean;
      checkoutEnabled: boolean;
      defaultCurrency: string;
    }
  >;
  updatedAt?: string;
}


export type CanonicalBusinessLifecycle =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'changes_requested'
  | 'approved'
  | 'live'
  | 'suspended'
  | 'closed';

export interface UnifiedBusinessLifecycleState {
  stage: CanonicalBusinessLifecycle;
  label: string;
  description: string;
  tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger';
  isPubliclyVisible: boolean;
  canSubmitForReview: boolean;
  isLiveOrApproved: boolean;
}

export interface SetupChecklistStep {
  key:
    | 'account_verified'
    | 'business_profile'
    | 'documents'
    | 'services'
    | 'payout_details'
    | 'submitted';
  title: string;
  description: string;
  status: 'done' | 'action_required' | 'in_review' | 'optional';
  completed: boolean;
  href: string;
  ctaLabel: string;
  missingItems: string[];
}

export interface VendorSetupChecklistSummary {
  businessId: string;
  businessName: string;
  lifecycle: UnifiedBusinessLifecycleState;
  completedCount: number;
  totalCount: number;
  progressPercent: number;
  allPrerequisitesReady: boolean;
  canSubmitForReview: boolean;
  nextStep: SetupChecklistStep | null;
  steps: SetupChecklistStep[];
}

export interface PhoneOtpSendResponse {
  sent: boolean;
  phone: string;
  maskedPhone: string;
  channel: 'sms' | 'email';
  expiresInSeconds: number;
  devOtp?: string;
}

export interface PhoneOtpVerifyResponse {
  verified: boolean;
  phone: string;
  phoneVerifiedAt: string | null;
  channel?: 'email' | 'sms';
}

export interface AdminServiceQueueItem extends BusinessService {
  business?: {
    id: string;
    businessName: string;
    city: string;
    category: string;
    kycState?: string | null;
    verificationStatus?: string | null;
    vendorId: string;
  } | null;
}


export type VendorMemberRole = 'owner' | 'manager' | 'staff';

export interface BusinessMemberRecord {
  id: string;
  businessId: string;
  vendorAccountId?: string | null;
  mongoUserId?: string | null;
  email?: string | null;
  role: VendorMemberRole | string;
  permissions?: string[] | null;
  status: 'active' | 'invited' | 'suspended' | 'removed' | string;
  invitedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface BusinessTeamRoster {
  businessId: string;
  businessName: string;
  actorRole: VendorMemberRole;
  actorPermissions: string[];
  members: BusinessMemberRecord[];
}

export type SupportTicketStatus =
  | 'open'
  | 'in_progress'
  | 'awaiting_user'
  | 'resolved'
  | 'closed';

export type SupportTicketCategory =
  | 'kyc'
  | 'payout'
  | 'booking_dispute'
  | 'listing'
  | 'technical'
  | 'other';

export interface SupportTicketMessage {
  id: string;
  ticketId: string;
  senderType: 'vendor' | 'traveler' | 'admin' | 'system' | string;
  senderId: string;
  senderName?: string | null;
  body: string;
  isInternal?: boolean;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  regionCode?: string;
  ticketNumber: string;
  reporterType: 'vendor' | 'traveler' | string;
  reporterVendorId?: string | null;
  reporterUserId?: string | null;
  reporterEmail?: string | null;
  businessId?: string | null;
  bookingRequestId?: string | null;
  category: SupportTicketCategory | string;
  priority: 'low' | 'normal' | 'high' | 'urgent' | string;
  subject: string;
  description: string;
  status: SupportTicketStatus | string;
  assignedAdminId?: string | null;
  resolutionNote?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  messages?: SupportTicketMessage[];
  _count?: { messages?: number };
}

export interface VendorInvoice {
  id: string;
  paymentReceiptStatus?:string;
  regionCode?: string;
  invoiceNumber: string;
  vendorAccountId: string;
  payoutBatchId?: string | null;
  businessId?: string | null;
  grossAmountMinor: string;
  platformFeeMinor: string;
  taxMinor: string;
  netPayoutMinor: string;
  currency: string;
  gstin?: string | null;
  sacHsnCode: string;
  status: 'issued' | 'paid' | 'cancelled' | string;
  lineItemsJson?: Array<{
    description?: string;
    sacHsnCode?: string;
    grossMinor?: string;
    platformFeeMinor?: string;
    gst18Minor?: string;
    netPayoutMinor?: string;
  }>;
  issuedAt: string;
  payoutBatch?: {
    id: string;
    status: string;
    providerPayoutId?: string | null;
    processedAt?: string | null;
  } | null;
}

export interface AdminPayoutAccountRecord extends VendorPayoutAccount {
  vendorAccount?: {
    id: string;
    email: string;
    status: string;
    isVerified: boolean;
  } | null;
}

export interface AdminPayoutBatchRecord {
  id: string;
  receiptStatus?:string;
  regionCode?: string;
  vendorAccountId: string;
  payoutAccountId: string;
  totalAmountMinor: string;
  currency: string;
  status: 'PENDING' | 'PROCESSING' | 'PAID_OUT' | 'FAILED' | string;
  providerPayoutId?: string | null;
  entriesCount?: number;
  processedAt?: string | null;
  createdAt: string;
  vendorAccount?: { id: string; email: string } | null;
  payoutAccount?: {
    id: string;
    accountHolderName?: string | null;
    upiId?: string | null;
    bankName?: string | null;
    accountNumberLast4?: string | null;
    kycStatus?: string;
  } | null;
  invoices?: Array<{ id: string; invoiceNumber: string; status: string; paymentReceiptStatus?:string }>;
}
