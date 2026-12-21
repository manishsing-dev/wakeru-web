# 02 — Vendor Portal

> Complete inventory of all **27 reachable `page.tsx` routes** under `wakeru-web/src/app/(vendor)/` and all **13 dedicated vendor BFF handlers** under `wakeru-web/src/app/api/v1/vendor/`. Grounded in `wakeru-web` (`e9a4a07`) and `wakeru` (`41e14aa`). Status labels reflect **code present** only; runtime execution was **not** performed in this pass.

---

## 1. Shell, Navigation & Cross-Cutting Rules

- **Boundary files:** `src/app/(vendor)/layout.tsx` (`force-dynamic`), `loading.tsx`, `error.tsx`.
- **Auth gate:** `src/middleware.ts:3-7,37,43-81` checks cookie presence (`wakeru_access_token`, `wakeru_refresh_token`, or `wakeru_vendor_token`) only. `VendorShell.tsx:83-91` wraps every page in `RoleGuard`:
  - `/vendor/onboarding` → `allowedRoles: ['TRAVELER', 'VENDOR', 'ADMIN']`
  - All other `/vendor/**` → `allowedRoles: ['VENDOR', 'ADMIN']`
- **Staff RBAC on client:** Only `vendor/businesses/[id]/team/page.tsx:50` checks `roster?.actorRole === 'owner'`. **Zero** other vendor pages check `actorPermissions` or `VendorRbacService`.
- **Sidebar (`VendorShell.tsx:25-35` — 9 items):** Vendor Hub (`/vendor`), Bookings (`/vendor/bookings`), My Listings (`/vendor/businesses`), Inbox & Leads (`/vendor/inbox`), New Listing (`/vendor/businesses/create`), Payouts & Tax (`/vendor/payouts`), Organization (`/vendor/organization`), Support (`/vendor/support`), Account (`/vendor/account`).
- **Mobile bottom bar (`VendorShell.tsx:37`):** Hub, Bookings, Listings, Inbox + `More` drawer. Collapsed desktop sidebar hides Region selector and Sign Out.
- **Per-listing tabs (`BusinessNavTabs.tsx:7-52` — 16 tabs matching all 16 `[id]` routes):** `details`, `verification`, `preview`, `overview`, `services`, `availability`, `media`, `offers`, `bookings`, `reservations`, `leads`, `inbox`, `reviews`, `campaigns`, `analytics`, `team`.
- **Unlinked / dead vendor pages:** **0**. **Server redirect stubs:** **0**.
- **Shared helpers:**
  - `src/features/vendor/statusModel.ts:8-161` — `resolveUnifiedBusinessLifecycle` (`draft`, `submitted`, `under_review`, `changes_requested`, `approved`, `live`, `suspended`, `closed`) and `resolveServiceStatusPresentation` (`draft`, `pending_review`, `rejected`, `published`, `paused`, `archived`).
  - `src/features/vendor/servicePrice.ts:3-17` — `parseServicePrice` validates currency decimals, converts to minor units, caps at int32 `2_147_483_647`.
  - `src/features/vendor/DynamicSchemaForm.tsx:14-169` — renders `blueprint.vendorFormSchema.fields` (`boolean`, `enum`, `number`, `date`, `text`).
  - `src/features/vendor/GeoCascadingSelects.tsx:37-245` — Country → State → City cascading selects with `"__custom__"` city fallback.
  - `src/features/vendor/SetupChecklistCard.tsx:18-166` — 6-step checklist (`account_verified`, `business_profile`, `documents`, `services`, `payout_details`, `submitted`).
  - **Unused Zod library:** `src/lib/businessValidation.ts` schemas are **not imported** by vendor portal forms (forms use inline manual validation).
- **Platform flag usage:**
  - `vendorRegistrationEnabled`: checked on `RoleGuard.tsx:63,138`, `vendor/page.tsx:65,168` (admin bypass `:170-179`), `VendorOnboardingWizard.tsx:87,600` (**no admin bypass**).
  - `vendorContactVerificationChannel` (`'email' | 'sms'`): checked on `vendor/account/page.tsx:36,48` and `VendorOnboardingWizard.tsx:88,222,365`.
  - `adsEnabled` and `marketplaceEnabled`: **not checked anywhere** in `(vendor)/` or `features/vendor/`.

---

## 2. Top-Level Vendor Screens (11 Routes)

### 2.1 `/vendor` — Vendor Hub
- **File:** `src/app/(vendor)/vendor/page.tsx` · **Status:** **Implemented / Feature-flagged** (`vendorRegistrationEnabled`)
- **Reached via:** Sidebar `"Vendor Hub"`, mobile bottom bar, subpage back links.
- **Who / Prerequisites:** `VENDOR` or `ADMIN`; authenticated session. When `!hasVendor`, renders onboarding/activation CTA (paused when `!vendorRegistrationEnabled` unless admin).
- **Fields & Validation:** Inline standalone register form (`!hasVendor`): `regEmail` (req), `regPassword` (req, min `8`), `regPhone` (opt). When `hasVendor`: verification chip filter (`ALL` / `VERIFIED` / `PENDING`), debounced search (`300ms`, listens to `'vendor-search'` DOM event & `?search=`), sort (`RECENT` / `NAME` / `LOCATION`), pagination (`limit: 20`).
- **States:** Loading skeletons; registration-paused screen; un-onboarded CTA/register form; empty listings / empty search; `bizError` retry via `ResponsiveDataView`. Incoming requests section hides when empty.
- **Saves / APIs:** `GET /vendor/session`, `/vendor/dashboard/summary`, `/vendor/businesses?view=summary`, `/vendor/organization`, `/vendor/wallet`, `/vendor/booking-requests?statusGroup=new&limit=5`, `/vendor/businesses/:id/setup-checklist`; `POST /vendor/session` (Quick Activate), `POST /vendor/register`, `PATCH /vendor/booking-requests/:id` (quick Approve/Decline — no decline reason modal).
- **Travelers see:** Nothing directly; `isPubliclyVisible` badge mirrors lifecycle.
- **Next:** Activate/register → `/vendor/onboarding?step=2`; Add listing → `/vendor/businesses/create`; Manage → `/vendor/businesses/:id`.
- **Caveats:** Calls `useVendorOrganization()` and `useVendorWallet()` even before `hasVendor` is true (`:114-115`).

### 2.2 `/vendor/onboarding` — Guided 6-Step Registration Wizard
- **File:** `src/app/(vendor)/vendor/onboarding/page.tsx` → `src/features/vendor/VendorOnboardingWizard.tsx` · **Status:** **Implemented / Feature-flagged** (`vendorRegistrationEnabled`, `vendorContactVerificationChannel`)
- **Reached via:** Hub CTAs, `RoleGuard`, `/vendor/account`, deep link `?step=1..6&businessId=...`. *(Not in sidebar.)*
- **Who / Prerequisites:** `TRAVELER`, `VENDOR`, or `ADMIN`. Steps 2–6 locked until `hasVendor` (`:511,516`).
- **Steps, Fields & Validation:**
  1. *Partner Account* (req): SSO `Activate Vendor Mode` (`POST /vendor/session`) OR standalone email/password (regex, `len >= 8`) + optional phone. **Bug:** lacks admin bypass on `vendorRegistrationEnabled` (`:600`).
  2. *Brand Profile* (req): `orgDisplayName` (req, min `2`), `orgLegalName` (opt), `orgBio` (opt). Blocked on `orgError`.
  3. *Verify Contact* (req for checklist, skippable via `"Verify Later & Continue"`): `effectivePhone` (if `sms`, min `5` chars; saves via `PATCH /vendor/me` first), `otpCode` (`/^\d{6}$/`). Displays `devOtp` if API returns it (`:807`).
  4. *First Listing* (req): select existing listing OR create form (`businessName` min `2`, `category` from master or 11-item `FALLBACK_CATEGORIES` missing `photographer`/`tour_guide`/`bakery`/`travel_agent`/`shop`, `GeoCascadingSelects` [**Bug `:160`: `countryName` hardcoded `'India'`**], `address` req, `listingPhone` min `5`, `listingEmail` regex, `description` opt).
  5. *Identity & KYC* (opt): read-only 3-tier overview, listing's `requiredDocuments`, `listingLaunch` blocker, CTA → `/vendor/businesses/:id/verification`.
  6. *Payouts & Launch* (opt): payout summary, CTA → `/vendor/payouts`, checklist table, Preview CTA, Finish → `/vendor`.
- **States:** Skeleton, `orgError`/`verifError` `RetryErrorState`, inline `stepError`, server-computed step badges.
- **Saves / APIs:** `POST /vendor/session`, `/vendor/register`, `/vendor/businesses`, `/vendor/phone/otp/send`, `/vendor/phone/otp/verify`; `PATCH /vendor/organization`, `/vendor/me`; `GET` session/me/org/businesses/payouts/verification.
- **Travelers see:** Drafts remain hidden until approved & live; brand profile feeds `/discover/org/[slug]` once live.
- **Next:** Auto-advances via `router.replace('/vendor/onboarding?step=N&businessId=...')`; `"register once / add another listing"` uses `/vendor/businesses/create` after onboarding.

### 2.3 `/vendor/bookings` — Global Booking Inbox
- **File:** `src/app/(vendor)/vendor/bookings/page.tsx` · **Status:** **Implemented**
- **Reached via:** Sidebar `"Bookings"`, mobile bar, Hub `"View all"`.
- **Who / Prerequisites:** `VENDOR` or `ADMIN` (backend enforces vendor ownership).
- **Controls / Fields:** Tabs `NEW` (`new`), `ACCEPTED` (`upcoming`), `PAST` (`past`); debounced search (`250ms`); pagination (`20`). Decline modal: optional free-text `declineReason` (no presets). Drawer shows full `priceBreakdown` (incl. commission, convenience fee, gateway fee, `travelerPays`, `hostReceives`), `requestedDates`, `customInputs`, masked traveler contact, merged Request+Reservation timeline.
- **States:** KPI strip, loading skeleton, `RetryErrorState`, empty state, decline modal inline error.
- **Saves / APIs:** `GET /vendor/booking-requests?statusGroup&search&page&limit=20`, `GET /vendor/booking-requests/:id`, `PATCH /vendor/booking-requests/:id` (`accept`/`decline`), `PATCH /vendor/reservations/:id/complete` (with fallback to `PATCH /booking-requests/:id { action: 'complete' }`).
- **Caveats:** Does **not** expose `Confirm & issue pass` or `Cancel` (unlike per-business Bookings). `"Message"` button links to `/vendor/inbox` without selecting a conversation.

### 2.4 `/vendor/businesses` — Portfolio Grid ("My Listings")
- **File:** `src/app/(vendor)/vendor/businesses/page.tsx` · **Status:** **Implemented**
- **Reached via:** Sidebar `"My Listings"`, mobile bar.
- **Controls:** Client-side search (name/city/category), chip filter (`ALL` / `VERIFIED` / `PENDING` via `lifecycle.isLiveOrApproved`).
- **States:** Skeleton, `EmptyState` (`Create Business` / `Reset Filters`). **Gap:** no error state UI when `useVendorBusinesses` fails.
- **Saves / APIs:** `GET /vendor/businesses` (unpaginated).
- **Preview Bug (`:157`):** `"Preview"` links to `/discover/business/${biz.id}?preview=vendor`, but `client-page.tsx` **ignores `?preview`**, relying solely on `isOwnedByCurrentUser` / `ownerMongoUserId === user._id`!

### 2.5 `/vendor/businesses/create` — Add Another Listing
- **File:** `src/app/(vendor)/vendor/businesses/create/page.tsx` · **Status:** **Implemented**
- **Reached via:** Sidebar `"New Listing"`, Hub `"Add listing"`, `/vendor/businesses` `"Add Business"`.
- **Fields & Validation:** `businessName` (req, min `2`), `category` (req, master or 11-item fallback missing `photographer`/`tour_guide`/`bakery`/`travel_agent`/`shop`), `description` (opt), `address` (req), `GeoCascadingSelects` (Country req, State opt, City req; **Bug `:92`: `countryName` hardcoded `'India'`**), `googleMapsUrl` (opt — **Bug `:43-59` vs `:373`**: placeholder shows OpenStreetMap `?mlat=&mlon=` URL, but parser only supports `/@lat,lng`, `q=`, `ll=`, `!3d!4d`!), `phone` (req, min `5`), `email` (req, regex). Unsaved-changes guard (`beforeunload` + capture click confirm).
- **States:** Inline `formError` + field errors (`normalizeApiError`), submitting spinner.
- **Saves / APIs:** `POST /vendor/businesses` → creates `Business` (`status: 'draft'`, `verificationStatus: 'pending'`, `kycState: 'DRAFT'`), auto-attaches to `VendorOrganization`, inserts owner `BusinessMember`.
- **Travelers see:** Nothing (private draft).
- **Next:** Redirects to `/vendor/businesses/${newId}` (or `/vendor` if ID missing).

### 2.6 `/vendor/inbox` — Global Inbox & Lead Activity
- **File:** `src/app/(vendor)/vendor/inbox/page.tsx` · **Status:** **Partial**
- **Reached via:** Sidebar `"Inbox & Leads"`, mobile bar, `/vendor/bookings`.
- **Controls:** Tabs `messages` / `leads`; listing chip filter (`ALL` or business ID when `businesses.length > 1`).
- **States:** Skeleton, `RetryErrorState`, `EmptyState`.
- **Saves / APIs:** `GET /vendor/businesses`, `GET /vendor/inbox/conversations(?businessId)`, `GET /vendor/businesses/:id/leads`.
- **Gap (`:41-42`):** On `Lead Activity` with `"All Listings"` selected, it silently queries **`businesses[0]?.id` only** — does not aggregate leads across listings.
- **Next:** Thread → `/vendor/inbox/${conv.id}`; lead → `/vendor/businesses/${lead.businessId}/leads`.

### 2.7 `/vendor/inbox/[id]` — Conversation Thread
- **File:** `src/app/(vendor)/vendor/inbox/[id]/page.tsx` · **Status:** **Implemented** *(minor UX gaps)*
- **Reached via:** `/vendor/inbox` thread click, deep link, or broken traveler jump (`?asTraveler=1|true` switches hooks to traveler endpoints, **blocked by `VendorShell` `RoleGuard` for non-vendor travelers!**).
- **Fields & States:** `draft` text input (empty trimmed ignored; no max length). Skeleton, `RetryErrorState`, `EmptyState`. **Gaps:** no send error banner; does **not** call `markInboxRead`.
- **Saves / APIs:** `GET`/`POST /vendor/inbox/conversations/:id/messages` (or `/discover/traveler/conversations/:id/messages` when `asTraveler`).

### 2.8 `/vendor/organization` — Operator Organization Profile
- **File:** `src/app/(vendor)/vendor/organization/page.tsx` · **Status:** **Implemented**
- **Reached via:** Sidebar `"Organization"`, `/vendor/account`, onboarding.
- **Fields & Validation:** Logo (`image/jpeg,png,webp`, uploaded on submit before `PATCH`), `displayName`, `legalName`, `slug` (no regex check), `yearsActive` (`min: 1`), `bio`. Requires at least one of `displayName`/`legalName` (`:67`).
- **States:** Skeleton, `RetryErrorState` (blocks editing), `NEW PROFILE` / `legalStatus` badge.
- **Saves / APIs:** `POST /vendor/organization/logo/upload` (`FormData`), `PATCH /vendor/organization`. Note: if logo uploads then `PATCH` fails, `logoUrl` remains updated locally.
- **Travelers see:** `"Public Portfolio"` → `/discover/org/${orgModel.slug}` (logo, legalName, bio, aggregateRating, totalVerifiedReviews, yearsActive, live businesses).

### 2.9 `/vendor/payouts` — Payouts, Escrow, Step-Up, GST & Invoices
- **File:** `src/app/(vendor)/vendor/payouts/page.tsx` · **Status:** **Partial**
- **Reached via:** Sidebar `"Payouts & Tax"`, `/vendor/account`, onboarding Step 6.
- **Who / Prerequisites:** `VENDOR` / `ADMIN` to view; **`requireVendorOwner`** + `wakeru_payout_stepup` cookie for `PUT /payouts` and `POST /payouts/batch`.
- **Fields by Region:**
  - Common: `payoutSchedule` (`daily`/`weekly`/`monthly`, default `'weekly'`), `accountHolderName` (defaults `'Partner Account'` if blank at `:131`), `bankName`.
  - **`IN`:** `upiId`, `accountNumber` (masked placeholder), `ifscCode`, `razorpayLinkedAccountId`. Needs `upiId` OR `razorpayLinkedAccountId` OR (`accountNumber` + `ifscCode`). No regex check.
  - **`US` / `EU` / `SEA`:** `iban`, `swiftCode`, `bankCountry`, `payoutCurrency`, `stripeConnectedAccountId`. **Gap:** validation text cites `"IBAN/Account Number"`, but **no `accountNumber` input is rendered**!
- **Step-Up Modal (`POST /api/v1/vendor/payouts/step-up`):** Triggered on `403`/`STEP_UP_REQUIRED`. Three modes: Firebase password (`idToken`), Google popup (`idToken`), partner password (`password`), OR `confirmEmail` + `'CONFIRM'` (**Security gap:** BFF route accepts `confirmEmail`+`'CONFIRM'` for *any* vendor, even standalone passworded accounts!).
- **Withdraw Balance:** Calls `POST /vendor/payouts/batch` with **empty body `{}`** (no partial withdrawal amount UI). Backend creates `PayoutBatch` immediately marked `PAID_OUT` with **zero gateway transfer call**!
- **GST / Invoices / Ledger:** Independent `RetryErrorState` per section; `Available Payout`, `Held in Escrow`, `Completed` KPIs; GST/SAC statement (no date-range filter UI; hardcoded fallback **`SAC 998552`**); GST invoices modal (hardcoded **`SAC 998559`** & **`GST (18%)`** even outside India; print uses `window.print()`); paginated Wallet Ledger (`limit: 20`).
- **Travelers see:** Nothing directly (affects `WAKERU_COLLECTED` listing submission blocker).

### 2.10 `/vendor/support` — Partner Support Tickets
- **File:** `src/app/(vendor)/vendor/support/page.tsx` · **Status:** **Implemented**
- **Reached via:** Sidebar `"Support"`.
- **Controls / Fields:** Status chips (`ALL`/`open`/`awaiting_user`/`resolved`/`closed`), pagination (`20`). Create modal: `category` (`kyc`/`payout`/`booking_dispute`/`listing`/`technical`/`other`), `priority` (`low`/`normal`/`high`/`urgent`), `businessId` (opt, dropdown capped at `50`), `subject` (min `4`), `description` (min `10`). Omits `bookingRequestId` selector despite API support. Thread modal: reply (`>= 2` chars, sends `clientMessageId`), `"Mark Closed"` (**no `onError` toast** on close).
- **States:** Skeleton, `RetryErrorState` (list & detail), `EmptyState`.
- **Saves / APIs:** `GET/POST /vendor/support/tickets`, `GET /vendor/support/tickets/:id`, `POST .../messages`, `PATCH .../close`.

### 2.11 `/vendor/account` — Partner Account & Contact Verification
- **File:** `src/app/(vendor)/vendor/account/page.tsx` · **Status:** **Implemented / Feature-flagged** (`vendorContactVerificationChannel`)
- **Reached via:** Sidebar `"Account"`.
- **Fields / Validation:** `effectivePhone` (saves via `PATCH /vendor/me`), `otpCode` (`/^\d{6}$/`). Displays `devOtp` when API returns it (`:214`). Includes `RegionalSettingsCard compact`, quick links (`/vendor/onboarding`, `/vendor/organization`, `/vendor/payouts`, `/appearance`), Traveler Mode switch, Sign Out.
- **States:** Verified/Pending badge for active channel (`email` or `sms`); loading buttons; toast errors. **Gap:** no query error state UI.
- **Saves / APIs:** `GET /vendor/session`, `/vendor/me`, `/vendor/organization`; `PATCH /vendor/me`; `POST /vendor/phone/otp/send`, `/vendor/phone/otp/verify`.

---

## 3. Per-Business Screens (16 `[id]` Routes — All in `BusinessNavTabs.tsx`)

### 3.1 `/vendor/businesses/[id]` — Details & Map Pin
- **File:** `src/app/(vendor)/vendor/businesses/[id]/page.tsx` · **Status:** **Implemented**
- **Fields:** Edit modal (`editName` req, `editAddress` req, `editGeo` [**Bug `:113-118`**: initializes `countryIso2:''`, `stateCode:''`], `editDesc` opt). Cannot edit `phone`, `email`, `whatsapp`, `websiteUrl`, `category`, or `googleMapsUrl` here. `#map-pin` section (`ListingMapPin`): `LeafletMap` click-to-pin + `lat` (`[-90,90]`, non-`0,0`), `lng` (`[-180,180]`); **redirects immediately to `/overview` without toast** (`:372`).
- **Controls:** `Pause Listing` / `Open Listing` (`PATCH { isOpen, status }` — **no `onError` handler** `:173-193`), `Preview`, KYC CTA (checks only `=== 'VERIFIED'`, ignoring `APPROVED_LIVE`/`APPROVED`), 5 quick-link cards (`:260` labels all `offers.length` as "active").
- **States:** Skeleton, `EmptyState("Business Not Found")` (no fetch error UI).
- **Saves / APIs:** `GET /vendor/businesses/:id` (+ `services`, `offers`, `booking-requests`, `reviews`, `leads`), `PATCH /vendor/businesses/:id`.

### 3.2 `/vendor/businesses/[id]/verification` — KYC & Listing Payment Mode
- **File:** `src/app/(vendor)/vendor/businesses/[id]/verification/page.tsx` · **Status:** **Implemented**
- **Fields:**
  - `listingPaymentMode` select (**only screen that configures it**): `DIRECT` (*"Pay at host or request a quote"*) or `WAKERU_COLLECTED` (*"Wakeru collects payments"*). Disabled when `!launch || isUnderReview || isVerified`.
  - Dynamic `requiredDocuments[]` uploads (`pdf/jpeg/png/webp`, max `10MB`, staged immediately — **lost on reload before Submit!**) + optional future-only `expiryDate`. `"View Secure Copy"` opens signed URL (`600s` TTL).
- **States:** Skeleton, `RetryErrorState`, doc badges (`VERIFIED`/`REJECTED`/`UNDER_REVIEW`/`MISSING`/`Staged`), `rejectionNote`, `historyList`. Submit disabled while `launchBlocker`, `missingDocKeys.length > 0`, or uploading (does not explicitly check `isUnderReview`/`isVerified`).
- **Saves / APIs:** `PATCH /vendor/businesses/:id { listingPaymentMode }`, `POST .../verification/documents/upload`, `GET .../documents/:docId/signed-url`, `POST .../verification { documents, enforceRequiredDocs: true }`.
- **Next:** Moves listing to `under_review` / `UNDER_REVIEW` → appears in Admin `/admin/businesses`.

### 3.3 `/vendor/businesses/[id]/preview` — In-Portal Preview
- **File:** `src/app/(vendor)/vendor/businesses/[id]/preview/page.tsx` · **Status:** **Implemented**
- **Purpose:** Read-only simulation (no forms). Displays lifecycle banner, `checklist.nextStep` CTA, cover/address/contact/description, amenities, **all** media (with `APPROVED`/`REJECTED`/`PENDING` badges), **all** non-archived services (with status badges & `instantBook` vs `Request to Book`).
- **Preview vs Live Traveler View (`src/app/(traveler)/discover/business/[id]/client-page.tsx`):** Preview shows drafts, unapproved media, and unpublished services with no booking/chat controls. `"Open Public URL"` appears only when `lifecycle.isLiveOrApproved`.

### 3.4 `/vendor/businesses/[id]/overview` — Overview, Completeness & Amenities
- **File:** `src/app/(vendor)/vendor/businesses/[id]/overview/page.tsx` · **Status:** **Implemented**
- **Controls:** `SetupChecklistCard`, verification banner, freshness badges (`priceFresh`, `availabilityFresh`, `verificationFresh`), completeness score & `missingFields`, 4 KPI cards, 4 action links, Amenities & Tags chip picker (`Save Amenities`, **calls `useMasterAmenities()` without category filter** `:73`).
- **States:** Text loading; **no error UI** on overview/completeness/verification/checklist/freshness/amenities (only `useBusinessMasterItems` shows retry).
- **Saves / APIs:** `GET /vendor/businesses/:id/{overview,completeness,verification,setup-checklist,freshness}`, `GET /master/businesses/:id/items`, `GET /master/amenities`, `PUT /master/vendor/businesses/:id/master-items`.

### 3.5 `/vendor/businesses/[id]/services` — Services, Pricing & Inventory
- **File:** `src/app/(vendor)/vendor/businesses/[id]/services/page.tsx` · **Status:** **Implemented** *(partial edit form)*
- **Create Form:** `serviceName` (req, min `2`), `serviceType` (filtered via `useServiceTypes` / `CATEGORY_TO_SERVICE_TYPE_VALUES`), `sellingCurrency` (from `getGeoCountries()`, default `'INR'`), `price` (`parseServicePrice`, allows `0` = on-request), `priceUnit` (req, master units filtered by category+serviceType), `maxCapacity` (opt int `>= 1`, default `'2'`), `imageUrl` (opt `http(s)://`), `description`, Facilities chips (**hardcoded `CATEGORY_FACILITIES_MAP`**, NOT `masterAmenities` which is only shown as a count `:742-745`!) + custom amenity, `DynamicSchemaForm(blueprint?.vendorFormSchema)` (`totalUnits` validated `1..500`), `Save Draft` vs `Publish Service` / `Submit Service for Review`.
- **Edit Drawer:** `serviceName`, `basePriceMinor`, `priceUnit` (**Bug `:290-297`**: ignores `backendPriceUnits`, uses hardcoded `MASTER_PRICE_UNITS`!), `maxCapacity`, **`totalInventory` (shown only when `serviceType === 'room'`, `:958,1059`)**, `description`, `isAvailable` (**Bug `:993-994`**: sends `status: 'published'` whenever checked, even on `pending_review`/`rejected` services!). **Missing in Edit:** `imageUrl`, `facilities`, `currency`, `serviceType`, blueprint `attributes`.
- **Saves / APIs:** `POST /vendor/businesses/:id/services`, `PATCH /vendor/services/:id`, `POST /vendor/services/:id/submit`, `DELETE /vendor/services/:id` (hard delete), `GET /services/businesses/:id/manage`, `GET /master/{units,amenities,blueprints,geo/countries}`.
- **Hybrid Approval:** Live businesses auto-publish services (`published`); unverified businesses enter `pending_review`.

### 3.6 `/vendor/businesses/[id]/availability` — Availability Overrides & Time Slots
- **File:** `src/app/(vendor)/vendor/businesses/[id]/availability/page.tsx` · **Status:** **Partial**
- **Two panels (both rendered unconditionally for every category):**
  1. *Date-Range Block & Rate Override:* `selectedServiceId` (`""` = all), `startDate` (req), `endDate` (`>= startDate`), `isBlocked` (default `true`), else `priceOverrideMajor`, `unitsOverride` (no `min`/int check), `note`. Client overlap check (`:132-149`). List + `Remove`.
  2. *Scheduled Time Slots:* `slotDate` (req), `totalSeats` (req, min `1`, default `8`), `startTime` (plain `text`, default `'09:00'`, no HH:mm regex), `endTime` (plain `text`, default `'11:00'`). Hardcodes `isBlocked: false`. **No UI to block, edit, or delete existing slots.**
- **States:** Manual `useEffect` fetch for services/overrides (React Query for slots only); inline feedback/error.
- **Saves / APIs:** `GET/POST /vendor/businesses/:id/availability-overrides`, `DELETE /vendor/availability-overrides/:id`, `GET/POST /vendor/services/:serviceId/time-slots`.

### 3.7 `/vendor/businesses/[id]/media` — Media Gallery
- **File:** `src/app/(vendor)/vendor/businesses/[id]/media/page.tsx` · **Status:** **Implemented**
- **Fields & Actions:** Upload file (`jpeg/png/webp/mp4`, max `10MB`) or external `https://` URL, `mediaType` (`image`/`cover`/`logo`/`video`), `altText`, `isCover`. Actions: `Up`/`Down` reorder (optimistic + rollback), `Set Cover` (shared pending spinner lights up all cards), `Delete` (confirm dialog). No caption/type edit. Displays `moderationStatus` (`PENDING`/`APPROVED`/`REJECTED` + reason).
- **Saves / APIs:** `GET/POST /vendor/businesses/:id/media`, `POST .../media/upload`, `PATCH .../media/reorder`, `PATCH /vendor/media/:id/cover`, `DELETE /vendor/media/:id`.

### 3.8 `/vendor/businesses/[id]/offers` — Promotional Offers
- **File:** `src/app/(vendor)/vendor/businesses/[id]/offers/page.tsx` · **Status:** **Partial**
- **Fields:** `title` (req; edit min `2`), `discountType` (`PERCENTAGE` / `FIXED_AMOUNT` — **hardcoded `₹` label** `:247,499`), `discountValue` (`> 0`, `<= 100` if `%`), `description`. Create hardcodes `status: 'active'`. **Missing inputs:** `terms`, `redemptionInstructions`, `startAt`, `endAt`, `currency`.
- **Actions:** `Pause`/`Activate`, `Edit Offer`, `Delete` (confirm dialog). Manual `useEffect` fetch; no `RetryErrorState`.
- **Traveler note:** Discover page renders only `title`, `discountType`, `description` (no value/redemption/apply!). Backend returns ALL offers regardless of `status` (`advertisement.repository.ts:172`).

### 3.9 `/vendor/businesses/[id]/bookings` — Per-Business Bookings
- **File:** `src/app/(vendor)/vendor/businesses/[id]/bookings/page.tsx` · **Status:** **Implemented**
- **Controls:** Filter pills (`ALL`, `REQUESTED`, `ACCEPTED`, `DECLINED`, `CANCELLED`, `EXPIRED`, `COMPLETED`), pagination (`20`). **No search input.**
- **Actions (Drawer):** `REQUESTED`/`PENDING` → `Decline` (4 preset radio reasons + `Other`) or `Accept request`; `ACCEPTED` → `Cancel` or **`Confirm & issue pass`** (`action: 'confirm'`); `CONFIRMED` → `Mark completed`. Price breakdown omits commission/gateway/hostReceives.
- **Saves / APIs:** `GET /vendor/businesses/:id/booking-requests`, `PATCH /vendor/booking-requests/:id`, `PATCH /vendor/reservations/:id/complete`.

### 3.10 `/vendor/businesses/[id]/reservations` — Reservations & Digital Keys
- **File:** `src/app/(vendor)/vendor/businesses/[id]/reservations/page.tsx` · **Status:** **Partial**
- **Controls:** Pagination (`20`), `Details` drawer, `Check-In Complete` (`confirmed`/`accepted`).
- **Fulfillment payload (read-only):** `OTP_START_END` (prompt + vehicle model/plate; **no OTP input/verify**), `VAULT_UNLOCK` (`vaultPin` + Copy + `wifiSsid`), `QR_CHECKIN` (`qrReference` + `meetingPoint`), fallback `digitalKey.pin` + `doorName`. **No UI to edit/provision keys or `DELIVERY_PROOF`.**
- **Saves / APIs:** `GET /vendor/businesses/:id/reservations`, `GET /vendor/reservations/:id`, `PATCH /vendor/reservations/:id/complete`.

### 3.11 `/vendor/businesses/[id]/leads` — Inquiries & Leads
- **File:** `src/app/(vendor)/vendor/businesses/[id]/leads/page.tsx` · **Status:** **Partial**
- **Controls:** Client loop `fetchAllBusinessLeads` fetches up to `50 × 50 = 2,500` leads; client-side filter (`all`/`new`/`contacted`/`interested`/`converted`/`closed`), search, pagination (`20`). Drawer actions: `WhatsApp` (`wa.me`), `Email` (`mailto:`), `Mark contacted` (from `new`), `Mark converted` (from `contacted`/`interested`). **Missing:** `interested`/`closed` buttons & `vendorNotes` editor.
- **Saves / APIs:** `GET /vendor/businesses/:id/leads?page&limit=50`, `PATCH /vendor/leads/:id/status`.

### 3.12 `/vendor/businesses/[id]/inbox` — Per-Business Inbox
- **File:** `src/app/(vendor)/vendor/businesses/[id]/inbox/page.tsx` · **Status:** **Partial**
- **Controls:** Split-pane threads + reply (`draft`); calls `markInboxRead` on select (errors swallowed). **Gap:** no error handling/UI for message load or send failures (`:88-94,101-115`).
- **Saves / APIs:** `GET /vendor/inbox/conversations?businessId=:id`, `GET/POST .../messages`, `PATCH .../read`.

### 3.13 `/vendor/businesses/[id]/reviews` — Reviews & Replies
- **File:** `src/app/(vendor)/vendor/businesses/[id]/reviews/page.tsx` · **Status:** **Implemented**
- **Controls:** Client loop `fetchAllBusinessReviews` (max `2,500`); filter (`ALL`/`UNREPLIED`/`REPLIED`), pagination (`20`). One-time reply (`maxLength: 2000`; no edit/delete/report/provenance filter).
- **Saves / APIs:** `GET /vendor/businesses/:id/reviews`, `POST /vendor/reviews/:id/reply`.

### 3.14 `/vendor/businesses/[id]/campaigns` — Campaigns / Boost Ads
- **File:** `src/app/(vendor)/vendor/businesses/[id]/campaigns/page.tsx` · **Status:** **Partial**
- **Controls:** 2-step draft flow (`Review Cost Summary` → `Confirm & Create Draft`). **Ignores `adsEnabled` flag.** Fields: `name` (min `2`), `dailyBudget` (default `'500'`, `>= 100` minor), `totalBudget` (default `'3500'`, `>= dailyBudget`), `startDate`/`endDate` (`end > start`). Currency comes from `useRegionStore.currency`, not business currency. **Missing fields:** `campaignType`, `billingModel`, `unitBidMinor`, `placements`, `targetCities`, `targetCategoryIds`, `targetMasterItemIds`.
- **Actions:** `draft → pending_review`, `active → paused`, `paused → active`. No actions for `rejected`/`completed`/`budget_exhausted`; no edit/delete.
- **Saves / APIs:** `GET/POST /vendor/businesses/:id/campaigns`, `PUT /vendor/campaigns/:id/status`.

### 3.15 `/vendor/businesses/[id]/analytics` — Listing Analytics
- **File:** `src/app/(vendor)/vendor/businesses/[id]/analytics/page.tsx` · **Status:** **Implemented**
- **Controls:** Timeframe (`7d`/`30d`/`90d`/`1y`, default `'30d'`), client CSV export (enabled only when metrics non-null & fresh). 4 KPI cards, CSS-bar Discovery Funnel, Top Feeder Markets, Daily Visibility & Ad Performance.
- **Saves / APIs:** `GET /vendor/businesses/:id/analytics?timeframe`, `GET /vendor/businesses/:id?view=summary`.

### 3.16 `/vendor/businesses/[id]/team` — Team & Roles
- **File:** `src/app/(vendor)/vendor/businesses/[id]/team/page.tsx` · **Status:** **Partial**
- **RBAC:** **Only** vendor screen checking `roster?.actorRole === 'owner'` (`:50`). Owners see invite form (`inviteEmail`, `inviteRole: 'staff' | 'manager'`), role select, and `Remove` (confirm dialog). **Missing:** suspend/unsuspend toggle (`status: 'active' | 'suspended'`), owner transfer, granular permissions editor.
- **Saves / APIs:** `GET/POST /vendor/businesses/:id/members`, `PATCH/DELETE /vendor/businesses/:id/members/:memberId`.

---

## 4. Vendor BFF Routes (`wakeru-web/src/app/api/v1/vendor/`)

| BFF Route | Methods | Upstream Path / Behavior | Used by Web UI? | Status |
| --- | --- | --- | --- | --- |
| `session/route.ts` | `GET, POST` | `/vendor/session` (`GET` falls back to `/vendor/me` on `vendorToken`-only and **hardcodes `vendorRegistrationEnabled: true`** at `:27`; strips `token` into cookie). | Yes | Implemented |
| `me/route.ts` | `GET, PATCH` | `/vendor/me` | Yes | Implemented |
| `businesses/route.ts` | `GET, POST` | `/vendor/businesses` | Yes | Implemented |
| `businesses/[id]/route.ts` | `GET, PUT, PATCH` | `/vendor/businesses/${id}` (`PUT` unused) | Yes | Implemented |
| `businesses/[id]/analytics/route.ts` | `GET` | `/vendor/businesses/${id}/analytics` | Yes | Implemented |
| `businesses/[id]/leads/route.ts` | `GET` | `/vendor/businesses/${id}/leads` | Yes | Implemented |
| `businesses/[id]/bookings/route.ts` | `GET` | `/vendor/businesses/${id}/booking-requests` | **No** (catch-all used) | Alias / Unused |
| `bookings/[id]/accept/route.ts` | `POST` | `PATCH /vendor/booking-requests/${id}` `{ action: 'accept' }` | **No** | Alias / Unused |
| `bookings/[id]/decline/route.ts` | `POST` | `PATCH /vendor/booking-requests/${id}` `{ action: 'decline', reason }` | **No** | Alias / Unused |
| `bookings/[id]/complete/route.ts` | `POST` | `PATCH /vendor/booking-requests/${id}` `{ action: 'complete' }` | **No** | Alias / Unused |
| `reservations/[id]/complete/route.ts` | `PATCH, POST` | `/vendor/reservations/${id}/complete` (backend only registers `PATCH`) | Yes (`PATCH`) | Implemented |
| `payouts/route.ts` | `GET, PUT, PATCH` | `PUT`/`PATCH` require valid `wakeru_payout_stepup` cookie; strip step-up fields; clear cookie on `<400`. | Yes (`GET`, `PUT`) | Implemented |
| `payouts/step-up/route.ts` | `POST` | Verifies `idToken`, `password`, or `confirmEmail`+`'CONFIRM'` (**works even for non-SSO accounts!**); sets `300s` cookie. | Yes | Implemented (security gap) |

All other vendor API calls flow through catch-all `src/app/api/v1/[...path]/route.ts`.

---

## 5. Hotel vs Quote-Only Photographer vs Scheduled Activity

| Dimension | Hotel / Stay (`hotel`, `resort`, `homestay`, `hostel`, `stay`) | Quote-Only Photographer (`photographer`) | Scheduled Activity / Tour (`tour_guide`, `tour_operator`, `activity_provider`) |
| --- | --- | --- | --- |
| **Create/Onboarding fallback categories** (`create/page.tsx:29-41`, `VendorOnboardingWizard.tsx:60-72`) | Present (`hotel`, `resort`, `homestay`, `hostel`). | **Absent** (only in master bootstrap / `masterFallback.ts:808-817`). | Partial (`tour_operator`, `activity_provider`; **missing `tour_guide`**). |
| **Allowed `serviceType`s** (`serviceCatalog.ts:20-44`) | `room`, `package`, `activity` (`resort` adds `tour`), `other`. | `package`, `activity`, `other`. | `tour`, `activity`, `package`, `other`. |
| **Label overrides** (`serviceCatalog.ts:46-70`) | `hotel`/`resort`: `package` → "Stay Package" (`per night`); `homestay`: "Entire Home Package". | None. | None. |
| **Blueprint intent** (`ServiceBlueprintService.ts:104-383`) | `hotel`/`resort`: `DATE_RANGE` / `PER_DURATION` / `QR_CHECKIN` / `INSTANT_BOOK` / `moderate_72h`. `homestay`: `VAULT_UNLOCK` / `REQUEST_TO_BOOK`. | `QUOTE_MILESTONE` / `VENDOR_QUOTE` / `DELIVERY_PROOF` / `QUOTE_FIRST` / `moderate_72h`. | `tour_guide`: `TIME_SLOT` / `PER_PERSON_OR_UNIT` / `QR_CHECKIN` / `INSTANT_BOOK` / `flexible_24h`. `tour_operator`: `FLAT_PACKAGE` / `REQUEST_TO_BOOK` / `moderate_72h`. |
| **Services Form UI** (`services/page.tsx`) | Edit drawer shows `totalInventory` ("Sellable rooms / units") **only for `serviceType === 'room'`**. Extra fields via `DynamicSchemaForm`. | **No quote-only UI branch.** Still asks for `price >= 0` + `priceUnit`. Does not read `QUOTE_FIRST` or `VENDOR_QUOTE`. | Same generic form + `DynamicSchemaForm`; hardcoded facility chips for `activity`/`tour`. |
| **Availability Tab** (`availability/page.tsx`) | Shows **both** Date-Range Overrides and Time Slots unconditionally. | Shows **both** panels unconditionally. | Shows **both** panels unconditionally. |
| **Required KYC docs** (blueprint + `ListingLaunchPolicy`) | `hotel`/`resort`: `id_proof`, `trade_license`, `property_deed` (+ `payout_kyc` if `WAKERU_COLLECTED`). `homestay`: adds `police_noc`. | `id_proof` (+ `payout_kyc` if `WAKERU_COLLECTED`). | `tour_guide`: `id_proof`, `tourism_permit`. `tour_operator`: adds `trade_license`. |
| **Reservations UI** (`reservations/page.tsx`) | Displays `VAULT_UNLOCK` (`vaultPin` + Wi-Fi), `QR_CHECKIN`, or `digitalKey.pin` (read-only). | Same generic display (**no `DELIVERY_PROOF` / milestone UI**). | `QR_CHECKIN` (`qrReference` + `meetingPoint`) or `OTP_START_END` (read-only; no OTP entry). |
| **Traveler Discover UI** (`discover/business/[id]/client-page.tsx`) | Default `DATE_RANGE` check-in/out + live availability check. | Shows "Custom packages available on request" if `services.length === 0`; `"Quote on request"` when `priceMajor === 0`. No milestone quote flow. | Shows slot dropdown when `schedulingMode === 'TIME_SLOT' && timeSlots.length > 0`. |
| **Backend Runtime Booking Execution** (`BookingRequestService.ts:458-490`) | Maps to `STAY` (`DATE_RANGE` / `PER_DURATION`), starts as `status: 'pending'` (no `INSTANT_BOOK` auto-confirm). | **Divergence:** not matched by `deriveBookingTypeFromCategory`, so **falls back to `STAY` (`DATE_RANGE`/`PER_DURATION`)** unless `bookingType` passed! No quote-milestone workflow runs. | Maps to `ACTIVITY`, starts as `status: 'pending'` (no `INSTANT_BOOK` auto-confirm). |
