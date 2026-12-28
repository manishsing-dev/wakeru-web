export interface IChecklistItem {
  _id?: string;
  id?: string;
  item: string;
  checked: boolean;
  priority?: 'low' | 'medium' | 'high';
  dueDate?: string;
  assignedTo?: string;
  assignedToName?: string;
  category?: 'before-trip' | 'during-trip' | 'after-trip' | string;
}

export interface IContact {
  _id?: string;
  id?: string;
  type?: 'emergency' | 'insurance' | 'hotel' | 'embassy' | 'localEmergency';
  name: string;
  role?: string;
  phone: string;
  email?: string;
  address?: string;
  relation?: string;
  provider?: string;
  policyNo?: string;
  coverage?: string;
  country?: string;
  workingHours?: string;
  notes?: string;
  isPrimary?: boolean;
}

export type ItineraryActivityCategory =
  | 'sightseeing'
  | 'food'
  | 'stay'
  | 'transit'
  | 'activity'
  | 'shopping'
  | 'other';

export interface IItineraryVendorRef {
  isWakeruPartner?: boolean;
  businessId?: string;
  serviceId?: string;
  businessNameSnapshot?: string;
  serviceTitleSnapshot?: string;
  schedulingMode?: 'DATE_RANGE' | 'ROUTE_DISPATCH' | 'TIME_SLOT';
}

export interface IItineraryActivity {
  _id?: string;
  id?: string;
  time: string;
  activity: string;
  category?: ItineraryActivityCategory;
  location?: string;
  cost?: number;
  currency?: string;
  notes?: string;
  linkedBookingType?: 'stay' | 'flight' | 'transport';
  linkedBookingId?: string;
  linkedBookingStatus?: string;
  vendorRef?: IItineraryVendorRef;
}

export interface IItineraryDay {
  _id?: string;
  id?: string;
  dayNumber?: number;
  date?: string;
  day?: string;
  theme?: string;
  destination?: string;
  transport?: string;
  accommodation?: string;
  notes?: string;
  stopId?: string;
  location?: string;
  activities?: IItineraryActivity[];
  meals?: Record<string, string>;
  morning?: string;
  afternoon?: string;
  sunset?: string;
  morningActivity?: string;
  afternoonActivity?: string;
  sunsetActivity?: string;
  eveningActivity?: string;
  transitNotes?: string;
}

export interface IFlightDetail {
  _id?: string;
  type: 'departure' | 'return' | 'connecting';
  airline: string;
  flightNo: string;
  from: string;
  to: string;
  date: string;
  time: string;
  duration?: string;
  terminal?: string;
  gate?: string;
  bookingRef?: string;
  cost?: number;
  currency?: string;
  confirmationNo?: string;
  status?: 'confirmed' | 'pending' | 'cancelled';
}

export interface IAccommodationDetail {
  _id?: string;
  stopId?: string;
  hotelName: string;
  address: string;
  checkIn: string;
  checkOut: string;
  confirmationNo: string;
  contact: string;
  notes: string;
  cost?: number;
  currency?: string;
  amenities?: string[];
  rating?: number;
  status?: 'confirmed' | 'pending' | 'cancelled';
}

export interface ITransportDetail {
  _id?: string;
  type:
    | 'train'
    | 'bus'
    | 'taxi'
    | 'ferry'
    | 'cab'
    | 'car rental'
    | 'car-rental'
    | 'flight'
    | 'other';
  operator: string;
  pnr: string;
  from: string;
  to: string;
  date: string;
  time: string;
  duration?: string;
  bookingRef?: string;
  notes: string;
  cost?: number;
  currency?: string;
  status?: 'confirmed' | 'pending' | 'cancelled';
}

export interface IPackingItem {
  _id?: string;
  id?: string;
  name: string;
  checked: boolean;
  quantity?: number;
  priority?: 'essential' | 'recommended' | 'optional';
  category?: string;
  scope?: 'personal' | 'shared';
  ownerUserId?: string;
  isPrivate?: boolean;
  assignedTo?: string | null;
  assignedToName?: string;
}

export interface IPackingCategory {
  _id?: string;
  id?: string;
  category: string;
  icon?: string;
  items: IPackingItem[];
}

export interface IDocumentDetail {
  _id?: string;
  type:
    | 'passport'
    | 'visa'
    | 'insurance'
    | 'ticket'
    | 'reservation'
    | 'vaccination'
    | 'other';
  name: string;
  number?: string;
  documentNumber?: string;
  issueDate?: string;
  expiryDate?: string;
  issuingCountry?: string;
  fileUrl?: string;
  verified: boolean;
  isPrivate?: boolean;
  ownerUserId?: string;
  notes?: string;
}

export interface IBudgetOverview {
  total: number;
  spent: number;
  remaining?: number;
  currency: string;
  flights: number;
  accommodation: number;
  transport: number;
  food: number;
  activities: number;
  shopping: number;
  miscellaneous: number;
}

export interface IBudgetAnalysis {
  spendingPace?: import('@/lib/budgetSpendingPace').BudgetSpendingPace | null;
  overview: {
    totalBudget: number;
    totalEstimated: number;
    totalSpent: number;
    remaining: number;
    utilizationPercentage: number;
    currency: string;
  };
  categories: Record<
    'flights' | 'accommodation' | 'transport' | 'food' | 'activities' | 'shopping' | 'miscellaneous',
    { estimated: number; percentage: number }
  >;
  plannedCosts: {
    flights: number;
    accommodation: number;
    transport: number;
  };
  stopBreakdown: Array<{
    stopId: string;
    name: string;
    spent: number;
    spentLocal?: number;
    currency?: string;
    budget: number;
    percentage: number;
  }>;
  alerts: Array<{ type: 'critical' | 'warning' | 'info'; message: string }>;
}

export interface IActivationValidation {
  ready: boolean;
  issues: string[];
  warnings: string[];
}

export interface IPlanningProgressResponse {
  progress?: IPlanningProgress;
  overall?: number;
  checklist?: number;
  packing?: number;
  bookings?: number;
  documents?: number;
  tripStatus: string;
  daysUntilTrip: number | null;
  urgentItems: IChecklistItem[];
  expiringDocs: IDocumentDetail[];
  upcomingFlights: IFlightDetail[];
}

export interface ITripSummaryResponse {
  trip: {
    id: string;
    title: string;
    status: string;
    startDate?: string;
    endDate?: string;
    daysUntilTrip: number | null;
    memberCount: number;
    totalSpent: number;
  };
  plan: {
    progress: number;
    itineraryDays: number;
    checklistCompleted: number;
    checklistTotal: number;
    packingProgress: number;
    flightsBooked: number;
    accommodationsBooked: number;
    budgetUtilization: number;
  } | null;
}

export interface IPlanningProgress {
  overall: number;
  checklist: number;
  packing: number;
  bookings: number;
  documents: number;
}

export interface ITravelPlan {
  _id: string;
  version?: number;
  itineraryRevisionProtocol?: string;
  tripId: string;
  tripStatus?: 'planning' | 'active' | 'completed' | 'cancelled';
  tripDaysUntil?: number;
  groupSize?: number;
  purpose?: string;
  travelStyle?: 'budget' | 'comfort' | 'luxury' | 'backpacking' | 'business';
  budgetOverview?: IBudgetOverview;
  /** Server computed readiness with current requester-scoped personal and shared packing. */
  packingScopeVersion?: 1;
  planningProgress?: IPlanningProgress;
  checklist?: IChecklistItem[];
  itinerary: IItineraryDay[];
  flightDetails?: IFlightDetail[];
  accommodationDetails?: IAccommodationDetail[];
  transportDetails?: ITransportDetail[];
  packingList: IPackingCategory[] | IPackingItem[];
  documents?: IDocumentDetail[];
  importantContacts?: IContact[];
  emergencyContacts?: IContact[];
  notes?: string;
  aiAssistantNotes?: string;
  travelGoals?: string[];
  createdAt?: string;
  updatedAt: string;
}
