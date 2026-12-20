import type { ITrip } from './trip.types';
import type { ITravelPlan } from './travelPlan.types';
import type { IExpense } from './expense.types';

export type BlueprintRegionCode = 'IN' | 'US' | 'EU' | 'SEA';
export type BlueprintBudgetTier = 'BUDGET' | 'STANDARD' | 'LUXURY';
export type BlueprintVisibility = 'PRIVATE_LINK' | 'PUBLIC_COMMUNITY';
export type BlueprintStatus = 'ACTIVE' | 'UNLISTED' | 'REMOVED';
export type BlueprintStopCategory =
  | 'STAY'
  | 'TRANSPORT'
  | 'ACTIVITY'
  | 'DINING'
  | 'SIGHTSEEING';
export type BlueprintTimeWindow =
  | 'MORNING'
  | 'AFTERNOON'
  | 'EVENING'
  | 'NIGHT'
  | 'FULL_DAY';
export type BlueprintCostBasis = 'PER_PERSON' | 'PER_GROUP' | 'PER_NIGHT';
export type BlueprintSchedulingMode =
  | 'DATE_RANGE'
  | 'ROUTE_DISPATCH'
  | 'TIME_SLOT';

export interface BlueprintCreatorSnapshot {
  displayName: string;
  avatarUrl?: string;
  publishedCount: number;
}

export interface BlueprintVendorRef {
  isWakeruPartner: boolean;
  businessId?: string;
  serviceId?: string;
  businessNameSnapshot?: string;
  serviceTitleSnapshot?: string;
  schedulingMode?: BlueprintSchedulingMode;
  currentPriceMinor?: number;
  currency?: string;
  ratingAvg?: number;
  reviewCount?: number;
  coverImage?: string;
  liveStatus?: 'AVAILABLE' | 'UNAVAILABLE_OR_PAUSED';
}

export interface BlueprintStopLocation {
  name: string;
  address?: string;
  lat?: number;
  lng?: number;
}

export interface BlueprintStop {
  stopOrder: number;
  title: string;
  category: BlueprintStopCategory;
  timeWindow: BlueprintTimeWindow;
  startTimeLabel?: string;
  durationMinutes?: number;
  location: BlueprintStopLocation;
  creatorTip?: string;
  estimatedCostMinor: number;
  costBasis: BlueprintCostBasis;
  vendorRef?: BlueprintVendorRef;
}

export interface BlueprintDay {
  dayNumber: number;
  title: string;
  summary?: string;
  stops: BlueprintStop[];
}

export interface BlueprintBudgetBenchmark {
  category: string;
  label: string;
  estimatedMinor: number;
  costBasis: BlueprintCostBasis;
  notes?: string;
}

export interface CommunityBlueprint {
  _id?: string;
  slug: string;
  sourceTripId: string;
  creatorUserId: string;
  creatorSnapshot: BlueprintCreatorSnapshot;
  regionCode: BlueprintRegionCode;
  destinationCity: string;
  destinationState?: string;
  destinationCountry: string;
  title: string;
  summary: string;
  coverPhotoUrl?: string;
  durationDays: number;
  recommendedGroupSize: number;
  budgetTier: BlueprintBudgetTier;
  currency: string;
  estimatedTotalMinor: number;
  estimatedPerPersonMinor: number;
  tags: string[];
  visibility: BlueprintVisibility;
  status: BlueprintStatus;
  cloneCount: number;
  saveCount: number;
  hasWakeruVendors: boolean;
  days?: BlueprintDay[];
  budgetBenchmarks?: BlueprintBudgetBenchmark[];
  dayCount?: number;
  stopCount?: number;
  partnerCount?: number;
  budgetBenchmarkCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CommunityFeedFilters {
  destination?: string;
  minDays?: number;
  maxDays?: number;
  budgetTier?: BlueprintBudgetTier;
  tag?: string;
  hasWakeruVendors?: boolean;
  q?: string;
  sort?: 'popular' | 'newest' | 'budget_asc' | 'budget_desc';
  page?: number;
  limit?: number;
  view?: 'summary' | 'full';
}

export interface PublishBlueprintInput {
  title?: string;
  summary?: string;
  visibility: BlueprintVisibility;
  tags?: string[];
  coverPhotoUrl?: string;
  creatorTipsByStopId?: Record<string, string>;
}

export interface CloneBlueprintInput {
  idempotencyKey?: string;
  previewId?: string;
  startDate: string;
  groupSize: number;
  tripTitle?: string;
  includeBudgetExpenses?: boolean;
  includeItinerary?: boolean;
  includeBudgetBenchmarks?: boolean;
  targetCurrency?: string;
}

export interface CloneBlueprintResponse {
  trip: ITrip;
  travelPlan: ITravelPlan;
  expenses: IExpense[];
  clonedFromBlueprintSlug: string;
  exchangeRateUsed: number;
}
