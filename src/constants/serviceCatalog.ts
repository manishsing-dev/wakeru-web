// src/constants/serviceCatalog.ts

export interface ServiceTypeOption {
  label: string;
  value: string;
  defaultUnit: string;
}

export const SERVICE_TYPE_OPTIONS: ServiceTypeOption[] = [
  { label: 'Room / Stay', value: 'room', defaultUnit: 'per night' },
  { label: 'Dining / Table', value: 'table', defaultUnit: 'per person' },
  { label: 'Dish / Item', value: 'menu_item', defaultUnit: 'per plate' },
  { label: 'Package', value: 'package', defaultUnit: 'per person' },
  { label: 'Activity', value: 'activity', defaultUnit: 'per person' },
  { label: 'Tour', value: 'tour', defaultUnit: 'per person' },
  { label: 'Rental Vehicle', value: 'rental_unit', defaultUnit: 'per day' },
  { label: 'Other', value: 'other', defaultUnit: 'per item' },
];

const CATEGORY_TO_SERVICE_TYPE_VALUES: Record<string, string[]> = {
  hotel: ['room', 'package', 'activity', 'other'],
  resort: ['room', 'package', 'activity', 'tour', 'other'],
  homestay: ['room', 'package', 'activity', 'other'],
  hostel: ['room', 'package', 'other'],
  stay: ['room', 'package', 'other'],
  restaurant: ['table', 'menu_item', 'package', 'other'],
  cafe: ['table', 'menu_item', 'package', 'other'],
  bakery: ['menu_item', 'package', 'other'],
  dining: ['table', 'menu_item', 'package', 'other'],
  cab: ['rental_unit', 'tour', 'package', 'other'],
  taxi: ['rental_unit', 'tour', 'package', 'other'],
  bike_rental: ['rental_unit', 'package', 'other'],
  car_rental: ['rental_unit', 'package', 'other'],
  rental: ['rental_unit', 'package', 'other'],
  transport: ['rental_unit', 'tour', 'package', 'other'],
  tour_guide: ['tour', 'activity', 'package', 'other'],
  tour_operator: ['tour', 'activity', 'package', 'other'],
  activity_provider: ['activity', 'tour', 'package', 'other'],
  activity: ['activity', 'tour', 'package', 'other'],
  attraction: ['activity', 'tour', 'package', 'other'],
  photographer: ['package', 'activity', 'other'],
  travel_agent: ['package', 'tour', 'other'],
  shop: ['package', 'other'],
};

const CATEGORY_LABEL_OVERRIDES: Record<
  string,
  Partial<Record<string, Partial<ServiceTypeOption>>>
> = {
  cab: {
    rental_unit: { label: 'Cab / Ride', defaultUnit: 'per trip' },
    tour: { label: 'Outstation / Transfer', defaultUnit: 'per trip' },
    package: { label: 'Hourly Package', defaultUnit: 'per package' },
  },
  taxi: {
    rental_unit: { label: 'Taxi / Ride', defaultUnit: 'per trip' },
    tour: { label: 'Airport / City Transfer', defaultUnit: 'per trip' },
    package: { label: 'Full-Day Cab Package', defaultUnit: 'per day' },
  },
  resort: {
    package: { label: 'Stay Package', defaultUnit: 'per night' },
    activity: { label: 'Resort Activity', defaultUnit: 'per person' },
  },
  hotel: {
    package: { label: 'Stay Package', defaultUnit: 'per night' },
  },
  homestay: {
    package: { label: 'Entire Home Package', defaultUnit: 'per night' },
  },
};

export function isDiningBusinessCategory(category?: string): boolean {
  const cat = String(category || '')
    .trim()
    .toLowerCase();
  return ['restaurant', 'cafe', 'bakery', 'dining'].includes(cat);
}

export function getServiceTypeOptionsForCategory(
  category?: string,
  backendTypeValues?: string[],
): ServiceTypeOption[] {
  const cat = String(category || '')
    .trim()
    .toLowerCase();
  const baseValues =
    Array.isArray(backendTypeValues) && backendTypeValues.length > 0
      ? backendTypeValues
      : CATEGORY_TO_SERVICE_TYPE_VALUES[cat] ||
        SERVICE_TYPE_OPTIONS.map(o => o.value);

  const overrides = CATEGORY_LABEL_OVERRIDES[cat] || {};
  const mapped: ServiceTypeOption[] = [];

  for (const val of baseValues) {
    const base = SERVICE_TYPE_OPTIONS.find(o => o.value === val);
    if (!base) continue;
    mapped.push({ ...base, ...(overrides[val] || {}) });
  }

  return mapped.length > 0 ? mapped : SERVICE_TYPE_OPTIONS;
}

export interface MasterUnitOption {
  slug: string;
  name: string;
  description: string;
  serviceTypes: string[];
  categories?: string[];
}

export const MASTER_PRICE_UNITS: MasterUnitOption[] = [
  {
    slug: 'per_night',
    name: 'per night',
    description: 'Overnight stay rate',
    serviceTypes: ['room', 'package'],
    categories: ['hotel', 'resort', 'homestay', 'hostel', 'stay'],
  },
  {
    slug: 'per_stay',
    name: 'per stay',
    description: 'Flat entire-stay rate',
    serviceTypes: ['room', 'package'],
    categories: ['hotel', 'resort', 'homestay', 'hostel', 'stay'],
  },
  {
    slug: 'per_bed',
    name: 'per bed',
    description: 'Individual bunk or bed rate',
    serviceTypes: ['room'],
    categories: ['hostel', 'homestay', 'stay'],
  },
  {
    slug: 'per_hour',
    name: 'per hour',
    description: 'Hourly booking rate',
    serviceTypes: [
      'room',
      'rental_unit',
      'activity',
      'tour',
      'package',
      'other',
    ],
  },
  {
    slug: 'per_day',
    name: 'per day',
    description: 'Full-day access or rental rate',
    serviceTypes: [
      'room',
      'rental_unit',
      'tour',
      'activity',
      'package',
      'other',
    ],
  },
  {
    slug: 'per_week',
    name: 'per week',
    description: 'Weekly stay or rental rate',
    serviceTypes: ['room', 'rental_unit', 'package'],
  },
  {
    slug: 'per_month',
    name: 'per month',
    description: 'Monthly lease or rental rate',
    serviceTypes: ['room', 'rental_unit', 'package'],
  },
  {
    slug: 'per_person',
    name: 'per person',
    description: 'Per-guest pricing',
    serviceTypes: ['table', 'package', 'activity', 'tour', 'other'],
  },
  {
    slug: 'per_table',
    name: 'per table',
    description: 'Reserved dining table rate',
    serviceTypes: ['table', 'package'],
    categories: ['restaurant', 'cafe', 'dining'],
  },
  {
    slug: 'per_plate',
    name: 'per plate',
    description: 'Individual dish / plate rate',
    serviceTypes: ['menu_item'],
    categories: ['restaurant', 'cafe', 'bakery', 'dining'],
  },
  {
    slug: 'per_serving',
    name: 'per serving',
    description: 'Single portion / serving',
    serviceTypes: ['menu_item', 'table'],
    categories: ['restaurant', 'cafe', 'bakery', 'dining'],
  },
  {
    slug: 'per_meal',
    name: 'per meal',
    description: 'Fixed meal plan rate',
    serviceTypes: ['table', 'menu_item', 'package'],
    categories: ['restaurant', 'cafe', 'dining', 'hotel', 'resort'],
  },
  {
    slug: 'per_box',
    name: 'per box',
    description: 'Packaged food or gift box',
    serviceTypes: ['menu_item', 'package', 'other'],
  },
  {
    slug: 'per_trip',
    name: 'per trip',
    description: 'Point-to-point ride or transfer',
    serviceTypes: ['rental_unit', 'tour', 'package'],
    categories: ['cab', 'taxi', 'transport', 'tour_operator', 'travel_agent'],
  },
  {
    slug: 'per_km',
    name: 'per km',
    description: 'Distance-based fare rate',
    serviceTypes: ['rental_unit'],
    categories: ['cab', 'taxi', 'transport', 'car_rental'],
  },
  {
    slug: 'per_vehicle',
    name: 'per vehicle',
    description: 'Entire vehicle charter rate',
    serviceTypes: ['rental_unit', 'tour', 'package'],
  },
  {
    slug: 'per_group',
    name: 'per group',
    description: 'Private group package rate',
    serviceTypes: ['tour', 'activity', 'package'],
  },
  {
    slug: 'per_ticket',
    name: 'per ticket',
    description: 'Entry ticket or pass',
    serviceTypes: ['tour', 'activity', 'other'],
  },
  {
    slug: 'per_pass',
    name: 'per pass',
    description: 'Day / multi-attraction pass',
    serviceTypes: ['tour', 'activity', 'package'],
  },
  {
    slug: 'per_session',
    name: 'per session',
    description: 'Fixed-duration session or shoot',
    serviceTypes: ['activity', 'package', 'other'],
  },
  {
    slug: 'per_event',
    name: 'per event',
    description: 'Full-event coverage or booking',
    serviceTypes: ['package', 'other'],
  },
  {
    slug: 'per_package',
    name: 'per package',
    description: 'Bundled package rate',
    serviceTypes: ['package', 'tour', 'other'],
  },
  {
    slug: 'per_item',
    name: 'per item',
    description: 'Standard per-item unit',
    serviceTypes: ['menu_item', 'package', 'other'],
  },
  {
    slug: 'per_piece',
    name: 'per piece',
    description: 'Single piece or craft unit',
    serviceTypes: ['menu_item', 'package', 'other'],
  },
  {
    slug: 'per_unit',
    name: 'per unit',
    description: 'Generic standardized unit',
    serviceTypes: ['room', 'rental_unit', 'package', 'other'],
  },
  {
    slug: 'per_pair',
    name: 'per pair',
    description: 'Paired gear or item unit',
    serviceTypes: ['rental_unit', 'other'],
  },
  {
    slug: 'per_set',
    name: 'per set',
    description: 'Complete equipment or item set',
    serviceTypes: ['package', 'other'],
  },
  {
    slug: 'per_kg',
    name: 'per kg',
    description: 'Weight-based unit (kilogram)',
    serviceTypes: ['menu_item', 'other'],
  },
  {
    slug: 'per_gram',
    name: 'per gram',
    description: 'Weight-based unit (gram)',
    serviceTypes: ['menu_item', 'other'],
  },
  {
    slug: 'per_liter',
    name: 'per liter',
    description: 'Volume-based unit (liter)',
    serviceTypes: ['menu_item', 'other'],
  },
];

export function getPriceUnitsForServiceType(
  serviceType?: string,
  businessCategory?: string,
  backendUnits?: MasterUnitOption[],
): MasterUnitOption[] {
  const pool =
    Array.isArray(backendUnits) && backendUnits.length > 0
      ? backendUnits
      : MASTER_PRICE_UNITS;
  const svc = String(serviceType || '')
    .trim()
    .toLowerCase();
  const cat = String(businessCategory || '')
    .trim()
    .toLowerCase();

  if (!svc && !cat) return pool;

  const filtered = pool.filter(u => {
    const matchesSvc =
      !svc || !Array.isArray(u.serviceTypes) || u.serviceTypes.includes(svc);
    const matchesCat =
      !cat || !Array.isArray(u.categories) || u.categories.includes(cat);
    return matchesSvc && matchesCat;
  });

  return filtered.length > 0 ? filtered : pool;
}

// Room & Stay Presets
export const ROOM_TYPE_PRESETS = [
  'Standard Room',
  'Deluxe Room',
  'Super Deluxe',
  'Executive Suite',
  'Family Suite',
  'Dorm Bed',
  'Private Cottage',
  'Luxury Villa',
  'Tent / Glamping',
];

export const BED_TYPE_OPTIONS = [
  'King Bed',
  'Queen Bed',
  'Twin Beds',
  'Single Bed',
  'Bunk Bed',
];

export const MAX_GUESTS_OPTIONS = [
  { label: '1 Guest', value: 1 },
  { label: '2 Guests', value: 2 },
  { label: '3 Guests', value: 3 },
  { label: '4 Guests', value: 4 },
  { label: '6+ Guests', value: 6 },
];

export const ROOM_AMENITIES_OPTIONS = [
  '❄️ Air Conditioned (AC)',
  '🚿 Attached Bathroom',
  '🌅 Balcony / View',
  '📶 High-Speed Wi-Fi',
  '🍳 Breakfast Included',
  '📺 Smart TV',
  '♨️ Geyser / Hot Water',
  '🏊 Pool Access',
  '💼 Work Desk',
  '🫖 Electric Kettle',
];

// Dining & Food Presets
export const CUISINE_OPTIONS = [
  'North Indian',
  'South Indian',
  'Chinese',
  'Continental',
  'Italian',
  'Coastal / Seafood',
  'Mughlai',
  'Pan-Asian',
  'Bakery / Desserts',
  'Beverages / Bar',
  'Multi-Cuisine',
];

export const DIETARY_OPTIONS = [
  { key: 'veg', label: '🟢 Veg' },
  { key: 'non_veg', label: '🔴 Non-Veg' },
  { key: 'vegan', label: '🌱 Vegan' },
  { key: 'none', label: 'Not Specified' },
];

export const MEAL_PERIOD_OPTIONS = [
  'Breakfast',
  'Lunch',
  'Dinner',
  'Buffet',
  'All Day',
];

// Vehicle & Rental Presets
export const VEHICLE_TYPE_PRESETS = [
  'Scooter / Moped',
  'Cruiser / Royal Enfield',
  'Standard Bike (150cc)',
  'Hatchback Car',
  'Sedan Car',
  'SUV / 7-Seater',
  'Bicycle / E-Bike',
];

export const TRANSMISSION_OPTIONS = ['Manual', 'Automatic'];

export const FUEL_TYPE_OPTIONS = ['Petrol', 'Diesel', 'Electric (EV)'];

export const VEHICLE_INCLUSIONS_OPTIONS = [
  '🪖 Helmet(s) Included',
  '🛣️ Unlimited KMs',
  '🛡️ Insurance Included',
  '❄️ AC Vehicle',
  '⚡ Free Charging / Fuel Option',
  '📱 Phone Mount / GPS',
  '🧳 Luggage Carrier',
];

// Tour & Activity Presets
export const TOUR_DURATION_OPTIONS = [
  '1 - 2 Hours',
  'Half Day (4 hrs)',
  'Full Day (8 hrs)',
  '2 Days / 1 Night',
  'Multi-Day',
];

export const GROUP_TYPE_OPTIONS = ['Private Tour', 'Shared Group'];

export const TOUR_INCLUSIONS_OPTIONS = [
  '🧭 Certified Guide',
  '🦺 Safety Gear / Equipment',
  '🎟️ Entry Tickets Included',
  '🥪 Snacks & Water Included',
  '🚙 Hotel Pickup & Drop',
  '📸 Free Photos / Video',
];

// Goibibo / MakeMyTrip Room Inclusions
export const GOIBIBO_ROOM_INCLUSIONS = [
  'Free Cancellation (before 24h)',
  'Complimentary Breakfast',
  'Free High-Speed Wi-Fi',
  'No Prepayment Needed / Pay at Hotel',
  'Daily Sanitized Housekeeping',
  'Welcome Refreshment on Arrival',
  'Early Check-in Subject to Availability',
];

export const ROOM_VIEW_OPTIONS = [
  'Balcony View',
  'City View',
  'Garden View',
  'Mountain View',
  'Pool View',
  'Sea / Lake View',
];

export const ROOM_SIZE_PRESETS = [
  '180 sq.ft',
  '240 sq.ft',
  '320 sq.ft',
  '450 sq.ft',
  '600+ sq.ft',
];

// Curated High-Definition Unsplash Photos for instant 1-tap assignment
export const CURATED_SERVICE_PHOTOS = {
  room: [
    {
      label: 'Deluxe King Room',
      url: 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Modern Twin Bed',
      url: 'https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Suite with Balcony',
      url: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Luxury Villa / Penthouse',
      url: 'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Cottage / Glamping Tent',
      url: 'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Attached Luxury Washroom',
      url: 'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=800&q=80',
    },
  ],
  dining: [
    {
      label: 'Royal Thali / Feast',
      url: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Biryani & Kebabs',
      url: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'North Indian Curries & Naan',
      url: 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'South Indian Dosa & Filter Coffee',
      url: 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Wood-Fired Pizza & Pasta',
      url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Breakfast Buffet & Spread',
      url: 'https://images.unsplash.com/photo-1533089860892-a7c6f0a88666?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Artisanal Cafe Drinks & Desserts',
      url: 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=800&q=80',
    },
  ],
  rental: [
    {
      label: 'Scooter / Enfield Bike',
      url: 'https://images.unsplash.com/photo-1558981806-ec527fa84c39?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'Sedan / SUV Rental',
      url: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=800&q=80',
    },
  ],
  tour: [
    {
      label: 'Adventure / Trek Tour',
      url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: 'City Sightseeing Tour',
      url: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=800&q=80',
    },
  ],
};

export function getServiceFallbackImage(
  serviceType?: string,
  roomType?: string,
  cuisine?: string,
): string {
  const type = (serviceType || '').toLowerCase();
  const room = (roomType || '').toLowerCase();

  if (type === 'room' || type === 'stay' || type === 'accommodation') {
    if (room.includes('suite') || room.includes('villa')) {
      return 'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=800&q=80';
    }
    if (room.includes('twin') || room.includes('dorm')) {
      return 'https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=800&q=80';
    }
    if (
      room.includes('cottage') ||
      room.includes('tent') ||
      room.includes('glamp')
    ) {
      return 'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=800&q=80';
    }
    return 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80';
  }

  if (
    type === 'table' ||
    type === 'menu_item' ||
    type === 'dining' ||
    type === 'restaurant'
  ) {
    if (
      cuisine?.toLowerCase().includes('cafe') ||
      (cuisine && cuisine.toLowerCase().includes('coffee'))
    ) {
      return 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=800&q=80';
    }
    return 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80';
  }

  if (
    type === 'rental_unit' ||
    type === 'rental' ||
    type === 'bike' ||
    type === 'car'
  ) {
    return 'https://images.unsplash.com/photo-1558981806-ec527fa84c39?auto=format&fit=crop&w=800&q=80';
  }

  if (type === 'tour' || type === 'activity') {
    return 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=800&q=80';
  }

  return 'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=800&q=80';
}

const SERVICE_TO_BLUEPRINT_SLUG: Record<string, string> = {
  room: 'hotel',
  table: 'restaurant',
  menu_item: 'restaurant',
  rental_unit: 'car_rental',
  activity: 'activity_provider',
  tour: 'tour_guide',
  package: 'tour_operator',
};

const BUSINESS_TO_BLUEPRINT_SLUG: Record<string, string> = {
  stay: 'hotel',
  hotel: 'hotel',
  resort: 'resort',
  homestay: 'homestay',
  hostel: 'homestay',
  dining: 'restaurant',
  restaurant: 'restaurant',
  cafe: 'restaurant',
  bakery: 'restaurant',
  transport: 'taxi',
  cab: 'taxi',
  taxi: 'taxi',
  rental: 'car_rental',
  car_rental: 'car_rental',
  bike_rental: 'bike_rental',
  activity: 'tour_guide',
  tour: 'tour_guide',
  tour_guide: 'tour_guide',
  tour_operator: 'tour_operator',
  activity_provider: 'tour_guide',
  photographer: 'photographer',
  travel_agent: 'tour_operator',
  shop: 'shop',
};

/** Resolves a canonical ServiceBlueprint slug aligned with backend ServiceBlueprintService. */
export function resolveServiceBlueprintSlug(
  serviceType?: string,
  businessCategory?: string,
): string {
  const catSlug = String(businessCategory || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const svcSlug = String(serviceType || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (svcSlug === 'activity' && ['hotel', 'resort', 'homestay'].includes(BUSINESS_TO_BLUEPRINT_SLUG[catSlug])) {
    return 'tour_guide';
  }
  if (catSlug && BUSINESS_TO_BLUEPRINT_SLUG[catSlug]) {
    return BUSINESS_TO_BLUEPRINT_SLUG[catSlug];
  }
  if (svcSlug && svcSlug !== 'other' && SERVICE_TO_BLUEPRINT_SLUG[svcSlug]) {
    return SERVICE_TO_BLUEPRINT_SLUG[svcSlug];
  }
  return catSlug || 'hotel';
}

export interface CreateServiceFormInput {
  serviceName: string;
  serviceType: string;
  basePriceMinor: number;
  currency?: string;
  priceUnit: string;
  description?: string;
  maxCapacity?: number;
  imageUrl?: string;
  facilities?: string[];
  blueprintAttributes?: Record<string, unknown>;
}

/** Builds a strict createServiceSchema-compatible payload (images + attributes.facilities). */
export function buildCreateServicePayload(input: CreateServiceFormInput) {
  const trimmedImage = input.imageUrl?.trim();
  const cleanFacilities = (input.facilities || [])
    .map((f) => f.trim())
    .filter(Boolean);
  const mergedAttributes: Record<string, unknown> = {
    ...(input.blueprintAttributes || {}),
    ...(cleanFacilities.length > 0 ? { facilities: cleanFacilities } : {}),
  };

  return {
    serviceName: input.serviceName.trim(),
    serviceType: (input.serviceType || 'other').trim(),
    basePriceMinor: input.basePriceMinor,
    currency: input.currency || 'INR',
    priceUnit: input.priceUnit.trim(),
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    ...(input.maxCapacity !== undefined ? { maxCapacity: input.maxCapacity } : {}),
    ...(trimmedImage ? { images: [{ url: trimmedImage }] } : {}),
    ...(Object.keys(mergedAttributes).length > 0 ? { attributes: mergedAttributes } : {}),
  };
}

/** Extracts displayable imageUrl and facilities from both legacy top-level and canonical JSON fields. */
export function extractServiceDisplayFields(service: {
  imageUrl?: string;
  images?: Array<{ url?: string }>;
  facilities?: string[];
  attributes?: Record<string, unknown>;
}) {
  const imageUrl =
    service.imageUrl ||
    (Array.isArray(service.images) &&
    service.images.length > 0 &&
    typeof service.images[0]?.url === 'string'
      ? service.images[0].url
      : undefined);

  const attrFacilities =
    service.attributes && Array.isArray(service.attributes.facilities)
      ? service.attributes.facilities.map(String)
      : [];
  const facilities =
    Array.isArray(service.facilities) && service.facilities.length > 0
      ? service.facilities
      : attrFacilities;

  return { imageUrl, facilities };
}

export const ROOM_ONLY_ATTR_KEYS = [
  'totalUnits',
  'checkInTime',
  'checkOutTime',
  'bedType',
  'floorArea',
  'viewType',
] as const;

export const QUOTE_INCOMPATIBLE_ATTR_KEYS = [
  'totalUnits',
  'checkInTime',
  'checkOutTime',
  'bedType',
  'floorArea',
  'viewType',
  'checkInWindow',
] as const;

export interface ServiceCapabilitiesLike {
  supportsUnitInventory: boolean;
  supportsTimeSlots: boolean;
  supportsCapacity: boolean;
  usesDateRange: boolean;
  isQuoteOnly: boolean;
}

export interface ServiceCatalogLike {
  serviceTypes: Array<{
    slug: string;
    label: string;
    capabilities?: ServiceCapabilitiesLike | null;
  }>;
  priceUnits: Array<{
    slug: string;
    value: string;
    label: string;
  }>;
  selectedService?: {
    serviceType: string;
    canonicalServiceType?: string | null;
    mappingStatus?: string;
    warning?: string;
    capabilities?: ServiceCapabilitiesLike | null;
  };
}

export function normalizeCatalogSlug(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

export function normalizePriceUnitKey(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function stripIncompatibleServiceAttributes(
  attributes: Record<string, unknown> | undefined | null,
  capabilities: ServiceCapabilitiesLike | null | undefined,
): Record<string, unknown> {
  if (!attributes || typeof attributes !== 'object' || Array.isArray(attributes)) {
    return {};
  }
  const next: Record<string, unknown> = { ...attributes };
  if (!capabilities) return next;
  if (!capabilities.supportsUnitInventory) {
    for (const key of ROOM_ONLY_ATTR_KEYS) {
      delete next[key];
    }
  }
  if (capabilities.isQuoteOnly) {
    for (const key of QUOTE_INCOMPATIBLE_ATTR_KEYS) {
      delete next[key];
    }
  }
  return next;
}

export function filterBlueprintSchemaForCapabilities<
  T extends { fields?: Array<{ key: string }> } | null | undefined,
>(schema: T, capabilities: ServiceCapabilitiesLike | null | undefined): T {
  if (!schema || !Array.isArray(schema.fields) || !capabilities) return schema;
  // The service editor owns this booking-critical quantity in one validated
  // Sellable rooms/units input and mirrors it to blueprint attributes on save.
  const blocked = new Set<string>(['totalUnits']);
  if (!capabilities.supportsUnitInventory) {
    for (const key of ROOM_ONLY_ATTR_KEYS) blocked.add(key);
  }
  if (capabilities.isQuoteOnly) {
    for (const key of QUOTE_INCOMPATIBLE_ATTR_KEYS) blocked.add(key);
    blocked.add('maxCapacity');
  }
  if (blocked.size === 0) return schema;
  return {
    ...schema,
    fields: schema.fields.filter((f) => !blocked.has(f.key)),
  } as T;
}

export function resolveServiceTypeLabel(
  serviceType?: string | null,
  catalog?: ServiceCatalogLike | null,
): string {
  const slug = normalizeCatalogSlug(serviceType);
  if (!slug) return 'Unmapped';
  const match = catalog?.serviceTypes.find((opt) => normalizeCatalogSlug(opt.slug) === slug);
  if (match?.label) return match.label;
  return slug.replace(/_/g, ' ');
}

export function resolvePriceUnitLabel(
  priceUnit?: string | null,
  catalog?: ServiceCatalogLike | null,
): string {
  const trimmed = String(priceUnit || '').trim();
  if (!trimmed) return '—';
  const normKey = normalizePriceUnitKey(trimmed);
  const normSlug = normalizeCatalogSlug(trimmed);
  const match = catalog?.priceUnits.find(
    (u) => normalizePriceUnitKey(u.value) === normKey || normalizeCatalogSlug(u.slug) === normSlug,
  );
  if (match?.label) return match.label;
  return trimmed;
}

export interface UpdateServicePayloadInput {
  serviceName: string;
  serviceType: string;
  originalServiceType: string;
  basePriceMinor: number;
  priceUnit: string;
  description?: string;
  maxCapacity?: number | null;
  totalInventory?: number;
  imageUrl?: string;
  facilities?: string[];
  blueprintAttributes?: Record<string, unknown>;
  capabilities?: ServiceCapabilitiesLike | null;
  currentStatus?: string;
  requestedStatus?: string;
  requestedAvailable?: boolean;
}

/** Builds a strict updateServiceSchema payload that strips stale incompatible fields. */
export function buildUpdateServicePayload(input: UpdateServicePayloadInput) {
  const nextType = normalizeCatalogSlug(input.serviceType);
  const prevType = normalizeCatalogSlug(input.originalServiceType);
  const typeChanged = nextType !== prevType;
  const isQuoteOnly = Boolean(input.capabilities?.isQuoteOnly);
  const supportsUnitInventory = Boolean(input.capabilities?.supportsUnitInventory);
  const supportsCapacity = input.capabilities ? input.capabilities.supportsCapacity : true;

  const cleanAttrs = stripIncompatibleServiceAttributes(
    input.blueprintAttributes,
    input.capabilities,
  );
  if (input.facilities !== undefined) {
    const cleanFacilities = input.facilities.map((f) => f.trim()).filter(Boolean);
    cleanAttrs.facilities = cleanFacilities;
  }

  const payload: Record<string, unknown> = {
    serviceName: input.serviceName.trim(),
    basePriceMinor: input.basePriceMinor,
    priceUnit: input.priceUnit.trim(),
    description: input.description?.trim() ?? '',
    attributes: cleanAttrs,
  };

  if (typeChanged) {
    payload.serviceType = nextType;
  }

  if (isQuoteOnly || !supportsCapacity) {
    payload.maxCapacity = null;
  } else if (input.maxCapacity !== undefined) {
    payload.maxCapacity = input.maxCapacity;
  }

  if (supportsUnitInventory && input.totalInventory !== undefined) {
    payload.totalInventory = input.totalInventory;
    cleanAttrs.totalUnits = input.totalInventory;
  } else if (typeChanged && !supportsUnitInventory) {
    payload.totalInventory = 1;
  }

  const trimmedImage = input.imageUrl?.trim();
  if (trimmedImage) {
    payload.images = [{ url: trimmedImage }];
  }

  const currentStatus = String(input.currentStatus || '').toLowerCase();
  if (input.requestedStatus !== undefined) {
    payload.status = input.requestedStatus;
    payload.isAvailable = input.requestedStatus === 'published';
  } else if (
    input.requestedAvailable !== undefined &&
    (currentStatus === 'published' || currentStatus === 'paused')
  ) {
    payload.isAvailable = input.requestedAvailable;
    payload.status = input.requestedAvailable ? 'published' : 'paused';
  }

  return payload;
}
