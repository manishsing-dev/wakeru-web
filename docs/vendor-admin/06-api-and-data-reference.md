# 06 — API and Data Reference

> Endpoint-to-model reference grounded in `wakeru` (`41e14aa`), `wakeru-web` (`e9a4a07`), and `TripSplitNative` (`ad458a9`). All examples use **synthetic identifiers only**.

---

## 1. Router Mount Map & Legacy Aliases (`wakeru/src/app.ts:177-232`)

| Mount Prefix | Router Module | `regionContextMiddleware`? | Notes |
| --- | --- | :---: | --- |
| `/api/v1/vendor` | `advertisement/vendor.routes.ts` | Yes | Canonical vendor portal API. |
| `/api/v1/admin` | `adminPlanRoutes`, `adminConfigRoutes`, `advertisement/admin/admin.routes.ts` | Only `adminLocalRoutes` | Three routers share `/api/v1/admin`. |
| `/api/v1/admin/seasonal-themes` | `modules/seasonal-themes/seasonalThemes.routes.ts` | No | Core PG only. |
| `/api/v1/discover` | `advertisement/discovery.routes.ts` | Yes | Canonical traveler discovery/booking/webhook API. |
| `/api/v1/services` | `advertisement/services/services.routes.ts` | Yes | Public read + vendor CRUD. |
| `/api/v1/master` | `advertisement/master/master.routes.ts` | Yes | Master data, geo, FX, blueprints, policies. |
| `/api/v1/config` | `modules/platform-config/platformConfig.routes.ts` | No | Public flags & active seasonal theme. |
| `/api/v1/subscription` | `modules/subscription/presentation/routes` | No | Plans, entitlements, checkout, webhook, `simulate-purchase`. |
| `/api/v1/app-release` | `modules/appRelease` | No | Release check + admin publish. |
| `/api/v1/dev/logs` | `modules/dev-logs/devLogs.routes.ts` | No | Open non-prod; `admin`/`superadmin` in prod. |
| `/api/v1/advertisement` & `/api/v1/local` | `advertisement/index.ts` | Yes | **Legacy aliases** re-mounting `/master`, `/vendor`, `/discover`, `/admin`, `/services`. Unused by `TripSplitNative`. |
| `/api/v1/community` | `community/presentation/routes/community.routes.ts` | Yes | Pure traveler blueprints (no vendor/admin routes). |

---

## 2. Core API Tables

### 2A. Vendor API (`/api/v1/vendor`)
*(All routes below `POST /link-identity` require `protectVendor`. `Idemp.` = `IdempotencyMiddleware.checkIdempotency` — **broken for standalone `vendor_access` JWTs**.)*

| Method & Path | Guard | Key Request Fields | Controller → Service | Model(s) | Response / Notes |
| --- | --- | --- | --- | --- | --- |
| `POST /register` | Public, `strictRateLimiter` | `email`, `password(>=8)`, `phone?` | `registerVendor` → `VendorService.register` | `VendorAccount`, `VendorAuditLog` | `201 { vendor, token }` (BFF strips token into cookie) · `403` reg paused |
| `POST /login` | Public, `strictRateLimiter` | `email`, `password` | `loginVendor` → `VendorService.login` | `VendorAccount`, `VendorAuditLog` | `200 { vendor, token }` · `401` invalid/suspended |
| `GET /assets/kyc/download` | HMAC query sig + TTL | `?key&expires&sig` | `downloadSignedLocalKycAsset` | disk `private-uploads/vendor-kyc` | Binary (`private, no-store`) · `403/404` |
| `GET /session` | `protect` | — | `getVendorSession` | `VendorAccount`, `core.UserIdentity` | `200 { hasVendorAccount, vendor, token, vendorRegistrationEnabled }` |
| `POST /session` / `POST /onboard` | `protect` | `{ phone? }` | `switchOrOnboardVendor` | `VendorAccount`, `VendorOrganization`, `core.User` | `200 { vendor, token, isNew }` · `403` conflict/reg paused |
| `POST /link-identity` | `strictRateLimiter, protect` | `{ email?, password }` | `linkVendorIdentity` | `core.User`, `UserIdentity`, `VendorAccount` | `200 { vendor, token }` · `403` unverified/already linked |
| `GET /me` · `PATCH /me` | `protectVendor` | `PATCH: { phone? }` | `getMe` / `updateVendorProfile` | `VendorAccount` | `200 { vendor }` (`GET /me` swallows errors → `200`) |
| `POST /phone/otp/send` · `/verify` | `protectVendor, strictRateLimiter` | `{ phone? }` / `{ phone?, code(6) }` | `VendorPhoneOtpService` | `VendorAccount`, `BusinessVerification`, `VendorAuditLog` | `devOtp` non-prod only · `503` if SMS/email unavailable |
| `GET /dashboard` · `/dashboard/summary` | `protectVendor` | `?view=summary` | `LocalRepository.getVendorDashboard*` | `Business`, `BookingRequest`, `Reservation`, `BusinessConversation`, `BusinessReview` | `200 ETag` (**hardcoded `currency:'INR'`**) |
| `GET / PATCH /organization` · `POST /organization/logo/upload` | `protectVendor` (+ multer 10MB) | `{ legalName?, displayName?, logoUrl?, bio?, yearsActive? }` / `file` | `VendorOrganizationService` / `VendorAssetUploadService` | `VendorOrganization` | `200 { org }` / `201 { logoUrl, provider, publicId }` |
| `POST / GET /businesses` · `GET /businesses/:id` | `protectVendor` | `businessName, category, phone, email, city, address?, lat/lng, googleMapsUrl?` | `createBusiness` / `getMyBusinesses` | `Business`, `VendorOrganization`, `BusinessMember` | `201` (`status:'draft', kycState:'DRAFT'`) / `200 ETag` |
| `PUT / PATCH /businesses/:id` | `protectVendor, requireBusinessPermission('business:write')` | partial business + `listingPaymentMode` + `status` | `updateBusiness` | `Business` | `200` (warns: category/status mutable post-approval) |
| `GET / POST /businesses/:id/members` · `PATCH / DELETE .../members/:memberId` | `protectVendor` (+ `VendorStaffService` RBAC) | `{ email, role:'manager'\|'staff' }` / `{ role?, status? }` | `VendorStaffService` | `BusinessMember`, `VendorAuditLog` | `201/200` (`actorRole`, `actorPermissions`, `members[]`) |
| `POST / GET /businesses/:id/verification` · `POST .../documents/upload` · `GET .../documents/:docId/signed-url` | `protectVendor` (+ multer 10MB) | `{ documents[], enforceRequiredDocs? }` / multipart `file, documentType, expiresAt?` | `TrustVerificationAppService` | `BusinessVerification`, `VerificationDocument`, `VerificationHistory`, `Business` | `200` `UNDER_REVIEW` / `201` staged / `200 { signedUrl, expiresAt }` (`600s`) |
| `GET /businesses/:id/{completeness,setup-checklist,overview,freshness}` | `protectVendor` | — | `GetBusinessCompletenessUseCase`, `buildVendorSetupChecklist`, `getBusinessOverview`, `getBusinessFreshness` | `Business`, `BusinessService`, `BusinessVerification`, `VendorPayoutAccount` | `200` (overview uses ETag; `freshness` checks 30d price/avail, 365d verification) |
| `GET /businesses/:id/leads` · `PATCH /leads/:leadId/status` | `protectVendor` | `?status&page&limit` / `{ status?, vendorNotes? }` | `LeadManagementService` | `BusinessLead` | `200` |
| `GET /booking-requests` · `GET /businesses/:id/booking-requests` · `GET /booking-requests/:requestId` | `protectVendor` | `?statusGroup&status&search&page&limit` | `BookingRequestService` | `BookingRequest`, `Reservation` | `200` (traveler masked) |
| `PATCH /booking-requests/:requestId` · `POST .../{confirm,cancel}` | `protectVendor, Idemp.` | `{ action, vendorNote\|rejectionReason\|reason? }` | `reviewBookingRequest` → `BookingRequestService` / `CancellationRefundService` | `BookingRequest`, `Reservation`, `BookingPayment`, `RefundRecord`, `VendorWalletLedger`, `DomainOutboxEvent` | `200` · `403 SELF_BOOKING_NOT_ALLOWED` · `409 BOOKING_EXPIRED\|DATES_UNAVAILABLE` |
| `GET /businesses/:id/reservations` · `GET /reservations/:reservationId` · `PATCH /reservations/:reservationId/complete` | `protectVendor` (+ `Idemp.` on complete) | `?status&page&limit` | `BookingRequestService` | `Reservation`, `BookingRequest` | `200` (**unmasked PII/PINs; complete skips escrow/outbox!**) |
| `POST /reviews/:reviewId/reply` · `GET /businesses/:id/reviews` | `protectVendor` | `{ replyText(5-2000) }` | `ReviewAppService` / `getBusinessReviews` | `BusinessReview` | `200` (`GET` lacks ownership check!) |
| `POST / GET /businesses/:id/campaigns` · `PUT / PATCH /campaigns/:id/status` | `protectVendor` (`requireVerifiedVendor` on POST) | `name, campaignType, startAt, endAt, dailyBudgetMinor, totalBudgetMinor, billingModel, unitBidMinor` | `CreateCampaignUseCase` / `TransitionCampaignStatusUseCase` | `AdCampaign`, `CampaignTarget*`, `VendorAuditLog` | `201 draft` / `200` |
| `POST / GET /businesses/:id/offers` · `GET / PUT /offers/:offerId` · `PATCH .../status` · `DELETE` | `protectVendor` | `title, discountType, discountValue?, startAt?, endAt?` | `vendor.extensions.controller` | `BusinessOffer` | `201/200` |
| `GET /businesses/:id/analytics` | `protectVendor` | `?campaignId&timeframe&startDate&endDate` | `GetVendorAnalyticsUseCase` → `AdAnalyticsService` | `AdEvent`, `AdSpendLedger`, `BusinessLead`, `BookingRequest`, `BookingPayment` | `200` (**hardcoded INR**) |
| `GET /inbox/conversations` · `GET / POST .../messages` · `PATCH .../read` | `protectVendor` | `{ body\|message, bookingRequestId? }` | `InboxAndPayoutService` + Socket.IO | `BusinessConversation`, `BusinessMessage` | `200/201` |
| `GET / PUT / PATCH /payouts` | `protectVendor` (+ `requireVendorOwner` on PUT/PATCH) | `accountHolderName, upiId?, bankName?, accountNumber?, ifscCode?, iban?, swiftCode?, payoutCurrency?, kycStatus?, razorpayLinkedAccountId?, stripeConnectedAccountId?` | `InboxAndPayoutService` | `VendorPayoutAccount` | `200` (**self-assignable KYC/currency!**) |
| `GET /wallet` · `/ledger` · `/gst-statements` · `/invoices` · `/invoices/:id` · `POST /payouts/batch` | `protectVendor` (+ `requireVendorOwner, Idemp.` on batch) | `batch: { amountMinor? }` | `VendorWalletLedgerService` / `AdminPayoutService` | `VendorPayoutAccount`, `VendorWalletLedger`, `PayoutBatch`, `VendorInvoice`, `BookingPayment` | `BigInt` → strings; batch writes **`PAID_OUT` immediately w/o gateway!** |
| `GET / POST /support/tickets` · `GET /:id` · `POST /:id/messages` · `PATCH /:id/close` | `protectVendor` | `category, priority, subject, description, businessId?, bookingRequestId?` / `{ body, clientMessageId? }` | `SupportTicketService` | `SupportTicket`, `SupportTicketMessage`, `VendorAuditLog` | `201/200` (`isInternal` hidden) |
| `GET / POST /businesses/:id/availability-overrides` · `DELETE /availability-overrides/:id` | `protectVendor` | `serviceId?, startDate, endDate?, isBlocked, priceOverrideMinor?, unitsAvailableOverride?` | `AvailabilityCalendarService` | `ServiceAvailabilityOverride` | `201/200` |
| `GET / POST /businesses/:id/media` · `POST .../upload` · `PUT /media/:id` *(BROKEN)* · `DELETE` · `PATCH .../order\|cover\|reorder` | `protectVendor` (+ multer 10MB) | `url` / multipart `file, mediaType, altText?, isCover?` | `vendor.extensions.controller` | `BusinessMedia`, `Business` | `201` (`PENDING`). **`PUT /media/:id` fails `403` (missing `businessId`).** |
| `GET / POST /businesses/:id/services` · `PATCH / PUT /services/:id` · `POST .../{submit,duplicate}` · `DELETE` · `GET / POST .../time-slots` | `protectVendor` (`services:write` on POST) | `serviceName, serviceType, basePriceMinor\|price, currency, priceUnit, maxCapacity, totalInventory, attributes` | `services.controller` / `InventoryHoldService` | `BusinessService`, `ServiceApproval`, `ServiceTimeSlot` | `201/200/204` (hard delete) |

### 2B. Admin API (`/api/v1/admin` & `/api/v1/master/admin`)
*(All routes require `protect` + `adminOnly`/`authorize('admin','superadmin')`.)*

| Method & Path | Controller → Service | Model(s) | Notes |
| --- | --- | --- | --- |
| `GET /admin/businesses`, `/:id`, `/:id/:section` | `LocalAdminService` | `Business` + section relation | ETag; sections: `media\|services\|offers\|verifications\|campaigns`. |
| `PATCH /admin/businesses/:id/verify` (`PATCH\|POST .../approve`) | `TrustVerificationAppService.verifyBusinessDecision` | `Business`, `BusinessVerification`, `VerificationHistory`, `VendorAuditLog` | `400 VENDOR_CONTACT_VERIFICATION_REQUIRED` or doc/payout blocker. |
| `POST /admin/verifications/:id/review` · `PATCH .../documents/:docId/review` · `GET .../documents/:docId/signed-url` | `TrustVerificationAppService` | `BusinessVerification`, `VerificationDocument`, `VerificationHistory` | Doc review omits `VendorAuditLog`. |
| `GET /admin/media` · `POST /admin/media/:id/review` | `admin.controller` | `BusinessMedia`, `Business` | Unknown action → `APPROVED`; no `VendorAuditLog`. |
| `GET /admin/services` · `PATCH\|POST /admin/services/:id/review` | `LocalAdminService.reviewService` | `BusinessService`, `ServiceApproval`, `VendorAuditLog` | `action: approve\|reject`. |
| `GET /admin/reviews/reports` · `GET /admin/reviews/:id` · `PATCH .../reports/:id/dismiss` · `DELETE /admin/reviews/:id` | Inline handlers in `admin.routes.ts:84-118` | `ReviewReport`, `BusinessReview`, `VendorAuditLog` | `DELETE` swallows errors & writes no audit log. |
| `GET /admin/campaigns` · `PATCH\|POST /admin/campaigns/:id/review` | `LocalAdminService.reviewCampaign` | `AdCampaign`, `VendorAuditLog` | **Bypasses `CampaignStateMachine`.** |
| `GET /admin/vendors` · `PATCH /admin/vendors/:id/suspend` · `PATCH\|POST .../reinstate` | `LocalAdminService` | `VendorAccount`, `Business`, `Reservation`, `VendorAuditLog` | Cascades/restores businesses. |
| `GET /admin/stats` · `/overview` · `/demand-insights` · `/audit-logs` · `/local/audit-logs` | `admin.controller` / `AdAnalyticsService` | Aggregates / `VendorAuditLog` / `MasterItem` | `demand-insights` synthetic (`count * 10`, ignores `city`). |
| `GET /admin/booking-requests{,/:id}` · `GET /admin/reservations{,/:id}` | `admin.controller` | `BookingRequest`, `Reservation` | Strictly read-only. |
| `GET /admin/payouts/accounts` · `PATCH .../accounts/:id/kyc` · `GET .../batches` · `PATCH .../batches/:id/status` · `POST .../batches/:id/invoice` | `AdminPayoutService` | `VendorPayoutAccount`, `PayoutBatch`, `VendorInvoice`, `VendorWalletLedger`, `VendorAuditLog` | Advisory lock `2014`; **no gateway transfer call.** |
| `GET /admin/support/tickets{,/:id}` · `POST .../messages` · `PATCH .../status` | `support.controller` → `SupportTicketService` | `SupportTicket`, `SupportTicketMessage`, `VendorAuditLog` | Includes `isInternal` messages. |
| `GET / PATCH /admin/flags` · `GET /admin/regions` · `PATCH /admin/regions/:regionCode` | `PlatformConfigService` | `control.PlatformFlag`, `control.RegionRoutingTable` | Cached 30s (Redis + mem). |
| `GET / POST /admin/seasonal-themes` · `PATCH /:id` · `POST .../upload-wallpaper\|publish\|disable\|rollback` | `seasonalThemes.service` / `PgSeasonalThemeRepository` | `control.SeasonalTheme`, `control.SeasonalThemeAuditLog` | `409 SEASONAL_THEME_OVERLAP`; 5MB WebP re-encode. |
| `GET / POST /admin/plans` · `GET /audit-logs` · `GET / PATCH /:id` · `POST /:id/archive` | `subscription` admin routes | `control.Plan`, `control.SubscriptionAuditLog` | Optimistic lock via `If-Match` / `expectedUpdatedAt`. |
| `POST / PUT /master/admin/categories*` · `GET / POST / PUT / PATCH / DELETE /master/admin/items*` · `POST .../sync-defaults` · `POST / DELETE .../category-mappings*` · `GET .../stats` · `PUT .../blueprints/:slug` · `PUT .../cancellation-policies/:policyKey` | `master.service` / `master.repository` | Regional `Master*` + `control.ServiceBlueprint` / `CancellationPolicyRule` + `VendorAuditLog` | `setItemStatus` & `deleteItem` **not synced to Control DB**. |
| `GET /app-release/admin/all` · `POST /app-release/admin/publish` · `GET /notifications/admin/check-permission` · `POST /notifications/admin/broadcast-update` | `appRelease` / `notification` | `control.AppRelease`, `Notification` | **Bypass `adminGuard` on web BFF** (hit `[...path]`). |

### 2C. Public / Traveler Marketplace APIs (`/api/v1/discover`, `/services`, `/master`, `/config`, `/subscription`)
- **Discover (`discovery.routes.ts`):** `POST /events` (public!), `POST /payments/webhook{/stripe}` (HMAC), `GET /businesses/{compare,nearby,destination,:id,:id/availability,:id/offers,:id/services,:id/reviews,:id/reviews/summary}`, `GET /org/:slug`, `GET /services/:serviceId/time-slots`, `GET /campaigns/eligible`, `POST /businesses/:id/interactions` (`Idemp.`), and (`protect`) `POST /businesses/:id/{reviews,report,booking-requests,conversations}`, `POST /reviews/:id/report`, `POST /services/:serviceId/holds`, `DELETE /holds/:holdId`, `POST /bookings/:id/checkout`, `POST /booking-requests/:id/cancel`, `GET /traveler/{bookings,bookings/:id,reservations/:id,conversations,conversations/:id/messages}`, `POST /traveler/conversations/:id/messages`.
- **Services (`services.routes.ts`):** Public `GET /types`, `GET /businesses/:id`, `GET /businesses/:id/type/:type`; Vendor (`protectVendor`) `POST /businesses/:id`, `GET /businesses/:id/manage`, `PUT /:serviceId`, `POST /:serviceId/submit`, `DELETE /:serviceId`.
- **Master (`master.routes.ts`):** Public `GET /{bootstrap,discover-filters,fx-rates,categories,business-categories,categories/:slug/items,amenities,units,destinations,business-categories/:slug/config,blueprints,blueprints/:slug,businesses/:id/items,geo/countries,geo/countries/:iso2/states,geo/countries/:iso2/states/:stateCode/cities}`; Vendor `PUT /vendor/businesses/:id/master-items`.
- **Config (`platformConfig.routes.ts`):** `GET /config/flags`, `GET /config/seasonal-theme`, `GET /config/seasonal-theme/dashboard` (`protect`).
- **Subscription (`subscription.routes.ts`):** `GET /plans`, `POST /webhook`, (`protect`) `GET /entitlements`, `POST /checkout`, `POST /simulate-purchase`, `POST /cancel`.

---

## 3. Core Marketplace Entity Relationships

```mermaid
erDiagram
    VendorAccount ||--o| VendorOrganization : "1:1 brand"
    VendorAccount ||--o| VendorPayoutAccount : "1:1 payout/wallet"
    VendorAccount ||--o{ Business : owns
    VendorAccount ||--o{ PayoutBatch : receives
    VendorAccount ||--o{ VendorWalletLedger : tracks
    VendorAccount ||--o{ VendorInvoice : billed
    PayoutBatch ||--o| VendorInvoice : "1:0..1 invoice"
    Business ||--o{ BusinessMember : "delegates (owner|manager|staff)"
    Business ||--o{ BusinessService : offers
    Business ||--o{ BusinessMedia : displays
    Business ||--o{ BusinessOffer : promotes
    Business ||--o{ AdCampaign : runs
    Business ||--o{ BusinessVerification : verifies
    BusinessVerification ||--o{ VerificationDocument : contains
    BusinessVerification ||--o{ VerificationHistory : logs
    BusinessService ||--o{ ServiceApproval : audits
    BusinessService ||--o{ ServiceTimeSlot : schedules
    BusinessService ||--o{ InventoryHold : locks
    BusinessService ||--o{ BookingRequest : receives
    BookingRequest ||--o| Reservation : creates
    BookingRequest ||--o| BookingPayment : charges
    BookingPayment ||--o{ RefundRecord : refunds
    Business ||--o{ BusinessConversation : hosts
    BusinessConversation ||--o{ BusinessMessage : contains
    Business ||--o{ BusinessReview : rated
    BusinessReview ||--o{ ReviewReport : flagged
```

---

## 4. Canonical State Enums (DB vs UI Labels)

| Entity | DB Column & Exact Values | Notes / UI Aliases |
| --- | --- | --- |
| `Business.status` | `draft \| active \| inactive` *(also checked: `suspended`, `closed`)* | Derived UI stage via `resolveUnifiedBusinessLifecycle`: `draft`, `submitted`, `under_review`, `changes_requested`, `approved` ("Approved (Paused)"), `live`, `suspended`, `closed`. |
| `Business.kycState` | `DRAFT \| KYC_SUBMITTED \| UNDER_REVIEW \| APPROVED_LIVE \| REJECTED \| SUSPENDED_DOCS_EXPIRED` | Legacy alias column `verificationStatus`: `pending \| under_review \| verified \| rejected \| suspended`. |
| `Business.listingPaymentMode` | `DIRECT \| WAKERU_COLLECTED \| null` | `null` blocks submission (`modeBlocker`). |
| `BusinessService.status` | `draft \| pending_review \| rejected \| published \| paused \| archived` | Live businesses auto-publish on submit. |
| `BusinessMedia.moderationStatus` | `PENDING \| APPROVED \| REJECTED \| HIDDEN` | `HIDDEN` has no UI button in web admin. |
| `AdCampaign.status` | `draft \| pending_review \| active \| paused \| completed \| rejected \| expired \| budget_exhausted` | `completed` & `expired` are terminal in state machine. |
| `BookingRequest.status` | `pending \| accepted \| confirmed \| completed \| declined \| expired \| cancelled` | Aliases normalized in code: `requested → pending`, `rejected → declined`, `canceled → cancelled`. |
| `Reservation.status` | `confirmed \| completed \| cancelled \| no_show` | Vendor UI treats past accepted/confirmed as `completed` visually (`bookingHelpers.ts`). |
| `BookingPayment.status` | `CREATED \| AUTHORIZED \| ESCROW_HELD \| PAY_AT_HOST_CONFIRMED \| LATE_CAPTURE_REFUND_PENDING \| REFUNDED \| PARTIALLY_REFUNDED \| FAILED` | — |
| `VendorPayoutAccount.kycStatus` | `PENDING \| SUBMITTED \| VERIFIED \| REJECTED` | — |
| `PayoutBatch.status` | `PENDING \| PROCESSING \| PAID_OUT \| FAILED` | Vendor batch creation jumps directly to `PAID_OUT`. |
| `VendorInvoice.status` | `issued \| paid \| cancelled` | Unique non-cancelled invoice per `payoutBatchId`. |
| `SupportTicket.status` | `open \| in_progress \| awaiting_user \| resolved \| closed` | — |
| `SeasonalTheme.status` | `draft \| scheduled \| active \| disabled` | Auto-expires past `endsAt` on read. |

---

## 5. Money Units, Currency & FX Rules

- **Storage:** All `*Minor` columns are integer minor units (`Int` for booking/service/ad budgets, `BigInt` serialized to strings for `walletBalanceMinor`, `pendingEscrowMinor`, `PayoutBatch.totalAmountMinor`, `VendorWalletLedger.amountMinor`, `VendorInvoice.*Minor`). `services.controller.ts:43-44` accepts major-unit `body.price` and converts via `Math.round(price * 100)`.
- **Zero-decimal currency bug:** `Money.ts:21,52`, `services.controller.ts:44`, `BookingStrategy.ts:175`, and `LocalComparisonPolicy.ts:83` hardcode `* 100` / `/ 100` (wrong for `JPY`). Web `servicePrice.ts` uses `getCurrencyConfig(currency).decimals`.
- **Hardcoded `INR` / `₹`:** `PriceCalculator`, `LocalComparisonPolicy`, `AdAnalyticsService`, `AdBudgetAccountingService`, `AdTrackingService`, `getVendorDashboard*`, `getVendorPayoutSettings`, web `/vendor/businesses/[id]/offers`, and `/vendor/payouts` (`GST (18%)`, `SAC 998552`/`998559`). Dashboard & payout summaries sum `priceSnapshotMinor` across mixed currencies without conversion.
- **FX conversion:**
  - `UnifiedFxService` (Frankfurter API, 4.5s timeout, 12h mem / 1h Redis / `control.fx_rates`) falls back to `BASELINE_EUR_RATES`.
  - `BookingPaymentService.resolveFxQuoteSnapshot` locks `fxRate` / `fxQuoteId` / `fxLockedAt` using `Decimal.js` `ROUND_HALF_UP`; silently falls back to `USD_PIVOT_FALLBACK_RATES` (`INR: 84`, unknown pair → `1`).
  - `AdminPayoutService.generateInvoiceForBatch:412-423` uses float `Math.round(Number(...) * fxRate)` instead of `Decimal.js`.
- **Compare bug:** `wakeru-web/src/app/(traveler)/compare/page.tsx:155-177` compares raw `minMinor` across venues without currency normalization.

---

## 6. Date & Timezone Rules

- `AvailabilityCalendarService` and `InventoryHoldService`: normalize dates to UTC midnight (`T00:00:00.000Z`).
- `AdBudgetAccountingService.isNewDayInTimezone`: defaults to `'Asia/Kolkata'`.
- `SeasonalTheme`: default timezone `'Asia/Kolkata'`; web validates DST ambiguity via `seasonalSchedule.ts`.
- `BookingRequestService.parseBookingWindow` (`:170`): parses `${date}T${time}` **without timezone offset** (uses server local TZ).
- `escrowReleaseAt` (`BookingPaymentService.ts:855-858`): `max(now, startAt) + 24h`.

---

## 7. Retry & Idempotency Contract

- **Client (`wakeru-web/src/api/client.ts:367-372,463-472`):** Auto-generates `Idempotency-Key: crypto.randomUUID()` on mutations; retries up to **2×** on `408, 429, 500, 502, 503, 504` / network error for `GET/HEAD/OPTIONS` or mutations carrying `Idempotency-Key`. (`seasonalThemes.ts` sets `skipRetry: true`.)
- **BFF (`wakeruApiClient.ts:239-241`):** Generates `Idempotency-Key` upstream if missing.
- **Backend (`IdempotencyMiddleware`):** UUID regex; persisted in `core.IdempotencyRecord` (`24h` TTL, scoped `idempotency:<userId>:<METHOD>:<baseUrl><path>:<key>`, SHA-256 request body hash → `409 IDEMPOTENCY_KEY_CONFLICT`, in-flight `statusCode: 0` → `409 IDEMPOTENCY_REQUEST_IN_PROGRESS`).
- **Support replies:** Deterministic UUID idempotency via `body.clientMessageId` or `Idempotency-Key`.
- **Webhooks:** Deduplicated by `PaymentWebhookLog.providerEventId` (`@unique`); Stripe adds `±300s` replay check.
- **Advisory locks:** `1001` (inventory holds), `2009` (`financialWrite`), `2014` (admin payout batch status / invoice), per-vendor lock on `createPayoutBatch`.

---

## 8. Sanitized JSON Examples *(Synthetic Data)*

```json
// POST /api/v1/vendor/businesses/biz_in_019demo/verification
{
  "listingPaymentMode": "DIRECT",
  "enforceRequiredDocs": true,
  "documents": [
    {
      "documentType": "id_proof",
      "documentUrl": "private://vendor-kyc/biz_in_019demo/id_proof_sample.pdf",
      "expiresAt": "2030-12-31T00:00:00.000Z"
    }
  ]
}
```

```json
// GET /api/v1/discover/bookings/:id response (sanitized excerpt)
{
  "success": true,
  "data": {
    "id": "breq_in_019demo",
    "bookingReference": "WKR-DEMO-1001",
    "regionCode": "IN",
    "bookingType": "STAY",
    "status": "accepted",
    "paymentMode": "PAY_AT_HOST",
    "priceSnapshotMinor": 500000,
    "currency": "INR",
    "priceBreakdown": {
      "unitPriceMinor": 250000,
      "unitsCount": 1,
      "durationCount": 2,
      "subtotalMinor": 500000,
      "taxMinor": 0,
      "platformFeeMinor": 0,
      "totalMinor": 500000
    }
  }
}
```

---

## 9. Shared & Legacy Contract Differences (`TripSplitNative` vs `wakeru-web` vs `wakeru`)

| Area | `wakeru` Backend | `wakeru-web` | `TripSplitNative` |
| --- | --- | --- | --- |
| **`SEA` default currency** | **`USD`** (`master.service.ts:59`, `blueprints.seed.ts:52`, price buckets) | **`SGD`** (`region.store.ts:59-61`) | **`SGD`** (`region.store.ts:43-46`) |
| **Seasonal themes** | Full `/config/seasonal-theme*` & `/admin/seasonal-themes*` | Full client + admin editor | **Not implemented** (0 refs) |
| **Platform flags DTO** | `adsEnabled`, `marketplaceEnabled`, `vendorRegistrationEnabled`, `vendorContactVerificationChannel` | Matches backend | Omits `vendorRegistrationEnabled` & `vendorContactVerificationChannel` (`usePlatformFlags` also drops `regions` in MMKV!) |
| **Flag cache invalidation on region switch** | N/A | Clears full QueryClient | Bug: invalidates `['platform-config']` instead of `['platform', 'flags']` |
| **Offline master fallback flags** | `blueprints.seed.ts` seeds `false/false` | `usePlatformFlags` defaults `false/false` | `masterFallback.ts:1100-1101` defaults `marketplaceEnabled: true, checkoutEnabled: true` |
| **401 token refresh** | Rotates refresh token | Skips `/auth/` & `/vendor/` (BFF refreshes) | Bug: skips any URL containing `'vendor'`, `'admin'`, or **`'business'`** — breaks refresh on traveler `/discover/businesses/:id/*`! |
| **Master & Services write APIs** | Full CRUD | Full `masterAdminApi` + `localServicesApi` CRUD | Only `getStats`, `listItems`, `getItemById`, `syncDefaults`, `getServiceTypes` |
| **Vendor/Admin endpoint parity** | Full | Full | Missing `/vendor/register`, `freshness`, `media/:id/{order,cover}`, `offers/:id` GET/PATCH, `services/:id/submit`, `reservations/:id` GET, `payouts/step-up`, `organization/logo/upload`, `/admin/verifications/:id/review`, `/admin/stats` |
| **`recordInteraction` types** | `call\|whatsapp\|directions\|enquiry\|availability_request\|view` | Adds `click`, `save`, `share` | `call\|whatsapp\|directions\|view\|enquiry` |
| **UUID generation** | `crypto` / UUIDv7 | `crypto.randomUUID()` | `Math.random()` UUIDv4 |
| **Traveler booking price field** | `priceSnapshotMinor` + `priceBreakdown` | List uses `travelerPaysMinor ?? priceSnapshotMinor`; Detail uses `priceSnapshotMinor` only | Unwraps array / `.bookings` / `.requests` defensively |
| **Admin CLI script** | `scripts/manage_admin.ts` still uses **MongoDB** | — | — |
