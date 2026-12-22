export type TripStatus = 'planning' | 'active' | 'completed' | 'archived';
export type TripRole = 'owner' | 'organizer' | 'editor' | 'admin' | 'member' | 'viewer';
export type TripVisibility = 'private' | 'shared' | 'public';
export type SplitMethod = 'equal' | 'percentage' | 'exact' | 'shares' | 'personal';

export interface IStop {
  _id: string;
  id?: string;
  name: string;
  city?: string;
  emoji?: string;
  country?: string;
  countryCode?: string;
  location?: {
    lat: number;
    lng: number;
    formattedAddress?: string;
  };
  currency?: string;
  currentExchangeRate?: number;
  rateLastUpdated?: string;
  budget?: number;
  budgetBase?: number;
  order?: number;
  startDate?: string;
  endDate?: string;
  notes?: string;
  coverImage?: string;
  totalSpentLocal?: number;
  totalSpentBase?: number;
  expenseCount?: number;
  clientOperationId?: string;
}

export interface ITripMember {
  id?: string;
  avatarUrl?: string;
  userId: string;
  displayName?: string;
  name?: string;
  email?: string;
  photoURL?: string;
  avatar?: string;
  role: TripRole;
  joinedAt: string;
  isActive?: boolean;
  totalPaidBase?: number;
  totalOwesBase?: number;
  upiId?: string;
}

export interface ITrip {
  _id: string;
  id?: string;
  title: string;
  name?: string;
  description?: string;
  destination?: string;
  country?: string;
  coverImage?: string;
  emoji?: string;
  startDate: string;
  endDate: string;
  status: TripStatus;
  visibility?: TripVisibility;
  baseCurrency: string;
  currency?: string;
  totalBudget?: number;
  budget?: number;
  createdBy?: string | { _id?: string; id?: string; displayName?: string };
  ownerId?: string;
  adminId?: string;
  members: ITripMember[];
  memberCount?: number;
  stops: IStop[];
  stopCount?: number;
  expenseCount?: number;
  hasFinancialHistory?: boolean;
  canDeletePermanent?: boolean;
  deleteBlockedReason?: string;
  totalSpentBase: number;
  spentBase?: number;
  inviteCode?: string | { code?: string; expiresAt?: string } | null;
  inviteCodeExpiresAt?: string;
  defaultSplitMethod?: SplitMethod;
  allowAnyPayer?: boolean;
  allowOthersToArchiveTrip?: boolean;
  isArchived?: boolean;
  template?: 'quick' | 'domestic' | 'international';
  clonedFromBlueprintSlug?: string;
  plannedGroupSize?: number;
  planningSummary?: {
    plannedBudget: number;
    planningProgressOverall: number;
  };
  pendingJoinRequestsCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface TripStats {
  activeTripsCount: number;
  totalSpentBase: number;
  totalCountries: number;
  totalTravelers: number;
}

export interface TripSummary {
  tripId: string;
  totalSpent: number;
  currency: string;
  budgetHealth: 'HEALTHY' | 'WARNING' | 'EXCEEDED';
  budgetPercentage: number;
  userBalance: number;
  memberCount: number;
  expenseCount: number;
}
