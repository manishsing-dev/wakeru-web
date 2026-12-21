# 08 — QA Matrix and Known Gaps

> Test matrix, safe verification steps, confirmed defects, code/doc mismatches, incomplete features, and improvement suggestions derived from static inspection of `wakeru-web` (`e9a4a07`), `wakeru` (`41e14aa`), and `TripSplitNative` (`ad458a9`). **No live tests, migrations, or production checks were executed in this pass.**

---

## 1. Safe Local / Isolated Staging Verification Protocol

1. **Never** run these tests against `wakeru.net`, `wakeru.onrender.com`, or live databases/records.
2. Enable **`WAKERU_QA_MODE=true`** with dedicated loopback origins (`QA_SITE_ORIGIN`, `QA_API_ORIGIN`, `QA_DATABASE_URL`, `QA_REDIS_URL`). Both `wakeru/src/config/qa.ts` and `wakeru-web/src/env/qa.ts` enforce host blocklists against production hosts.
3. Use **synthetic accounts only** (e.g., `owner-hotel@example.test`, `owner-photo@example.test`, `owner-tour@example.test`, `staff-a@example.test`, `traveler-1@example.test`, `admin-ops@example.test`) and sandbox payment keys only (`ALLOW_DEV_OTP_ECHO=true` only in non-prod).
4. Capture evidence per test: HTTP status/body (redacting tokens/cookies), DB row snapshot from the isolated shard, UI screenshot (light/dark if visual), and `VendorAuditLog` / `DomainOutboxEvent` rows.

---

## 2. Prioritized QA Test Matrix

### Legend — Environment Required
- **`Local`**: Single dev server + isolated QA DB/Redis.
- **`2-Acct`**: Two synthetic accounts (e.g., vendor + traveler, or owner + staff).
- **`Admin`**: Synthetic `admin` (and `superadmin` where testing broadcast/role parity).
- **`Staging`**: Isolated staging with live SMTP/Twilio/Cloudinary/Razorpay/Stripe sandboxes.

| ID | Priority | Actor / Type | Scenario | Prerequisites | Steps | Expected Outcome | Evidence | Env |
| --- | :---: | --- | --- | --- | --- | --- | --- | :---: |
| `QA-VA-01` | **P0** | Standalone Vendor | Register & booking mutation idempotency | `vendorRegistrationEnabled=true` | Register via `/vendor/onboarding`; attempt `PATCH /vendor/booking-requests/:id` or `POST /vendor/payouts/batch` | **Known defect:** `IdempotencyMiddleware` fails without `req.user` (`401`/`400`). After fix, mutation succeeds once and replays cleanly. | HTTP status, JSON, DB row | `Local` |
| `QA-VA-02` | **P0** | Business `staff` | Cross-business & payout isolation | Owner owns Biz A & B; invites `staff` to Biz A | As `staff`, call `GET /vendor/businesses`, `PATCH /vendor/services/:bizBService`, `GET /vendor/wallet`, `GET /vendor/payouts` | **Known defect:** Priority-3 auth currently leaks Biz B + wallet. Expected after fix: `403` on Biz B and wallet/payouts. | HTTP `403` vs `200`, audit | `2-Acct` |
| `QA-VA-03` | **P0** | Vendor Owner | Payout step-up bypass & self-KYC | Standalone passworded vendor | Call `POST /api/v1/vendor/payouts/step-up` with `{ confirmEmail, confirmPhrase: 'CONFIRM' }`; call `PUT /vendor/payouts` with `{ kycStatus: 'VERIFIED', payoutsEnabled: true }` | **Known defect:** both currently succeed without password or provider check. Expected: step-up rejects non-SSO; KYC stays `PENDING`/`SUBMITTED`. | Response, `VendorPayoutAccount` | `Local` |
| `QA-VA-04` | **P0** | Vendor Owner | Payout batch execution reality | Vendor with `walletBalanceMinor > 0`, unverified KYC | Click Withdraw on `/vendor/payouts` | **Known defect:** writes `PAID_OUT` immediately with fabricated `pout_*` and no KYC/gateway check. Expected: blocked if unverified, real/manual status flow. | `PayoutBatch`, `VendorWalletLedger`, gateway logs | `Staging` |
| `QA-VA-05` | **P0** | Guest / Competitor | Unauthenticated CPC ad-budget drain | Active CPC campaign on Biz A | Send repeated `POST /discover/events` (`eventType: 'click'`, no `servingToken`) with mismatched `businessId` | **Known defect:** may decrement spend without valid token or matching business. Expected: `400/401` rejected. | `AdEvent`, `AdSpendLedger`, `spentTotalMinor` | `Local` |
| `QA-VA-06` | **P0** | Traveler | Draft/rejected listing booking block | Biz in `DRAFT` or `REJECTED` with/without service | `POST /discover/businesses/:id/booking-requests` and `POST /discover/bookings/:id/checkout` | **Known defect:** currently allowed & may auto-create ₹0 service. Expected: `404/403`. | HTTP status, DB rows | `2-Acct` |
| `QA-VA-07` | **P0** | Non-admin / Guest | Admin BFF & Express `/api-docs` | Unauth + traveler session | Hit `/api/v1/admin/overview`, `/api/v1/app-release/admin/publish`, `/api/v1/notifications/admin/broadcast-update`, and Express `/api-docs.json` | `/admin/*` returns `401`/`403`; releases/broadcast pass BFF `[...path]` but backend returns `401`/`403`; **known defect:** Express `/api-docs` returns `200`. | HTTP statuses | `Local` |
| `QA-VA-08` | **P1** | Hotel Vendor | Full onboarding → KYC → Live → Room Booking | `vendorContactVerificationChannel='email'` | Complete 6-step wizard, set `listingPaymentMode='DIRECT'`, pin map, add `room` service w/ `totalInventory=2`, upload docs (`id_proof`, `trade_license`, `property_deed`), submit; Admin approves; Traveler searches & books 2 nights | Listing hidden until approved; live on `/discover`; `STAY` booking starts `pending`; Vendor accepts → `Reservation(confirmed)` → traveler sees `QR_CHECKIN`. | Screenshots, `Business`, `BookingRequest`, `Reservation`, email inbox | `Staging` + `Admin` + `2-Acct` |
| `QA-VA-09` | **P1** | Photographer Vendor | Quote-only listing & booking behavior | Master bootstrap loaded | Create `photographer` listing (check absent from 11-item fallback!), upload `id_proof`, add `package` service with `price=0` (`per_session`); Traveler requests quote | Discover shows `"Quote on request"`; **verify current gap:** backend treats as `STAY` (`DATE_RANGE`) unless `bookingType` passed; no milestone quote UI exists. | UI screenshot, `BookingRequest.bookingType` | `2-Acct` + `Admin` |
| `QA-VA-10` | **P1** | Scheduled Activity Vendor | Time-slot creation, hold & booking | `tour_guide` listing live | Create `tour` service, add `ServiceTimeSlot` (`09:00–11:00`, `8` seats); Traveler holds 2 seats (15m TTL), requests booking; let hold expire with cron | Slot dropdown shows on Discover; `heldSeats` increments then decrements on `releaseExpiredHolds` (1m cron); note no UI to block/delete slot. | `ServiceTimeSlot`, `InventoryHold` | `2-Acct` + `Local` |
| `QA-VA-11` | **P1** | Traveler | Message Host end-to-end | Non-vendor traveler + live listing | On `/discover/business/:id`, click `"Message Host"` | **Known defect:** routes to `/vendor/inbox/:id?asTraveler=1` which `RoleGuard(['VENDOR','ADMIN'])` blocks! | Screenshot of access-denied screen | `2-Acct` |
| `QA-VA-12` | **P1** | Admin + Vendor | Service edit status & hybrid approval | Draft biz with `pending_review` service | Edit service on `/vendor/businesses/:id/services` with `isAvailable` checked | Confirm whether backend blocks vendor from jumping `pending_review → published`. | `BusinessService.status`, `ServiceApproval` | `2-Acct` + `Admin` |
| `QA-VA-13` | **P1** | Admin | Razorpay / Stripe escrow & webhook | `WAKERU_COLLECTED`, sandbox keys | Traveler checks out `ONLINE_ESCROW`; fire valid & tampered webhooks; run `releaseEscrowToAvailable` cron | Tampered sig rejected in prod; Razorpay calls transfer release; **Stripe release is no-op**; `late_capture_refund_pending` silently marked `PROCESSED`. | `PaymentWebhookLog`, `BookingPayment`, `DomainOutboxEvent` | `Staging` |
| `QA-VA-14` | **P1** | Vendor + Traveler | Cancellation & refund policy tiers | Confirmed paid booking under `moderate_72h` | Cancel as traveler `>72h`, `24–72h`, `<24h`, and as vendor | `100%`, `50%`, `0%`, and `100%` + `reliabilityScore` drop for vendor cancel. | `RefundRecord`, `VendorWalletLedger`, `VendorOrganization` | `2-Acct` + `Staging` |
| `QA-VA-15` | **P1** | Vendor + Admin | Expired KYC auto-suspension | Live listing with doc `expiresAt` in past | Run `pauseExpiredKycListings` cron | Listing moves to `SUSPENDED_DOCS_EXPIRED` / `inactive`; hidden from `/discover`; `DIRECT` skips `payout_kyc`. | `Business`, `VerificationDocument`, `VendorAuditLog` | `Local` + `Admin` |
| `QA-VA-16` | **P2** | Admin | Vendor suspend & reinstate cascade | Vendor with 1 live + 1 `SUSPENDED_DOCS_EXPIRED` listing | Suspend on `/admin/vendors` (with reason), then reinstate | Live listing becomes `inactive` then restores; `SUSPENDED_DOCS_EXPIRED` stays suspended; `/discover` updates. | Toast counts, `Business`, `VendorAuditLog` | `Admin` |
| `QA-VA-17` | **P2** | Admin | Master data sync & geo override | Admin in `IN` region | Toggle curated city, create item, deactivate item, check `control.master_items` | Create/update mirror to Control DB; **known gap:** `setItemStatus` & `deleteItem` do not sync to Control. | Regional & Control DB rows | `Admin` |
| `QA-VA-18` | **P2** | Admin | Seasonal theme schedule & hydration | Admin session | Save draft, schedule future window, publish, check `/` & `/dashboard` on web + `TripSplitNative` | Web renders theme without hydration mismatch (cross-ref `WEB-09`); `TripSplitNative` shows no theme (unimplemented). | Screenshots, `SeasonalThemeAuditLog` | `Admin` |
| `QA-VA-19` | **P2** | Admin | Plan editor optimistic concurrency | Two admin tabs on `/admin/plans/:id` | Save edit in Tab A, then save stale Tab B | Tab B returns conflict (`expectedUpdatedAt` / `If-Match`). | HTTP `409`, `SubscriptionAuditLog` | `Admin` |
| `QA-VA-20` | **P2** | Vendor + Traveler | Region switching (`IN` ↔ `SEA` ↔ `US`) | Listings in multiple shards or single shard | Switch region in `VendorShell` / `AdminShell` / `TripSplitNative`; check currency, price buckets, `/compare` | Confirm `SEA` shows **`USD`** on backend vs **`SGD`** on web/mobile; `/compare` compares raw `minMinor`. | Network `X-Region-Code`, UI currency labels | `Local` |
| `QA-VA-21` | **P2** | Admin | Support ticket & internal ops note | Vendor opens ticket | Admin posts `isInternal: true` note + public reply, sets `resolved`; Vendor replies | Vendor never sees internal note; vendor reply reopens ticket to `open`; email delivery not confirmed synchronously. | `SupportTicket`, `SupportTicketMessage` | `2-Acct` + `Admin` |
| `QA-VA-22` | **P2** | Vendor | SMS OTP contact verification | `vendorContactVerificationChannel='sms'` + Twilio sandbox | Send OTP via `/vendor/account`, verify 6-digit code; test when Twilio unset | Sends real SMS or returns `503 SMS_SERVICE_UNAVAILABLE`; updates `contactSmsVerified` & `businessVerification.phoneVerified`. | Response, `VendorAccount`, Twilio log | `Staging` |

---

## 3. Confirmed Defects (Source-Verified)

- **Critical:**
  1. `IdempotencyMiddleware` fails for standalone `vendor_access` JWTs and guests (`wakeru/src/middleware/idempotency.middleware.ts:115-140`).
  2. Vendor `PUT/PATCH /vendor/payouts` allows self-assigning `kycStatus: 'VERIFIED'`, `payoutsEnabled: true`, gateway IDs, and changing `payoutCurrency` (`InboxAndPayoutService.ts:468-535`).
  3. `VendorWalletLedgerService.createPayoutBatch:451-574` skips KYC check, makes zero gateway calls, fabricates `providerPayoutId`, writes `PAID_OUT`.
  4. Priority-3 `protectVendor` + missing `requireBusinessPermission`/`requireVendorOwner` lets `staff` escalate across all vendor businesses & wallet (`advertisement.middleware.ts:106-125`).
  5. Payout step-up BFF accepts `confirmEmail` + `'CONFIRM'` for non-SSO accounts (`wakeru-web/src/app/api/v1/vendor/payouts/step-up/route.ts:103-109`).
  6. Unauthenticated CPC click spam can drain competitor budgets (`discovery.routes.ts:39`, `AdTrackingService.ts:73-84,131-141`).
- **High:**
  7. Unfiltered BFF catch-all `/api/v1/[...path]/route.ts` forwards `/app-release/admin/*`, `/notifications/admin/*`, `/subscription/simulate-purchase`, `/discover/payments/webhook*`.
  8. Broken traveler-to-host messaging route: `/vendor/inbox/:id?asTraveler=1` blocked by `RoleGuard(['VENDOR','ADMIN'])`.
  9. Bookings/holds/checkouts allowed on draft/rejected/inactive listings (`BookingRequestService.ts:553-875`); `listingPaymentMode: null` bypasses checkout payout guard.
  10. Vendor `confirm` ignores `ONLINE_ESCROW` capture status; webhooks skip amount/currency checks.
  11. Raw PII/PINs returned by vendor reservation endpoints and public `/discover/org/:slug`.
  12. Admin `reviewCampaign` bypasses `CampaignStateMachine`.
- **Medium:**
  13. Express `/api-docs` & `/api-docs.json` exposed without auth in all environments (`wakeru/src/app.ts:240-256`).
  14. `PUT /vendor/media/:mediaId` crashes `403` (reads undefined `params.businessId`).
  15. `admin/businesses/[id]/verify/route.ts:33-48` forces `PATCH` on `POST`, sends stale tokens, drops `Set-Cookie`.
  16. `StripeConnectGateway.releaseTransfer` is a 100% no-op (`:210-218`); `payment.late_capture_refund_pending` outbox event has no handler.
  17. Hardcoded `countryName: 'India'` (`VendorOnboardingWizard.tsx:160`, `create/page.tsx:92`); OSM placeholder URL unparsed (`create/page.tsx:43-59,373`).
  18. `services/page.tsx:290-297` ignores `backendPriceUnits` in edit drawer; `:993-994` sends `status: 'published'` on edit when `isAvailable` checked.
  19. `inbox/page.tsx:41-42` loads only `businesses[0]` leads on `"All Listings"`; `[id]/inbox/page.tsx` swallows message/send errors.
  20. `businesses/page.tsx:157` links to `?preview=vendor` which `client-page.tsx` ignores.
  21. `admin/businesses/page.tsx` omits `onError` on biz approve/reject & media mutations; `useAdminRegions` swallows errors (breaks `regionsIsError`).
  22. `compare/page.tsx:155-177` compares raw `minMinor` across currencies; `Money.ts` / `BookingStrategy.ts` hardcode `100` minor factor (breaks `JPY`).
  23. `TripSplitNative` 401 refresh skips URLs containing `'business'` (`client.ts:641-645`).
  24. `SupportTicketService.createVendorTicket` lacks `businessId`/`bookingRequestId` ownership check.
  25. Zero `VendorAuditLog` on review delete (swallows errors), media review, doc review, vendor payout update, and payout batch create.
  26. Hardcoded fallback crypto secrets (`BookingRequestService.ts:382`, `VendorAssetUploadService.ts:112`, `ServingToken.ts:74`, `VendorPhoneOtpService.ts:32`).
  27. `discover/client-page.tsx` ignores `marketplaceEnabled` and `adsEnabled`; `campaigns/page.tsx` ignores `adsEnabled`.
  28. `auth/login`, `register`, and `2fa/verify-login` ignore `wakeru_region_code` cookie when header/body omitted; direct vendor login doesn't clear stale traveler cookies.
- **Low:**
  29. `AuthContext.normalizeBackendUser` demotes `superadmin`/`vendor` when absent from `roles[]`.
  30. `FlagSwitch` in `/admin/plans` lacks `aria-label`; `SeasonalThemesAdminClient.tsx:627` hardcodes `'Manish'`; `wakeru_region_code` client cookie lacks `Secure`; dynamic IDs unencoded in several BFF routes.
  31. `vendor/session/route.ts:27` hardcodes `vendorRegistrationEnabled: true` for `vendorToken`-only sessions; `VendorOnboardingWizard.tsx:600` lacks admin bypass.

---

## 4. Code / Documentation Mismatches

| Area | Doc / Seed / Config Claim | Actual Code Reality |
| --- | --- | --- |
| **`SEA` currency** | `wakeru-web` & `TripSplitNative` `region.store.ts` = `SGD` | Backend `master.service.ts:59`, `blueprints.seed.ts:52`, price buckets = **`USD`** |
| **Region launch defaults** | `blueprints.seed.ts` seeds `marketplaceEnabled: false, checkoutEnabled: false` | `master.service.ts:45-60` fallback & `TripSplitNative` `masterFallback.ts:1100-1101` default **`true`** |
| **KYC doc keys** | Blueprints require `property_deed` & `police_noc` | Absent from `REGIONAL_KYC_DOCUMENT_TYPES` (`master.constants.ts:431-445`) |
| **Admin CLI** | `package.json` `"admin"` script (`scripts/manage_admin.ts`) | Still connects to **MongoDB**, not Core PostgreSQL |
| **Mock payments env** | `.env.example` documents `ALLOW_PAYMENT_SIMULATION` | `MockPaymentProvider:64` checks **`ALLOW_MOCK_PAYMENTS_IN_PROD`** (missing from `.env.example`) |
| **`getDemandInsights` type** | `src/api/admin.ts:464` returns `DemandInsight[]` | Pages consume `{ topSearchedDestinations, peakBookingWindows, averageGroupSize }` |
| **Legacy Mongoose config** | `platformConfig.schema.ts` exists in repo | Unused by `PlatformConfigService` (uses Core PG) |
| **Booking strategies** | 11 blueprints specify `INSTANT_BOOK` / `QUOTE_FIRST` / `ROUTE_DISPATCH` | Runtime runs 5 legacy `BookingType`s (`photographer`/`shop` → `STAY`); all start `pending` |
| **Reservations UI title** | `/admin/reservations` titled `"Reservations & Keys"` | Drawer displays no QR/vault/OTP keys |
| **`requireVerifiedVendor`** | Name implies verified business/vendor | Checks `vendor.status === 'active'` only (`advertisement.middleware.ts:139-151`) |
| **Review provenance** | `discover/business/[id]/review/page.tsx:76` sends `VERIFIED_BOOKING` | Backend ignores client-supplied provenance |
| **Master CSV export** | Label reads CSV export on `/admin/master` | Exports **active page only** |
| **Swagger access** | Web console wraps `/api-docs` behind `verifyAdminFromTokens` | Express exposes `/api-docs` & `/api-docs.json` publicly in every env |

---

## 5. Incomplete Features & Missing Screens

- **Unwired backend services:** `MediaModerationService` + `GoogleCloudImageSafetyModerator` (mocked & unused), `StripeConnectGateway.createEscrowTransfer` (never called), `BookingRequestService` blueprint strategy dispatch, `DomainOutboxService` handler for `payment.late_capture_refund_pending`.
- **Missing Admin Console screens:** Users management, Trips/Expenses/Settlements ops, Browse-all-reviews, Booking/Reservation cancel/refund intervention, Refunds/Chargebacks queue, Manual payout batch creation + `PROCESSING`/`FAILED` + `providerPayoutId` + Invoice viewer/PDF, `superadmin`-only RBAC permissions.
- **Partial Vendor Portal areas:** Quote-only photographer workflow (no quote/counter-offer/milestone UI), non-IN `accountNumber` field & partial withdrawal UI on `/vendor/payouts`, slot edit/block/delete on `/availability`, `terms`/`dates`/`currency` on `/offers`, OTP verification input on `/reservations`, `interested`/`closed`/`notes` on `/leads`, targeting/bidding on `/campaigns`, suspend/permissions editor on `/team`, `vendorFormSchema`/`travelerFormSchema` editors in `/admin/master`.
- **`TripSplitNative` parity gaps:** No seasonal themes, missing `vendorRegistrationEnabled`/`vendorContactVerificationChannel` flags, missing `masterAdminApi` write/CRUD, missing 8 vendor & 2 admin endpoints listed in [06-api-and-data-reference.md](./06-api-and-data-reference.md#9-shared--legacy-contract-differences-tripsplitnative-vs-wakeru-web-vs-wakeru).
- **Duplicate admin/vendor surfaces:** Global/regional flags in 3 admin screens; media & vendor standing in 2 admin screens; audit logs in 5 admin places; bookings managed in both `/vendor/bookings` (no Confirm/Cancel) and `/vendor/businesses/[id]/bookings` (no search).

---

## 6. Improvement Suggestions *(Non-Blocking; Separate From Defects)*

- Add confirmation dialogs to irreversible admin actions (`Send Broadcast`, `Publish Release`, `Reject` payout KYC, `Mark Paid Out`, `Dismiss` review report).
- Consolidate React Query cache keys under `queryKeys.local.*` across all admin screens so cross-page toggles invalidate consistently.
- Remove ~4,300+ lines of trailing commented-out legacy code in `AdminShell.tsx` and `features/admin/master/*.tsx`.
- Wire existing Zod schemas in `wakeru-web/src/lib/businessValidation.ts` into vendor forms and add debounced search to `/admin/payouts` and `/admin/support`.
- Add `isActive` / `readOnlyMode` toggles consistently on one authoritative admin config panel and add `priority`/`category` filters on `/admin/support`.

---

## 7. Verified Notion Ticket Cross-References *(From `WORKING.md` Only)*

> **Caveat:** Notion was **not** queried live or modified in this documentation pass. Only tickets whose match is explicitly recorded in `D:\Split\New\WORKING.md` and aligns with inspected files are linked below.

| Ticket | Scope | Match in Inspected Code |
| --- | --- | --- |
| [`WEB-09`](https://app.notion.com/p/4393772235b58185aa20f2a09ca7d94b) | Admin appearance hydration & backdrop | `wakeru-web/src/app/(admin)/admin/appearance/SeasonalThemesAdminClient.tsx` & `src/components/theming/ThemeBackdrop.tsx` |
| [`WAK-38`](https://app.notion.com/p/4393772235b581f886b7dc9c8692eee0) | Wrong password & failed vendor fallback | `wakeru-web/src/features/auth/AuthContext.tsx:657-737` & `src/app/login/LoginClient.tsx` |
