# 07 — Master Data and Configuration

> Inventory of real category sources, static keys, blueprints, fee rules, cancellation policies, regional seeds, admin-managed DB config, and resolution order across `wakeru` (`41e14aa`), `wakeru-web` (`e9a4a07`), and `TripSplitNative` (`ad458a9`). **No changes are proposed in this pass.**

---

## 1. Upstream Sources & DB Ownership

| Source | File | Storage | Sync / Cache |
| --- | --- | --- | --- |
| **Marketplace master constants** | `wakeru/src/advertisement/master/master.constants.ts` | Seeded into regional `MasterCategory`, `MasterItem`, `CategoryMasterItem` via `master.seed.ts` (non-destructive `update: {}`) | `masterSync.service.ts` best-effort upserts to Core `control` schema on create/update (**gap:** `setItemStatus` & `deleteItem` do **not** sync!). Process-local `MasterDataMemoryCache` TTL **60 min**. |
| **Geo dataset** | `wakeru/src/advertisement/master/geo.constants.ts` (`DR5HN_CURATED_GEO_DATASET`) | Merged at read-time with DB `geo_countries` / `geo_states` / `geo_cities` | DB row wins (`source: 'db'`). 10 curated countries: `IN` (8 states), `US` (4), `FR` (2), `PT` (2), `ES` (2), `GB` (2), `TH` (3), `ID` (2), `SG` (1), `VN` (2). |
| **Blueprints, regions, fees, cancellation policies** | `wakeru/src/seeds/blueprints.seed.ts` + `ServiceBlueprintService.ts:104-383` | Core `control` schema (`RegionRoutingTable`, `ServiceBlueprint`, `FeeRule`, `CancellationPolicyRule`) | `adminUpsertBlueprint` persists `bp_global_${slug}`; `adminUpsertCancellationPolicy` persists `cpol_${policyKey}`. |
| **Core global master data** | `wakeru/src/seeds/core-master.seed.ts` | Core `control` schema (`Currency`, `TripCategory`, `ExpenseCategory`, `PaymentMethod`, `Language`, `TimeZone`, `PlatformFlag`) | `PlatformFlag` singleton `key: 'global'`; `update: {}` preserves admin toggles. |
| **Demo local seed** | `wakeru/src/seeds/local.seed.ts` | Regional shard | Seeds `demo-vendor@tripsplit.dev`, 4 Goa listings (`sunset-beach-hotel` with `category: 'stay'`, `categoryId: hotel`, `fishermans-cafe`, `goa-bike-rentals`, `dudhsagar-trek-activity`), 1 active campaign. |
| **Default subscription plans** | `wakeru/src/modules/subscription/.../PgSubscriptionRepository.ts:163-184` | Core `control.plans` | Auto-seeded when `count() === 0` (`free`, `pro`, `super_pro`); never overwrites admin edits. |
| **FX rates** | `wakeru/src/shared/services/UnifiedFxService.ts` + `fxSync.service.ts` | Frankfurter API → mem (`12h`) → Redis (`1h`) → Core `control.fx_rates` | Fallback `BASELINE_EUR_RATES` (17 currencies). Separate booking fallback: `USD_PIVOT_FALLBACK_RATES`. |
| **Web static catalogs** | `wakeru-web/src/constants/serviceCatalog.ts`, `masterFallback.ts`, `VendorOnboardingWizard.tsx:60-72`, `create/page.tsx:29-41` | Frontend bundle | Fallbacks when master bootstrap unavailable; several UI controls still read static maps directly (Section 5). |

---

## 2. Standard Master Categories & Seeded Inventories

### 19 `StandardMasterCategory` Slugs (`master.constants.ts:3-23`)
`business_categories`, `service_types`, `price_units`, `amenities`, `facilities`, `cuisines`, `vehicle_types`, `languages`, `payment_methods`, `property_types`, `activity_types`, `features`, `quick_filters`, `kyc_document_types`, `time_windows`, `destinations`, `geo_countries`, `geo_states`, `geo_cities`.

### 25 Seeded `business_categories` (`master.constants.ts:481-507`)
| Sort | Slug | Label | Sort | Slug | Label |
| ---: | --- | --- | ---: | --- | --- |
| 1 | `hotel` | Hotel | 14 | `activity_provider` | Activity Provider |
| 2 | `resort` | Resort | 15 | `shop` | Shop |
| 3 | `homestay` | Homestay | 16 | `travel_agent` | Travel Agent |
| 4 | `hostel` | Hostel | 17 | `photographer` | Photographer |
| 5 | `restaurant` | Restaurant | 18 | `stay` | Stay / Lodging |
| 6 | `cafe` | Cafe | 19 | `dining` | Dining & Kitchen |
| 7 | `bakery` | Bakery | 20 | `transport` | Transport & Shuttle |
| 8 | `cab` | Cab | 21 | `rental` | Equipment / Gear Rental |
| 9 | `taxi` | Taxi | 22 | `attraction` | Local Attraction |
| 10 | `bike_rental` | Bike Rental | 23 | `shopping` | Shopping & Souvenirs |
| 11 | `car_rental` | Car Rental | 24 | `local_service` | Local Concierge Service |
| 12 | `tour_guide` | Tour Guide | 25 | `other` | Other Travel Service |
| 13 | `tour_operator` | Tour Operator | | | |

- **26 keys in `CATEGORY_SERVICE_TYPES_MAP` (`master.constants.ts:34-61`):** the 25 above plus `activity`.
- **8 `ALL_SERVICE_TYPE_SLUGS`:** `room`, `table`, `rental_unit`, `activity`, `tour`, `package`, `menu_item`, `other`. *(Note: `INITIAL_MASTER_ITEMS` seeds 15 `service_types` including granular slugs like `airport_transfer`, `taxi_ride`, `bike_rental_unit`, `car_rental_unit`, `walking_tour`, `boat_trip`, `photography_session`, `spa_treatment`, `laundry_service`.)*
- **30 `MASTER_PRICE_UNITS` (`master.constants.ts:74-105`):** `per_night`, `per_stay`, `per_bed`, `per_hour`, `per_day`, `per_week`, `per_month`, `per_person`, `per_table`, `per_plate`, `per_serving`, `per_meal`, `per_box`, `per_trip`, `per_km`, `per_vehicle`, `per_group`, `per_ticket`, `per_pass`, `per_session`, `per_event`, `per_package`, `per_item`, `per_piece`, `per_unit`, `per_pair`, `per_set`, `per_kg`, `per_gram`, `per_liter`.
- **Other seeded counts:** 24 `amenities`, 9 `languages`, 8 `vehicle_types`, 9 `cuisines`, 3 `time_windows` (`tw_morning`, `tw_afternoon`, `tw_evening`), 5 `quick_filters` (`qf_zero_fee`, `qf_free_cancel`, `qf_top_rated`, `qf_instant`, `qf_verified`), 18 `destinations` (IN: 6, US: 4, EU: 4, SEA: 4), 12 `CategoryMasterItem` seeded business-category mappings (`hotel`, `resort`, `homestay`, `hostel`, `restaurant`, `cafe`, `cab`, `taxi`, `bike_rental`, `car_rental`, `tour_guide`, `photographer`).
- **Core master counts (`core-master.seed.ts`):** 14 `EXPENSE_CATEGORIES`, 9 `tripCategories`, 7 `PAYMENT_METHODS`, 7 `languages`, 7 `timeZones`.

### 13 `REGIONAL_KYC_DOCUMENT_TYPES` (`master.constants.ts:431-445`)
`id_proof`, `payout_kyc`, `trade_license`, `gst_certificate` (`IN`), `fssai_license` (`IN`), `ein_tax_id` (`US`), `vat_registration` (`EU`), `sea_business_reg` (`SEA`), `vehicle_rc`, `driving_license`, `commercial_permit`, `tourism_permit`, `insurance`.
> **Mismatch:** Blueprints require `property_deed` (`hotel`, `resort`, `homestay`) and `police_noc` (`homestay`), **neither of which exists** in `REGIONAL_KYC_DOCUMENT_TYPES`.

---

## 3. Static Keys: 11 Default `ServiceBlueprint`s (`ServiceBlueprintService.ts:104-383`)

| Blueprint Slug | `schedulingMode` | `pricingModel` | `fulfillmentMode` | `bookingFlowMode` | `cancellationDefault` | `requiredKycDocs` *(before `ListingLaunchPolicy`)* |
| --- | --- | --- | --- | --- | --- | --- |
| `hotel` *(default fallback)* | `DATE_RANGE` | `PER_DURATION` | `QR_CHECKIN` | `INSTANT_BOOK` | `moderate_72h` | `id_proof`, `trade_license`, `property_deed`, `payout_kyc` |
| `resort` | `DATE_RANGE` | `PER_DURATION` | `QR_CHECKIN` | `INSTANT_BOOK` | `moderate_72h` | `id_proof`, `trade_license`, `property_deed`, `payout_kyc` |
| `homestay` | `DATE_RANGE` | `PER_DURATION` | `VAULT_UNLOCK` | `REQUEST_TO_BOOK` | `moderate_72h` | `id_proof`, `property_deed`, `police_noc`, `payout_kyc` |
| `restaurant` | `TIME_SLOT` | `PER_PERSON_OR_UNIT` | `QR_CHECKIN` | `INSTANT_BOOK` | `flexible_24h` | `id_proof`, `fssai_license`, `trade_license`, `payout_kyc` |
| `taxi` | `ROUTE_DISPATCH` | `BASE_PLUS_DISTANCE` | `OTP_START_END` | `INSTANT_BOOK` | `flexible_24h` | `id_proof`, `driving_license`, `vehicle_rc`, `commercial_permit`, `insurance`, `payout_kyc` |
| `car_rental` | `DATE_RANGE` | `PER_DURATION` | `OTP_START_END` | `INSTANT_BOOK` | `moderate_72h` | `id_proof`, `driving_license`, `vehicle_rc`, `insurance`, `payout_kyc` |
| `bike_rental` | `DATE_RANGE` | `PER_DURATION` | `OTP_START_END` | `INSTANT_BOOK` | `flexible_24h` | `id_proof`, `driving_license`, `vehicle_rc`, `insurance`, `payout_kyc` |
| `tour_guide` | `TIME_SLOT` | `PER_PERSON_OR_UNIT` | `QR_CHECKIN` | `INSTANT_BOOK` | `flexible_24h` | `id_proof`, `tourism_permit`, `payout_kyc` |
| `tour_operator` | `TIME_SLOT` | `FLAT_PACKAGE` | `QR_CHECKIN` | `REQUEST_TO_BOOK` | `moderate_72h` | `id_proof`, `trade_license`, `tourism_permit`, `payout_kyc` |
| `photographer` | `QUOTE_MILESTONE` | `VENDOR_QUOTE` | `DELIVERY_PROOF` | `QUOTE_FIRST` | `moderate_72h` | `id_proof`, `payout_kyc` |
| `shop` | `QUANTITY_ORDER` | `PER_PERSON_OR_UNIT` | `DELIVERY_PROOF` | `INSTANT_BOOK` | `flexible_24h` | `id_proof`, `trade_license`, `payout_kyc` |

*Web slug mapping (`serviceCatalog.ts:628-681`):* `hotel`/`stay` → `hotel`, `homestay`/`hostel` → `homestay`, `tour_guide`/`activity_provider`/`tour`/`activity` → `tour_guide`, `tour_operator`/`travel_agent` → `tour_operator`, `photographer` → `photographer`. Unknown categories fall back to **`hotel`**.

---

## 4. Regional Routes, Fee Rules, Policies & Plans

- **`INITIAL_REGION_ROUTES` (`blueprints.seed.ts:14-59`):** `IN` (`INR`), `EU` (`EUR`), `US` (`USD`), `SEA` (**`USD`** — contradicts `SGD` in both `wakeru-web` and `TripSplitNative` `region.store.ts`!). All seeded with `isActive: true`, `readOnlyMode: false`, `marketplaceEnabled: false`, `checkoutEnabled: false`. **Contradiction:** `master.service.ts:45-60` `DEFAULT_REGION_METADATA` fallback sets `marketplaceEnabled: true, checkoutEnabled: true`.
- **`INITIAL_FEE_RULES` (`blueprints.seed.ts:61-118`):** 4 launch rules (`fee_global_{in,eu,us,sea}_launch_0pct`): `commissionPct: 0`, `convenienceFeeMinor: 0`, `gatewayMdrHandling: 'ABSORB'`, `taxRatePct: 0`, `sacHsnCode: '998552'`, effective `2026-01-01`. Default MDR constant: `2.0%`.
- **`INITIAL_CANCELLATION_POLICIES` (`blueprints.seed.ts:120-167`):** `flexible_24h`, `moderate_72h`, `strict`, `custom` (tiers listed in [05-lifecycles-and-cross-portal-flows.md](./05-lifecycles-and-cross-portal-flows.md#4-cancellation--refund-flow)).
- **`DISCOVER_PRICE_BUCKETS_BY_REGION` (`master.constants.ts:333-358`):** `IN` (`< ₹2k`, `₹2k–6k`, `₹6k+`), `US` (`< $75`, `$75–200`, `$200+`), `EU` (`< €70`, `€70–180`, `€180+`), `SEA` (`< $45`, `$45–140`, `$140+` — USD).
- **`DISCOVER_RADIUS_OPTIONS_KM`:** `[5, 15, 25, 50, 100]` · **Sort:** `recommended`, `rating`, `distance`, `price_asc`, `price_desc` · **Rating:** `all`, `4.0`, `4.5`.
- **Default Plans (`PgSubscriptionRepository.ts`):** `free` (₹0 / \$0, 5 trips, 10 people/trip, 5 stops, 1 export/mo, 3 OCR/mo), `pro` (₹399/mo or \$4.99/mo, 50 trips, 50 people, 25 stops, 25 exports, 30 OCR), `super_pro` (₹899/mo or \$9.99/mo, unlimited trips/exports/OCR, 200 people, 100 stops).

---

## 5. Resolution Order & What Drives Each Control

| Lookup / Decision | Exact Resolution Order |
| --- | --- |
| **Request `regionCode`** (`regionRouter.ts:114-154`) | 1. Region prefix embedded in path ID (`biz_eu_...`) → 2. `X-Region-Code` header / `query.regionCode` / `body.regionCode` → 3. `query.country` / `body.country` → 4. `req.user.homeRegion` → `'IN'`. *(Master controller uses `query.region` → `req.regionCode` → `x-region-code` → `'IN'`.)* |
| **Master bootstrap** (`master.controller.ts:126-152`) | Regional `MasterDataMemoryCache` (60m) → DB `MasterCategory`/`MasterItem` → ETag `"master-${region}-${version}"` (`If-None-Match` → `304`, `max-age=300`) → Client `localStorage` fallback. |
| **Geo lists** (`master.service.ts:299-509`) | Curated `DR5HN_CURATED_GEO_DATASET` merged with DB `geo_*` items (**DB wins**, `source: 'db'`). |
| **`FeeRule` selection** (`FeeRuleEngine.ts:56-198`) | Active `control.FeeRule` matching `regionCode` + effective window, scored by `masterItemId` (`+2`) and `vendorTier` (`+1`) → launch fallback (`0%`, `ABSORB`, `998552`, `2.0%` MDR). |
| **Required KYC docs** (`ListingLaunchPolicy.ts:12-17`) | Blueprint `requiredKycDocs` → if `listingPaymentMode === 'DIRECT'`, strips `payout_kyc`; if `'WAKERU_COLLECTED'`, guarantees `payout_kyc`; if `null`, keeps blueprint list and sets `modeBlocker`. |
| **Category vs Blueprint vs Admin vs Hardcoded** | **Category-driven:** `serviceType` options, label overrides, `CategoryMasterItem` allowlist. **Blueprint-driven:** `DynamicSchemaForm` (`vendorFormSchema`), `travelerFormSchema` validation, `requiredKycDocs`, fulfillment payload display, default cancellation policy. **Admin-managed DB:** `Master*`, `RegionRoutingTable`, `PlatformFlag`, `SeasonalTheme`, `Plan`, `ServiceBlueprint`, `CancellationPolicyRule`, `FeeRule`. **Hardcoded in code:** `FALLBACK_CATEGORIES` (11 items, omits `photographer`/`tour_guide`), `CATEGORY_FACILITIES_MAP` in `services/page.tsx:50-115`, `MASTER_PRICE_UNITS` in edit service drawer (`:290-297`), `totalInventory` shown only for `serviceType === 'room'`, `GST (18%)`/`SAC 998552`/`998559`, `hotel` blueprint fallback, and `DEFAULT_BLUEPRINTS` cancellation options in `/admin/master` modal. |

---

## 6. Upstream Config → Consumer Trace

| Config Source | Primary Consumers |
| --- | --- |
| `wakeru/src/advertisement/master/master.constants.ts` | `master.seed.ts` → `master.service.ts` → `wakeru-web/src/api/master.ts` (`/vendor/businesses/create`, `services`, `overview`, `/admin/master`, `/discover`) & `TripSplitNative` `local/master.api.ts` |
| `wakeru/src/advertisement/application/services/ServiceBlueprintService.ts` | `TrustVerificationAppService`, `BookingRequestService` (snapshot/fulfillment), `wakeru-web` `DynamicSchemaForm`, `/admin/master` Blueprints tab, `/discover/business/[id]` |
| `wakeru/src/modules/platform-config/platformConfig.service.ts` | `VendorPhoneOtpService`, `VendorContactVerification`, `VendorService`, `BookingPaymentService`, `wakeru-web/src/hooks/usePlatformFlags.ts`, `TripSplitNative/apps/mobile/src/hooks/usePlatformFlags.ts` |
| `wakeru/src/modules/seasonal-themes/` | `wakeru-web/src/app/(admin)/admin/appearance/`, `ThemeBackdrop.tsx` (`Hero.tsx`, `DashboardClient.tsx`) — *not consumed by `TripSplitNative`* |
| `wakeru/src/modules/subscription/` | `wakeru-web` `/admin/plans`, `/admin/plans/[id]`, `/plans`, `TripSplitNative` `plans.tsx`, `useAds.ts`, `add-stop.tsx` |
