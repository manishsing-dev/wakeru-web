import { getActiveQueryScope } from '../lib/queryScope.ts';

function scoped<T extends readonly unknown[]>(...parts: T) {
  return [...parts, getActiveQueryScope()] as const;
}

export const queryKeys = {
  auth: {
    profile: ['auth', 'profile'] as const,
    sessions: ['auth', 'sessions'] as const,
    twoFactorStatus: ['auth', '2fa-status'] as const,
  },
  users: {
    all: ['users'] as const,
    stats: ['users', 'stats'] as const,
    publicProfile: (userId: string) => ['users', 'publicProfile', userId] as const,
    profile: ['users', 'profile'] as const,
    consent: () => scoped('users', 'consent'),
  },
  trips: {
    all: ['trips'] as const,
    list: (filters?: Record<string, unknown>) =>
      filters && Object.keys(filters).length > 0
        ? scoped('trips', 'list', filters)
        : scoped('trips', 'list'),
    latest: ['trips', 'latest'] as const,
    detail: (tripId: string) => scoped('trips', 'detail', tripId),
    summary: (tripId: string) => scoped('trips', 'summary', tripId),
    spendReconciliation: (tripId: string) => scoped('trips', 'spend-reconciliation', tripId),
    story: (tripId: string) => scoped('trips', 'story', tripId),
    members: (tripId: string) => scoped('trips', 'members', tripId),
    joinRequests: (tripId: string) => scoped('trips', 'join-requests', tripId),
    adminJoinRequests: () => scoped('admin-join-requests'),
    templates: ['trips', 'templates'] as const,
  },
  expenses: {
    all: ['expenses'] as const,
    byStop: (stopId: string, filters?: Record<string, unknown>) =>
      filters && Object.keys(filters).length > 0
        ? scoped('expenses', 'stop', stopId, filters)
        : scoped('expenses', 'stop', stopId),
    byTrip: (tripId: string, filters?: Record<string, unknown>) =>
      filters && Object.keys(filters).length > 0
        ? scoped('expenses', 'trip', tripId, filters)
        : scoped('expenses', 'trip', tripId),
    byTripAnalytics: (tripId: string) =>
      scoped('expenses', 'trip', tripId, 'analytics'),
    mine: (filters?: Record<string, unknown>) =>
      filters && Object.keys(filters).length > 0
        ? scoped('expenses', 'mine', filters)
        : scoped('expenses', 'mine'),
    detail: (expenseId: string) => scoped('expenses', 'detail', expenseId),
    corrections: (expenseId: string) => scoped('expenses', 'corrections', expenseId),
  },
  settlements: {
    detail: (tripId: string) => scoped('settlements', tripId),
    summary: (tripId: string) => scoped('settlements', 'summary', tripId),
    history: (tripId: string) => scoped('settlements', 'history', tripId),
    mine: ['settlements', 'mine'] as const,
  },
  ledger: {
    all: ['ledger'] as const,
    balances: (tripId?: string) => scoped('ledger', 'balances', tripId ?? 'all'),
    breakdown: () => scoped('ledger', 'breakdown'),
  },
  notifications: {
    all: (filters?: Record<string, unknown>) =>
      scoped('notifications', 'list', filters),
    unreadCount: ['notifications', 'unreadCount'] as const,
    stats: ['notifications', 'stats'] as const,
  },
  reminders: {
    all: ['reminders'] as const,
    list: (filters?: Record<string, unknown>) =>
      scoped('reminders', 'list', filters),
    incoming: ['reminders', 'incoming'] as const,
    byTrip: (tripId: string) => scoped('reminders', 'trip', tripId),
  },
  receipts: {
    all: (filters?: Record<string, unknown>) => scoped('receipts', 'list', filters),
    byTrip: (tripId: string) => scoped('receipts', 'trip', tripId),
    detail: (receiptId: string) => scoped('receipts', 'detail', receiptId),
  },
  invitations: {
    all: ['invitations'] as const,
    pending: ['invitations', 'pending'] as const,
    sent: ['invitations', 'sent'] as const,
    detail: (invitationId: string) => scoped('invitations', 'detail', invitationId),
  },
  finance: {
    overview: (month?: string) =>
      scoped('finance', 'overview', month ?? 'current'),
    dashboard: (month?: string) =>
      scoped('finance', 'dashboard', month ?? 'current'),
  },
  local: {
    all: ['local'] as const,
    nearby: (params?: Record<string, unknown>) => ['local', 'nearby', params] as const,
    destination: (params?: Record<string, unknown>) => ['local', 'destination', params] as const,
    compare: (ids: string) => ['local', 'compare', ids] as const,
    business: (id: string) => ['local', 'business', id] as const,
    services: (businessId: string) => ['local', 'business', businessId, 'services'] as const,
    offers: (businessId: string) => ['local', 'business', businessId, 'offers'] as const,
    reviews: (businessId: string) => ['local', 'business', businessId, 'reviews'] as const,
    reviewsSummary: (businessId: string) =>
      ['local', 'business', businessId, 'reviewsSummary'] as const,
    travelerBookings: ['local', 'traveler', 'bookings'] as const,
    travelerBookingDetail: (id: string) =>
      scoped('local', 'traveler', 'booking', id),
    travelerReservationDetail: (id: string) =>
      scoped('local', 'traveler', 'reservation', id),
    eligibleCampaigns: (params?: Record<string, unknown>) =>
      ['local', 'campaigns', 'eligible', params] as const,
    masterBootstrap: (region?: string) =>
      ['local', 'master', 'bootstrap', region || 'IN'] as const,
    discoverFilters: (region?: string) =>
      ['local', 'master', 'discover-filters', region || 'IN'] as const,
    geoCountries: ['local', 'master', 'geo', 'countries'] as const,
    geoStates: (iso2: string) =>
      ['local', 'master', 'geo', 'states', iso2.toUpperCase()] as const,
    geoCities: (iso2: string, stateCode: string) =>
      ['local', 'master', 'geo', 'cities', iso2.toUpperCase(), stateCode.toUpperCase()] as const,
    fxRates: (base = 'INR') =>
      ['local', 'master', 'fx-rates', base.toUpperCase()] as const,
    masterCategories: ['local', 'master', 'categories'] as const,
    masterAmenities: (category?: string) =>
      ['local', 'master', 'amenities', category] as const,
    masterDestinations: ['local', 'master', 'destinations'] as const,
    blueprints: ['local', 'master', 'blueprints'] as const,
    blueprint: (slug: string) => ['local', 'master', 'blueprint', slug] as const,
    organization: (slug: string) => ['local', 'org', slug] as const,
    serviceTimeSlots: (serviceId: string) =>
      ['local', 'services', serviceId, 'time-slots'] as const,
    serviceTypes: (category: string, region?: string) =>
      ['local', 'services', 'types', category, region || 'IN'] as const,
    serviceCatalog: (category: string, serviceType?: string, region?: string) =>
      ['local', 'services', 'catalog', category || 'all', serviceType || 'all', region || 'IN'] as const,
    vendorProfile: ['local', 'vendor', 'me'] as const,
    vendorOrganization: ['local', 'vendor', 'organization'] as const,
    vendorWallet: ['local', 'vendor', 'wallet'] as const,
    vendorLedger: (page?: number) => ['local', 'vendor', 'ledger', page] as const,
    vendorGstStatements: ['local', 'vendor', 'gst-statements'] as const,
    vendorBusinesses: ['local', 'vendor', 'businesses'] as const,
    vendorBusinessesSummary: (filters?: Record<string, unknown>) =>
      ['local', 'vendor', 'businesses', 'summary', filters ?? {}] as const,
    vendorDashboardSummary: ['local', 'vendor', 'dashboard', 'summary'] as const,
    vendorBusiness: (id: string) => ['local', 'vendor', 'business', id] as const,
    vendorOverview: (id: string) =>
      ['local', 'vendor', 'business', id, 'overview'] as const,
    vendorCompleteness: (id: string) =>
      ['local', 'vendor', 'business', id, 'completeness'] as const,
    vendorSetupChecklist: (id: string) =>
      ['local', 'vendor', 'business', id, 'setup-checklist'] as const,
    vendorMedia: (businessId: string) =>
      ['local', 'vendor', 'business', businessId, 'media'] as const,
    vendorOffers: (businessId: string) =>
      ['local', 'vendor', 'business', businessId, 'offers'] as const,
    vendorServices: (businessId: string) =>
      ['local', 'vendor', 'business', businessId, 'services'] as const,
    vendorLeads: (businessId: string) =>
      ['local', 'vendor', 'business', businessId, 'leads'] as const,
    vendorBookings: (businessId: string) =>
      ['local', 'vendor', 'business', businessId, 'bookings'] as const,
    vendorReservations: (businessId: string) =>
      ['local', 'vendor', 'business', businessId, 'reservations'] as const,
    vendorReviews: (businessId: string) =>
      ['local', 'vendor', 'business', businessId, 'reviews'] as const,
    vendorCampaigns: (businessId: string) =>
      ['local', 'vendor', 'business', businessId, 'campaigns'] as const,
    vendorAnalytics: (businessId: string, timeframe?: string) =>
      ['local', 'vendor', 'business', businessId, 'analytics', timeframe] as const,
    vendorMembers: (businessId: string) =>
      ['local', 'vendor', 'business', businessId, 'members'] as const,
    vendorInvoices: ['local', 'vendor', 'invoices'] as const,
    vendorSupportTickets: (filters?: Record<string, unknown>) =>
      ['local', 'vendor', 'support-tickets', filters ?? {}] as const,
    vendorSupportTicketDetail: (id: string) =>
      ['local', 'vendor', 'support-ticket', id] as const,
    adminOverview: ['local', 'admin', 'overview'] as const,
    adminPayoutAccounts: (filters?: Record<string, unknown>) =>
      ['local', 'admin', 'payout-accounts', filters ?? {}] as const,
    adminPayoutBatches: (filters?: Record<string, unknown>) =>
      ['local', 'admin', 'payout-batches', filters ?? {}] as const,
    adminSupportTickets: (filters?: Record<string, unknown>) =>
      ['local', 'admin', 'support-tickets', filters ?? {}] as const,
    adminSupportTicketDetail: (id: string) =>
      ['local', 'admin', 'support-ticket', id] as const,
    adminBusinesses: (page?: number, filters?: Record<string, unknown>) =>
      ['local', 'admin', 'businesses', page, filters ?? {}] as const,
    adminBusiness: (id: string) => ['local', 'admin', 'business', id] as const,
    adminBusinessSection: (id: string, section: string, page?: number) =>
      ['local', 'admin', 'business', id, 'section', section, page ?? 1] as const,
    adminMediaQueue: (filters?: Record<string, unknown>) =>
      ['local', 'admin', 'media', filters ?? {}] as const,
    adminServicesQueue: (filters?: Record<string, unknown>) =>
      ['local', 'admin', 'services', filters ?? {}] as const,
    adminReviewReports: (filters?: Record<string, unknown>) =>
      ['local', 'admin', 'review-reports', filters ?? {}] as const,
    adminVendors: (page?: number, filters?: Record<string, unknown>) =>
      ['local', 'admin', 'vendors', page, filters ?? {}] as const,
    adminBookingQueue: (filters?: Record<string, unknown>) =>
      ['local', 'admin', 'booking-queue', filters ?? {}] as const,
    adminBookingDetail: (id: string) =>
      ['local', 'admin', 'booking-detail', id] as const,
    adminReservations: (filters?: Record<string, unknown>) =>
      ['local', 'admin', 'reservations', filters ?? {}] as const,
    adminReservationDetail: (id: string) =>
      ['local', 'admin', 'reservation-detail', id] as const,
    adminCampaigns: (filters?: Record<string, unknown>) =>
      ['local', 'admin', 'campaigns', filters ?? {}] as const,
    adminAuditLogs: (page?: number, filters?: Record<string, unknown>) =>
      ['local', 'admin', 'audit-logs', page, filters ?? {}] as const,
    adminDemandInsights: (city?: string) =>
      ['local', 'admin', 'demand-insights', city ?? 'all'] as const,
  },
  community: {
    all: ['community'] as const,
    list: (filters?: Record<string, unknown>) =>
      filters && Object.keys(filters).length > 0
        ? (['community', 'list', filters] as const)
        : (['community', 'list'] as const),
    mine: ['community', 'mine'] as const,
    detail: (slug: string) => ['community', 'detail', slug] as const,
  },
  dashboard: {
    all: ['dashboard'] as const,
    full: (filters?: Record<string, unknown>) => scoped('dashboard', filters),
    summary: (filters?: Record<string, unknown>) =>
      scoped('dashboard', 'summary', filters),
    balances: (filters?: Record<string, unknown>) =>
      scoped('dashboard', 'balances', filters),
    trips: (filters?: Record<string, unknown>) =>
      scoped('dashboard', 'trips', filters),
    analytics: (filters?: Record<string, unknown>) =>
      scoped('dashboard', 'analytics', filters),
    actions: (filters?: Record<string, unknown>) =>
      scoped('dashboard', 'actions', filters),
  },
  insights: {
    all: ['insights'] as const,
    trip: (tripId: string) => ['trip-insights', tripId] as const,
    tripCompare: (tripId: string) => ['insights', 'trip-compare', tripId] as const,
    groupCompare: (tripId: string) => ['insights', 'group-compare', tripId] as const,
    trends: ['insights', 'trends'] as const,
    quickStats: ['insights', 'quick-stats'] as const,
  },
  masterAdmin: {
    all: ['masterAdmin'] as const,
    stats: ['masterAdmin', 'stats'] as const,
    items: (filters?: Record<string, unknown>) =>
      ['masterAdmin', 'items', filters ?? {}] as const,
    itemDetail: (id: string) =>
      ['masterAdmin', 'item', id] as const,
    categoryConfig: (slug: string, region?: string) =>
      (region
        ? (['masterAdmin', 'categoryConfig', slug, region] as const)
        : (['masterAdmin', 'categoryConfig', slug] as const)),
  },
  regions: {
    all: ['regions'] as const,
    config: ['regions', 'config'] as const,
  },
  devLogs: {
    all: ['devLogs'] as const,
    list: (params?: Record<string, unknown>) =>
      ['devLogs', 'list', params ?? {}] as const,
  },
  mcp: {
    all: ['mcp'] as const,
    connections: () => scoped('mcp', 'connections'),
    connectionDetail: (grantId: string) => scoped('mcp', 'connection', grantId),
    auditLogs: (params?: Record<string, unknown>) => scoped('mcp', 'auditLogs', params ?? {}),
  },
  seasonalThemes: {
    all: ['seasonalThemes'] as const,
    publicLanding: ['seasonalThemes', 'publicLanding'] as const,
    dashboard: ['seasonalThemes', 'dashboard'] as const,
    adminCatalog: ['seasonalThemes', 'adminCatalog'] as const,
  },
} as const;
