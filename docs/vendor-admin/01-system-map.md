# 01 — System Map

> Grounded in `wakeru-web` (`e9a4a07`), `wakeru` (`41e14aa`), and `TripSplitNative` (`ad458a9`). Statuses reflect static code inspection only; staging/runtime deployment state is **Unverified** unless explicitly noted.

---

## 1. App Boundaries

| App / Repo | Stack | Role in Vendor & Admin Ecosystem | Boundaries & Notes |
| --- | --- | --- | --- |
| `wakeru-web` | Next.js `16.3.8` (App Router), React `19.2.8`, TypeScript, Tailwind CSS v4, TanStack Query v5, Zustand v5, Zod v4, Leaflet | Same-origin **BFF + Web UI** hosting Traveler `(traveler)`, Vendor `(vendor)`, Admin `(admin)`, public auth/landing, OAuth/MCP consent, and `/api/v1/*` proxy handlers. | Calls `wakeru` server-to-server via `WAKERU_API_BASE_URL` (fallback `https://wakeru.onrender.com/api/v1`). No direct browser calls to `wakeru.onrender.com`. |
| `wakeru` | Node.js, Express `4.18`, TypeScript, Prisma `5.22`, PostgreSQL, Redis/ioredis, Bull, Socket.IO, Firebase Admin | **Authoritative API, DB, Cron Worker, & WebSocket server.** Mounts marketplace routers under `/api/v1/discover`, `/api/v1/vendor`, `/api/v1/admin`, `/api/v1/master`, `/api/v1/services`, `/api/v1/community`, plus legacy re-mounts `/api/v1/advertisement` and `/api/v1/local`. | Runs two processes: `dist/server.js` (HTTP + Socket.IO) and `dist/worker.js` (cron + Bull `receipt-ocr`). Note: `server.ts` does **not** start cron jobs directly; `worker.ts` does. |
| `TripSplitNative` | React Native / Expo monorepo (`apps/mobile`, `packages/domain`, `packages/platform`) | **Traveler & in-app Vendor/Admin mobile client.** Consumes the exact same REST endpoints directly with `Authorization: Bearer <accessToken>` + `X-Region-Code`. | Has **no** seasonal theme integration (`/config/seasonal-theme*`), omits `vendorRegistrationEnabled` and `vendorContactVerificationChannel` flags, and lacks several web vendor/admin/master endpoints (see [06-api-and-data-reference.md](./06-api-and-data-reference.md#9-shared--legacy-contract-differences-tripsplitnative-vs-wakeru-web-vs-wakeru)). |
| `TripSplit` *(excluded)* | Legacy Expo app | Present in `D:\Split\New\TripSplit` outside active scope. | Not inspected for this documentation pass. |

---

## 2. Portal Entry Points

### Web (`wakeru-web`)
| Entry Point | Route / File | Who Reaches It | Gate |
| --- | --- | --- | --- |
| Public Landing | `/` (`src/app/(traveler)/page.tsx`) | Anyone | Public; renders seasonal theme via `ThemeBackdrop` (`Hero.tsx:145`). |
| Auth Screens | `/login`, `/register`, `/forgot-password`, `/two-factor`, `/verify-email`, `/set-password`, `/auth/action` | Guests / pending users | Middleware redirects authenticated users away from `GUEST_ONLY_PATHS` (`/login`, `/register`, `/forgot-password`) unless `?force=1`. |
| Traveler Marketplace | `/discover` (alias `/explore`), `/discover/business/[id]`, `/discover/business/[id]/review`, `/discover/org/[slug]`, `/bookings`, `/bookings/[id]`, `/reservations/[id]`, `/compare`, `/saved`, `/plans` | Authenticated travelers | `src/middleware.ts:11-41` covers `/bookings`, `/reservations`; `(traveler)/layout.tsx:49-58` (`TravelerShell`) forces login on all `(traveler)` routes except `/` and `/trips/join*`. |
| Vendor Portal | `/vendor`, `/vendor/onboarding`, `/vendor/**` (27 pages) | Vendors & Admins (and Travelers on `/vendor/onboarding`) | Middleware checks cookie presence only (`wakeru_access_token`, `wakeru_refresh_token`, or `wakeru_vendor_token`). `VendorShell.tsx:83-91` applies client `RoleGuard`. |
| Admin Console | `/admin`, `/admin/**` (17 pages) | `admin` / `superadmin` | `src/middleware.ts` checks cookie presence; `(admin)/layout.tsx:10-29` runs `verifyAdminFromServerCookies()` (**fail-open SSR when backend unreachable**); `AdminShell.tsx:358` applies client `RoleGuard(['ADMIN'])`. |
| Swagger API Docs | `/admin/api-docs` (page) + `/api-docs/[[...path]]` (proxy) | `admin` / `superadmin` in web BFF; **unauthenticated on Express** | `wakeru/src/app.ts:240-256` serves `/api-docs` and `/api-docs.json` **in every environment with no auth**. Web proxy (`src/app/api-docs/[[...path]]/route.ts`) enforces `verifyAdminFromTokens` and forwards no cookies. |
| Dev Diagnostics | `/dev/logs`, `/dev/tokens` (`wakeru-web`), `/api/v1/dev/logs` (`wakeru`) | Open in non-prod; `admin`/`superadmin` in prod on backend | **Not linked** from `AdminShell.tsx`. |

### Cross-Portal Jump Links in `wakeru-web`
- `src/design-system/components/AppSidebar.tsx:468,685`: shows `/admin` when `isAdminUser(user)`; embeds `ModeSwitch` (`:647`).
- `src/design-system/components/GlobalHeader.tsx:315-318,336-352`: user dropdown **always** renders `/vendor` (`Partner Portal`), conditionally renders `/admin`, and offers `Switch to Business/Traveler` when `hasVendorAccount`.
- `src/design-system/components/ModeSwitch.tsx:45-50`: hidden when `!marketplaceEnabled`; shows `"Become a Host / Partner"` → `/vendor` if `!hasVendorAccount && (vendorRegistrationEnabled || isAdminUser)`.
- `src/app/(traveler)/profile/ProfileClient.tsx:374-406`: renders `ModeSwitch`, `Open Business Home`, and `Open Admin Console`.

---

## 3. Web-to-API Request & Auth Flow

```mermaid
flowchart TB
    Browser["Browser (wakeru-web client)"]
    Mobile["TripSplitNative\n(Expo RN Client)"]
    MW["Next.js middleware.ts\n(cookie presence check only)"]
    BFF_V["/api/v1/vendor/**\n(13 route handlers)"]
    BFF_A["/api/v1/admin/** &\n/api/v1/master/admin/**\n(adminGuard.ts fail-closed)"]
    BFF_C["/api/v1/[...path]\n(UNFILTERED catch-all proxy!)"]
    BFF_Auth["/api/v1/auth/**\n(login, register, me, refresh, 2FA)"]
    SSR["SSR Direct Fetches\n(generateMetadata, sitemap.ts,\n/admin/api-docs probe)"]
    API["wakeru Express API\n(regionContextMiddleware)"]
    CORE[("Core PostgreSQL\nschemas: control, tripsplit")]
    SHARD[("Regional Marketplace PG\nIN / EU / US / SEA\nschema: public")]
    REDIS[("Redis\n(flags, sessions, cache,\ncron locks, Bull)")]
    EXT["External Services\n(Firebase, Cloudinary, Twilio,\nEmail, Razorpay, Stripe, FX)"]

    Browser --> MW
    Browser -- "cookies + X-Region-Code\n+ Idempotency-Key" --> BFF_V & BFF_A & BFF_C & BFF_Auth
    BFF_V & BFF_A & BFF_C & BFF_Auth -- "Bearer JWT + X-Region-Code\n+ Idempotency-Key" --> API
    SSR -- "NO X-Region-Code,\nNO auth cookies" --> API
    Mobile -- "Bearer JWT + X-Region-Code\n+ Idempotency-Key" --> API
    API --> CORE
    API --> SHARD
    API --> REDIS
    API --> EXT
```

### Cookie, Session, Refresh & Step-Up Mechanics (`wakeru-web`)
| Cookie Name | Flags | Max-Age / TTL | Purpose & Source |
| --- | --- | --- | --- |
| `wakeru_access_token` | `HttpOnly`, `SameSite=Lax`, `Secure` in prod | `7d` default | Core user HS256 JWT (`type: 'access'`). `src/server/auth.ts:5,45-62`. |
| `wakeru_refresh_token` | `HttpOnly`, `SameSite=Lax`, `Secure` in prod | `30d` | Refresh token rotated via `refreshCoordinator.ts`. Single-flight Map is **per-process only**; production requires `WAKERU_BFF_REFRESH_SECRET` (`>=32` chars) to send `X-Wakeru-Bff-Refresh-Proof`. |
| `wakeru_vendor_token` | `HttpOnly`, `SameSite=Lax`, `Secure` in prod | `7d` default | Vendor-scoped HS256 JWT (`type: 'vendor_access'`). Auto-exchanged from `accessToken` via `POST /vendor/session` for `isVendorScopedPath()` (`src/server/wakeruApiClient.ts:101-127,215-226`). Stripped from `/vendor/register` and `/vendor/login` JSON responses (`:503-523`). |
| `wakeru_region_code` | **`httpOnly: false`**, `SameSite=Lax` (**no `Secure` flag** when written client-side at `src/api/client.ts:120`) | `30d` | Active marketplace region (`IN \| US \| EU \| SEA`, default `IN`). `POST /api/v1/region` exists but is unused; client writes `document.cookie` directly. |
| `wakeru_payout_stepup` | `HttpOnly`, `SameSite=Lax`, `Secure` in prod | `300s` (5m) | HMAC-SHA256 signed `{ sub: vendorId, exp }` using `WAKERU_BFF_SECRET`/`AUTH_SECRET`. Required by `PUT`/`PATCH /api/v1/vendor/payouts`, consumed on `<400` response. |

### Dual Login Paths & Refresh Caveats
1. **Firebase SSO / Traveler-linked Login** (`src/features/auth/AuthContext.tsx:569-627,657-737`): Browser signs in with Firebase → posts `idToken` to `POST /api/v1/auth/login` (auto-registers via `/auth/register` on `404`). If `requires2FA`, stores `pending2fa` in React memory only (page refresh on `/two-factor` loses it). `buildAuthSessionResponse` (`src/server/sessionResponse.ts:61-73`) calls `GET /vendor/session` (awaits fully if vendor/admin role, else races 250ms).
2. **Standalone Vendor Fallback** (`AuthContext.tsx:657-737`, `login/route.ts:58-105`): On `auth/invalid-credential`, `auth/user-not-found`, `auth/wrong-password` (or missing Firebase config), falls back to `POST /api/v1/auth/login { email, password }` → upstream `/vendor/login`. Sets `wakeru_vendor_token` only; synthesizes `user.role: 'business'`; **no 2FA**; **does not clear stale traveler cookies**.
3. **Post-login redirect:** `LoginClient` defaults to `/dashboard` when no `?next=` param is present — **even for standalone vendor logins**.
4. **Client refresh gap (`src/api/client.ts:225-232`):** Explicitly skips `/auth/refresh-token` for `/vendor/*`; relies on BFF `callWakeruUpstream` to refresh/re-exchange. On `TripSplitNative`, `services/api/client.ts:641-645` skips refresh for any URL containing `'vendor'`, `'admin'`, or `'business'` — breaking refresh for traveler `/discover/businesses/:id/*` calls!

### Region Routing (`X-Region-Code`)
- **Supported regions:** `IN`, `US`, `EU`, `SEA` (default `IN`).
- **Web client:** `src/stores/region.store.ts` persists `wakeru_active_region_code_v1` (+ language/currency/timezone) in `localStorage`. On `rehydrate()`, `localStorage` overwrites `wakeru_region_code` cookie (`:156-164`). Changing region clears React Query cache (`src/app/providers.tsx:37-44`). `RegionalSettingsCard` syncs currency/language/timezone to `PUT /users/preferences` **without sending `regionCode`**.
- **Web BFF (`src/server/auth.ts:97-104`):** Prefers `x-region-code` header over `wakeru_region_code` cookie. **Bug:** `auth/login`, `auth/register`, and `auth/2fa/verify-login` ignore `wakeru_region_code` cookie when header/body omits it.
- **Backend (`wakeru/src/infrastructure/db/regionRouter.ts:114-165`):** Priority order: (1) region prefix embedded in path ID (`biz_eu_...`), (2) `X-Region-Code` header / `query.regionCode` / `body.regionCode`, (3) `query.country` / `body.country`, (4) `req.user.homeRegion`, else `'IN'`. Selects `SHARD_<REGION>_DATABASE_URL` → `AD_DATABASE_URL` → `DATABASE_URL` (`?schema=public`). **No authorization check restricts users or admins to their home region.**

---

## 4. Core vs Regional Data Storage

| Data Store / Schema | Prisma File & Client | Tables Owned | Notes |
| --- | --- | --- | --- |
| **Core PG — `control` schema** | `wakeru/prisma/core/schema.prisma` (`@prisma/core-client`) | `RegionRoutingTable`, `UserRegionMap`, `ServiceBlueprint`, `FeeRule`, `CancellationPolicyRule`, `UserConsent`, `PlatformFlag`, `SeasonalTheme`, `SeasonalThemeAuditLog`, `Currency`, `Country`, `State`, `City`, `Language`, `TimeZone`, `TripCategory`, `ExpenseCategory`, `FinanceCategory`, `PaymentMethod`, `TripTemplate`, `MasterCategory`, `MasterItem`, `CategoryMasterItem`, `FxRate`, `User`, `UserIdAlias`, `UserIdentity`, `UserSession`, `UserTwoFactor`, `UserBackupCode`, `UserFcmToken`, `UserPreference`, `UserBankingDetail`, `SecurityAuditLog`, `UserMedia`, `Plan`, `Subscription`, `UsageCounter`, `SubscriptionAuditLog`, `Notification`, social/achievement/feedback/appRelease/ETL/MCP tables. | Authoritative global identity, auth, plans, flags, themes, master mirror, FX, and routing metadata. `control.prisma.ts` is a thin alias facade re-exporting `corePrisma`. |
| **Core PG — `tripsplit` schema** | `wakeru/prisma/core/schema.prisma` (`@prisma/core-client`) | `Trip`, `TripMember`, `Stop`, `Invitation`, `JoinRequest`, `RateAlert`, `Expense*`, `Settlement*`, `FinanceTransaction`, `Budget*`, `Bill`, `Goal`, `Debt`, `Receipt`, `Reminder`, `TravelPlan*`, `CommunityBlueprint`, `SyncLog`, `IdempotencyRecord`. | Traveler trip/finance domain; `BookingRequestService.autoAddReservationToTrip` writes into `Stop`, and `DomainOutboxService` syncs `TravelPlan`. `IdempotencyRecord` backs all `IdempotencyMiddleware` scopes. |
| **Regional PG — `public` schema** | `wakeru/prisma/local.schema.prisma` (`@prisma/local-client`) | `VendorAccount`, `VendorOrganization`, `Business`, `BusinessService`, `ServiceApproval`, `BusinessMedia`, `BusinessOffer`, `AdCampaign`, `CampaignTarget*`, `AdEvent`, `AdSpendLedger`, `VendorAuditLog`, `MasterCategory`, `MasterItem`, `CategoryMasterItem`, `BusinessMasterItem`, `BusinessVerification`, `VerificationHistory`, `VerificationDocument`, `BusinessReview`, `ReviewReport`, `BusinessLead`, `BookingRequest`, `Reservation`, `BusinessMember`, `ServiceAvailabilityOverride`, `BusinessConversation`, `BusinessMessage`, `VendorPayoutAccount`, `ServiceTimeSlot`, `InventoryHold`, `DomainOutboxEvent`, `BookingPayment`, `PaymentWebhookLog`, `RefundRecord`, `PayoutBatch`, `VendorWalletLedger`, `SupportTicket`, `SupportTicketMessage`, `VendorInvoice`. | Accessed via `localPrisma` Proxy backed by `AsyncLocalStorage` per request region. If regional shard env vars (`SHARD_*_DATABASE_URL`) are unset, all regions fall back to `AD_DATABASE_URL` / `DATABASE_URL` (`?schema=public`). |
| **Legacy Control Schema** | `wakeru/prisma/control.schema.prisma` | Duplicate subset (`RegionRoutingTable`, `UserRegionMap`, `ServiceBlueprint`, `FeeRule`, `CancellationPolicyRule`, `UserConsent`). | Separate `db push` target (`prisma:control:*`), while runtime `corePrisma` reads `core/schema.prisma` (`control` schema). |
| **Legacy MongoDB** | Mongoose models (`platformConfig.schema.ts`, `user.schema.ts`, etc.) | Legacy artifacts only (`DISABLE_MONGODB` env flag). | **Risk:** `wakeru/scripts/manage_admin.ts` still connects to `MONGODB_URI`, NOT Core PostgreSQL! |
| **Redis** | `wakeru/src/config/redis.ts` | Platform flags (30s), seasonal themes (≤30s), auth user/alias cache (60s), entitlements (60s), FX rates (1h), webhook locks (24h), rate-limit store (prod w/ non-localhost `REDIS_URL`), cron locks, Bull queues, Socket.IO adapter. | Graceful degradation to in-memory cache/rate-limit store in non-prod or on error. |
| **Object / File Storage** | Cloudinary or local disk (`UPLOAD_DIR`, `private-uploads/vendor-kyc`) | Public static mounts: `/uploads/profiles`, `/uploads/vendor-media`, `/uploads/seasonal-themes` (`wakeru/src/app.ts:112-114`). Private KYC files served only via HMAC-signed `GET /api/v1/vendor/assets/kyc/download`. | `SeasonalThemeAssetService` re-encodes wallpapers via `sharp` to WebP (max `1920x1080`, strips EXIF). |

---

## 5. External Dependencies

| Dependency | Integration File(s) | Status | Behavior When Unconfigured |
| --- | --- | --- | --- |
| **Firebase Auth & Admin SDK** | `wakeru-web/src/env/public.ts`, `wakeru/src/config/firebase.ts` | **Implemented** / **Unverified** (live) | Web falls back to standalone `/vendor/login` email/password. Default backend project ID fallback: `'wareku-9e073'`. |
| **Razorpay Route** (IN + INR) | `wakeru/src/advertisement/infrastructure/payments/RazorpayRouteGateway.ts` | **Implemented** (orders/refunds/reversals/escrow release) / **Mock/Stub** (if keys unset or payout batch) | Generates `provider: 'mock'`, `order_mock_*`, `trf_mock_*`; skips webhook HMAC check in non-prod if secret unset. **Account verification not implemented** (non-empty string check only). |
| **Stripe Connect** (non-IN or non-INR) | `wakeru/src/advertisement/infrastructure/payments/StripeConnectGateway.ts` | **Partial** / **Mock/Stub** (`releaseTransfer` is a **100% no-op**) | Creates `pi_mock_*`, `tr_mock_escrow_*` when `STRIPE_SECRET_KEY` unset; `createEscrowTransfer` is never called; `releaseTransfer` always returns `{ released: true }`. |
| **Email** (Resend / Brevo / SMTP) | `wakeru/src/modules/email/` (`email.provider.ts`) | **Implemented** / **Unverified** (live) | Provider priority: Resend (`EMAIL_PROVIDER=resend`), Brevo (`BREVO_API_KEY`), Nodemailer SMTP fallback. Skipped in `NODE_ENV==='test'`. |
| **SMS** (Twilio REST API) | `wakeru/src/advertisement/application/services/VendorPhoneOtpService.ts:136-170` | **Implemented** / **Unverified** (live) | Fails closed with `503 SMS_SERVICE_UNAVAILABLE` (no silent stub). `devOtp` echoed only when `ALLOW_DEV_OTP_ECHO==='true' && NODE_ENV!=='production'`. |
| **Cloudinary** | `wakeru/src/config/cloudinary.config.ts`, `VendorAssetUploadService.ts`, `SeasonalThemeAssetService.ts` | **Implemented** / **Unverified** (live) | Falls back to local disk (`UPLOAD_DIR` / `private-uploads/vendor-kyc`). |
| **Frankfurter FX API** | `wakeru/src/shared/services/UnifiedFxService.ts` (`fxSync.service.ts`) | **Implemented** / **Unverified** (live) | `4500ms` timeout; falls back to `BASELINE_EUR_RATES` (`UnifiedFxService.ts:11-29`). Separate booking FX fallback uses `USD_PIVOT_FALLBACK_RATES` (`BookingPaymentService.ts:51-119`). |
| **Google Cloud Vision** (image moderation) | `wakeru/src/advertisement/infrastructure/providers/GoogleCloudImageSafetyModerator.ts` | **Mock/Stub** (**unwired**) | Checks `url.includes('suspicious' \| 'violent')`; `NoopImageSafetyModerator` always returns `APPROVED`. Neither is called by live upload routes. |
| **Push (FCM) & Socket.IO** | `wakeru/src/infrastructure/websocket/socket.server.ts`, notification service | **Implemented** / **Unverified** (multi-replica) | Socket.IO authenticates server-issued `access` JWT only (rejects Firebase tokens). Delivers `inbox:message` and `inbox:read` to `user:*` rooms. **No admin Socket.IO room exists.** |

---

## 6. Background Jobs & Event Sinks

All cron jobs live in `wakeru/src/infrastructure/cron-jobs.service.ts` (started by `worker.ts`, guarded by `isTestRuntime()`). Marketplace jobs iterate distinct shard URLs via `forEachMarketplaceRegion`.

| Schedule | Job Name | Redis Lock | Scope & Purpose |
| --- | --- | --- | --- |
| `* * * * *` | `releaseExpiredHolds` | Yes (`45s`) | All shards: expires `InventoryHold` (`ACTIVE → EXPIRED`) and releases `ServiceTimeSlot.heldSeats`. |
| `* * * * *` | `dispatchPendingEvents` | Yes (`45s`) | All shards: processes up to 50 `DomainOutboxEvent` rows (`PENDING`, backoff `2^attempts*30s`, `DEAD_LETTER` at 5 attempts). **Gap:** `payment.late_capture_refund_pending` has no handler and is silently marked `PROCESSED`. |
| `* * * * *` | `reminderService.processDueReminders` | **No** | Core (`reminder.cron.ts`): dispatches due reminders. |
| `*/15 * * * *` | `expireStaleRequests` | Yes (`120s`) | All shards: expires unanswered `pending` `BookingRequest`s past `expiresAt`. |
| `*/15 * * * *` | `releaseEscrowToAvailable` | Yes (`120s`) | All shards: releases `ESCROW_HELD` payments past `escrowReleaseAt` (`max(now, startAt) + 24h`). **No-op on Stripe.** |
| `*/30 * * * *` | `exchangeRateService.checkAlerts` | **No** | Core: checks FX rate alerts. |
| `0 * * * *` | `pauseExpiredKycListings` | Yes (`300s`) | All shards: marks expired `VerificationDocument`s `expired`, moves live listing to `SUSPENDED_DOCS_EXPIRED` / `inactive` (skips `payout_kyc` when `listingPaymentMode === 'DIRECT'`). |
| `0 * * * *` | `smartNotificationService.runScheduledChecks` | **No** | Core: scheduled notifications. |
| `0 0 * * *` | `autoCompleteTrips` | Yes (`300s`) | Core: marks finished trips complete. |
| `0 1 * * *` | `cleanupExpiredControlRecords` | Yes (`300s`) | Core: prunes expired friend requests and TTL notifications. |
| Bull queue (`receipt-ocr`) | `ocrProcessor.processReceipt` | Bull/Redis | `worker.ts:23-28`: 3 attempts, 2s exp backoff (traveler receipts, not vendor/admin). |
| In-memory ad sink | `BufferedAdEventSink` | None | Only when `ASYNC_AD_OBSERVATION_EVENTS_ENABLED === 'true'`; drops observation batches after 3 retries (no DLQ). Billable events use `SynchronousPostgresAdEventSink`. |

---

## 7. Feature Flags & Environment Differences

### Runtime DB Flags (Global `control.platform_flags` + Per-Region `control.RegionRoutingTable`)
| Flag | Storage / Seed Default | Runtime Fallback if DB Empty | Where Enforced | Where Ignored (Gap) |
| --- | --- | --- | --- | --- |
| `marketplaceEnabled` (global) | `false` (`core-master.seed.ts` reads `ENABLE_LOCAL_MARKETPLACE==='true'`) | Web hook default `false` | Hides `explore`/`community`/`bookings`/`reminders` in `travelerNavigation.ts:64-71` and hides `ModeSwitch` | Direct web routes (`/discover`, `/explore`, `/bookings`, `/compare`, `/saved`, `/reservations/[id]`) still load! |
| `marketplaceEnabled` (region) | `false` (`blueprints.seed.ts:14-59`) | Backend `DEFAULT_REGION_METADATA` = **`true`**! | `rolloutPreview.ts` | Contradicts seed default (`false` vs `true`). |
| `checkoutEnabled` (region) | `false` (`blueprints.seed.ts:14-59`) | Backend `DEFAULT_REGION_METADATA` = **`true`**! | `BookingPaymentService.createCheckout` | `TripSplitNative/masterFallback.ts:1101` also defaults `true`. |
| `readOnlyMode` (region) | `false` | `false` | `rolloutPreview.ts` / entitlement auto-seed guard | `/admin/master` Regions tab doesn't expose `readOnlyMode` toggle. |
| `isActive` (region) | `true` | `true` | `RegionRoutingTable` | Not exposed in `/admin` Controls, `/admin/master`, or `/admin/plans` UI. |
| `vendorRegistrationEnabled` (global) | `true` (`VENDOR_REGISTRATION_ENABLED!=='false'`) | Web hook default `true` | `POST /vendor/register`, `POST /vendor/session`, `RoleGuard.tsx`, `vendor/page.tsx` (admin bypass), `VendorOnboardingWizard.tsx` (**no admin bypass!**) | `api/v1/vendor/session/route.ts:27` hardcodes `true` for `vendorToken`-only sessions; `TripSplitNative` `config.api.ts` omits the field. |
| `vendorContactVerificationChannel` | `'email'` (`'email' \| 'sms'`) | `'email'` | `VendorPhoneOtpService`, `VendorContactVerification`, `/vendor/account`, `VendorOnboardingWizard`, `/admin/vendors` | Not shown on `/admin` Controls tab; omitted in `TripSplitNative` `config.api.ts`. |
| `adsEnabled` (global) | `false` (`ADS_SERVING_ENABLED==='true'`) | Web hook default `false` | `wakeru-web/src/hooks/useAds.ts:26,33,40`, `TripSplitNative` `useAds.ts`, `AdFeatureFlags` | **Not checked** in `wakeru-web` `/discover/client-page.tsx`, `/vendor/businesses/[id]/campaigns`, or backend `discovery.controller.ts:240` (`getEligibleCampaigns`). |

### Environment Behavior Matrix
| Concern | `development` | Isolated QA (`WAKERU_QA_MODE=true`) | `production` |
| --- | --- | --- | --- |
| **Host/DB Guards** | Local/configured URLs | `qa.ts` in both repos blocks `wakeru.net`, `wakeru.onrender.com`, `prod`/`production` hosts; backend forces single `QA_DATABASE_URL`. | Strict `CORE_DATABASE_URL` required (`validateConfig`). |
| **BFF Refresh Proof** | Optional if secret unset | Configured per QA fixture | Missing `WAKERU_BFF_REFRESH_SECRET` (`<32` chars) returns `503 REFRESH_COORDINATION_NOT_CONFIGURED`. |
| **Rate Limit Store** | In-memory `MemoryStore` (`strictRateLimiter` = `1000/15m`) | In-memory or QA Redis | `RedisStore` only if non-localhost `REDIS_URL` (`strictRateLimiter` = `10/15m`). |
| **Payment Webhooks** | HMAC skipped if secret unset | HMAC skipped if secret unset | Signature verified with `timingSafeEqual` (must set secrets). |
| **Mock Payments Env** | Allowed by default | Allowed | `SimulatePurchaseUseCase.ts:7` checks `ALLOW_PAYMENT_SIMULATION`; `MockPaymentProvider:64` checks **`ALLOW_MOCK_PAYMENTS_IN_PROD`** (missing from `.env.example`!). |
| **OTP Echo (`devOtp`)** | Only if `ALLOW_DEV_OTP_ECHO==='true'` | Only if enabled | Disabled (`NODE_ENV === 'production'`). |
| **Cookie `Secure` Flag** | Off | Off (HTTP loopback) | On for server-set cookies; **missing** on client-set `wakeru_region_code`. |
| **`/api/v1/dev/logs`** | Open (unauthenticated) | Open | Requires `protect` + `admin`/`superadmin`. |
| **`/api-docs`** | Open (no auth on Express) | Open | **Still open (no auth on Express)** (`wakeru/src/app.ts:240`). |
| **Error Sanitization** | Detailed errors | Detailed errors | Masks Prisma/DB-init/env-var leaks (`errorHandler.middleware.ts`). |

---

## 8. Responsibility Ownership

| Layer / Domain | Primary Owner | Secondary / Affected |
| --- | --- | --- |
| BFF cookies, `adminGuard`, step-up cookie, SSR routing | `wakeru-web` (`src/server/*`, `src/middleware.ts`, `src/app/api/v1/*`) | `wakeru` (validates JWTs & signatures) |
| Identity, 2FA, roles, `PlatformFlag`, `RegionRoutingTable`, `Plan`, `SeasonalTheme` | `wakeru` Core (`control` schema) | `wakeru-web` `/admin/*`, `TripSplitNative` |
| Listings, KYC, services, inventory, bookings, payments, wallet, support, ads | `wakeru` Regional (`public` schema via `regionRouter.ts`) | `wakeru-web` `/vendor/*` & `/admin/*`, `TripSplitNative` |
| Category master data & blueprints | `wakeru` (`master/*`, `ServiceBlueprintService.ts`) | Mirrored best-effort to `control` schema; consumed by web & mobile |
| Trip pinning & itinerary sync | `wakeru` (`tripsplit` schema via `BookingRequestService` & `DomainOutboxService`) | `wakeru-web` `/trips/*`, `TripSplitNative` |
| Deployment / live env vars / secrets | Ops / Hosting (Vercel for web, Render/container for API) | **Unverified** in this documentation pass |
