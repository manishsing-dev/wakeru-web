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
  },
  trips: {
    all: ['trips'] as const,
    list: (filters?: Record<string, unknown>) =>
      filters && Object.keys(filters).length > 0
        ? (['trips', 'list', filters] as const)
        : (['trips', 'list'] as const),
    latest: ['trips', 'latest'] as const,
    detail: (tripId: string) => ['trips', 'detail', tripId] as const,
    summary: (tripId: string) => ['trips', 'summary', tripId] as const,
    story: (tripId: string) => ['trips', 'story', tripId] as const,
    members: (tripId: string) => ['trips', 'members', tripId] as const,
    templates: ['trips', 'templates'] as const,
  },
  expenses: {
    all: ['expenses'] as const,
    byStop: (stopId: string, filters?: Record<string, unknown>) =>
      filters && Object.keys(filters).length > 0
        ? (['expenses', 'stop', stopId, filters] as const)
        : (['expenses', 'stop', stopId] as const),
    byTrip: (tripId: string, filters?: Record<string, unknown>) =>
      filters && Object.keys(filters).length > 0
        ? (['expenses', 'trip', tripId, filters] as const)
        : (['expenses', 'trip', tripId] as const),
    mine: (filters?: Record<string, unknown>) =>
      filters && Object.keys(filters).length > 0
        ? (['expenses', 'mine', filters] as const)
        : (['expenses', 'mine'] as const),
    detail: (expenseId: string) => ['expenses', 'detail', expenseId] as const,
  },
  settlements: {
    detail: (tripId: string) => ['settlements', tripId] as const,
    summary: (tripId: string) => ['settlements', 'summary', tripId] as const,
    history: (tripId: string) => ['settlements', 'history', tripId] as const,
    mine: ['settlements', 'mine'] as const,
  },
  notifications: {
    all: (filters?: Record<string, unknown>) =>
      ['notifications', 'list', filters] as const,
    unreadCount: ['notifications', 'unreadCount'] as const,
    stats: ['notifications', 'stats'] as const,
  },
  reminders: {
    all: ['reminders'] as const,
    list: (filters?: Record<string, unknown>) =>
      ['reminders', 'list', filters] as const,
    incoming: ['reminders', 'incoming'] as const,
    byTrip: (tripId: string) => ['reminders', 'trip', tripId] as const,
  },
  receipts: {
    all: (filters?: Record<string, unknown>) => ['receipts', 'list', filters] as const,
    byTrip: (tripId: string) => ['receipts', 'trip', tripId] as const,
    detail: (receiptId: string) => ['receipts', 'detail', receiptId] as const,
  },
  invitations: {
    all: ['invitations'] as const,
    pending: ['invitations', 'pending'] as const,
    sent: ['invitations', 'sent'] as const,
  },
  finance: {
    overview: (month?: string) =>
      ['finance', 'overview', month ?? 'current'] as const,
    dashboard: (month?: string) =>
      ['finance', 'dashboard', month ?? 'current'] as const,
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
      ['local', 'traveler', 'booking', id] as const,
    travelerReservationDetail: (id: string) =>
      ['local', 'traveler', 'reservation', id] as const,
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
    serviceTypes: (category: string) =>
      ['local', 'services', 'types', category] as const,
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
    categoryConfig: (slug: string) =>
      ['masterAdmin', 'categoryConfig', slug] as const,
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
    connections: ['mcp', 'connections'] as const,
    connectionDetail: (grantId: string) => ['mcp', 'connection', grantId] as const,
    auditLogs: (params?: Record<string, unknown>) => ['mcp', 'auditLogs', params ?? {}] as const,
  },
  seasonalThemes: {
    all: ['seasonalThemes'] as const,
    publicLanding: ['seasonalThemes', 'publicLanding'] as const,
    dashboard: ['seasonalThemes', 'dashboard'] as const,
    adminCatalog: ['seasonalThemes', 'adminCatalog'] as const,
  },
} as const;
