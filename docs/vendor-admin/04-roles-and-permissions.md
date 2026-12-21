# 04 — Roles and Permissions

> Role × Scope × Action matrix and defensive security/RBAC findings for `wakeru-web` (`e9a4a07`) and `wakeru` (`41e14aa`). All findings are derived from **static code inspection only** — zero testing was performed against production or live records.

---

## 1. Canonical Role Definitions & Guard Layers

| Role | Where Stored | Auth / Guard Mechanism | Exact Source |
| --- | --- | --- | --- |
| **`superadmin`** | Core PG `control.users.role` / `roles[]` | Auto-promoted from `OWNER_EMAIL`. `hasRequiredRole` (`AuthIdentityResolver.ts:129-137`) treats `superadmin` as inheriting `admin`. **No distinct permission tier** in `adminGuard.ts`, `adminOnly`, or `AdminShell.tsx` (subtitle text only; broadcast checks `canBroadcast`). | `wakeru/src/modules/auth/application/services/AuthIdentityResolver.ts:129-137,247-261`, `wakeru/src/modules/auth/presentation/controllers/auth.controller.ts:370-389` |
| **`admin`** | Core PG `control.users.role` / `roles[]` | Auto-promoted from `ADMIN_EMAILS`. Enforced by `adminOnly` (`authorize('admin', 'superadmin')`) on backend and `verifyAdminFromTokens` on web BFF. | `wakeru/src/middleware/admin.middleware.ts:4`, `wakeru-web/src/server/adminGuard.ts:33-168` |
| **Vendor Owner (`owner`)** | Regional PG `VendorAccount` (`id`, `mongoUserId?`) + `BusinessMember` (`role: 'owner'`) | Accepted via `protectVendor` Priority 1 (`vendor_access` JWT), Priority 2 (linked `access` JWT → `VendorAccount.mongoUserId` / `UserIdentity`), or owning `business.vendorId`. `requireVendorOwner` (`advertisement.middleware.ts:156-189`) checks `req.vendorRole === 'owner'` and active `businessMember` rows. | `wakeru/src/advertisement/advertisement.middleware.ts:17-137,156-189` |
| **Business `manager`** | Regional PG `BusinessMember` (`role: 'manager'`, `status: 'active'`) | **Intended permissions (`VendorRbacService.ts:31-40`):** `business:read`, `business:write`, `services:write`, `media:write`, `bookings:manage`, `inbox:reply`, `analytics:read`, `support:write`. **Denied:** `payouts:manage`, `team:manage`. | `wakeru/src/advertisement/domain/services/VendorRbacService.ts:18-47` |
| **Business `staff`** | Regional PG `BusinessMember` (`role: 'staff'`, `status: 'active'`) | **Intended permissions (`VendorRbacService.ts:41-46`):** `business:read`, `bookings:manage`, `inbox:reply`, `support:write`. **Denied:** `business:write`, `services:write`, `media:write`, `analytics:read`, `payouts:manage`, `team:manage`. | `wakeru/src/advertisement/domain/services/VendorRbacService.ts:41-47` |
| **Traveler (`customer` / `user` / `premium`)** | Core PG `control.users` | Authenticated core `access` JWT (`protect`). `UserRole.ts` normalizes everyone to include `'customer'`. | `wakeru/src/modules/auth/domain/value-objects/UserRole.ts`, `wakeru/src/middleware/auth.middleware.ts` |
| **Guest (Unauthenticated)** | None | Hits public / `optionalAuth` endpoints only. | `wakeru/src/advertisement/discovery.routes.ts:36` |

> **Important normalization bug:** `wakeru-web/src/features/auth/AuthContext.tsx:258-263` (`normalizeBackendUser`) only retains `value.role` in `['premium', 'business', 'admin']`; it maps `'superadmin'` and `'vendor'` to `'user'` (they survive only if also present in `value.roles[]`).

---

## 2. Role × Scope × Action Matrix

Legend: **Allow** = enforced & permitted · **Deny** = blocked server-side · **Leak** = intended denied, but reachable due to missing server guard (see Section 3) · **UI** = hidden in UI only, not server-enforced · **—** = not applicable.

| Action | Scope | `superadmin` | `admin` | Vendor `owner` | Biz `manager` | Biz `staff` | Traveler | Guest | UI vs BFF vs Server Guard | Approval / Audit / Reversible |
| --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | --- | --- |
| View `/admin` console pages | Global / Region | Allow | Allow | Deny | Deny | Deny | Deny | Deny | Middleware: cookie presence; SSR: `adminGuard` (**fail-open on 5xx**); Client: `RoleGuard(['ADMIN'])`; BFF: `proxyAdminToWakeru` (15s cache); Server: `protect + adminOnly` | Read; no audit |
| Toggle global flags / region flags | Global | Allow | Allow | Deny | Deny | Deny | Deny | Deny | BFF: `proxyAdminToWakeru`; Server: `protect + authorize('admin','superadmin')` | Reversible; no confirm dialog; cache invalidated |
| Publish app release | Global | Allow | Allow | Deny | Deny | Deny | Deny | Deny | BFF: **NO `adminGuard`** (`[...path]`); Server: `protect + authorize('admin')` (`superadmin` inherits) | No unpublish UI |
| Send update broadcast | Global | Allow | Check `canBroadcast` | Deny | Deny | Deny | Deny | Deny | UI checks `canBroadcast`; BFF: **NO `adminGuard`** (`[...path]`); Server: `protect + authorize('admin')` | **Irreversible** (live notifications, no confirm dialog) |
| CRUD master categories/items/blueprints/policies | Control + Region | Allow | Allow | Deny | Deny | Deny | Deny | Deny | BFF: `/master/admin/[...path]` (`proxyAdminToWakeru`); Server: `protect + adminOnly` | Writes `VendorAuditLog` (`admin:<uid>`); delete permanent; `setItemStatus`/`deleteItem` **not synced to Control** |
| Manage seasonal themes (create/publish/disable/rollback) | Global | Allow | Allow | Deny | Deny | Deny | Deny | Deny | BFF: `proxyAdminToWakeru`; Server: `protect + authorize('admin','superadmin')` | Writes `SeasonalThemeAuditLog`; reversible via Disable/Roll Back |
| Create/edit/archive subscription plans | Global | Allow | Allow | Deny | Deny | Deny | Deny | Deny | BFF: `proxyAdminToWakeru`; Server: `protect + authorize('admin','superadmin')` | Writes `SubscriptionAuditLog`; optimistic lock (`expectedUpdatedAt`); reversible via status edit |
| Verify/reject business KYC & docs | Region | Allow | Allow | Deny | Deny | Deny | Deny | Deny | BFF: `businesses/[id]/verify` (**drifted!**); Server: `protect + adminOnly` | Biz verify writes `VendorAuditLog` + `VerificationHistory`; **doc review omits `VendorAuditLog`** |
| Suspend/reinstate vendor | Region | Allow | Allow | Deny | Deny | Deny | Deny | Deny | BFF: `proxyAdminToWakeru`; Server: `protect + adminOnly` | Cascades `Business.status='inactive'`; writes `VendorAuditLog`; reversible |
| Approve/reject services & campaigns | Region | Allow | Allow | Deny | Deny | Deny | Deny | Deny | BFF: `proxyAdminToWakeru`; Server: `protect + adminOnly` | Writes `VendorAuditLog` (`reviewCampaign` **bypasses `CampaignStateMachine`**) |
| Moderate media (`APPROVED`/`REJECTED`/`HIDDEN`) | Region | Allow | Allow | Deny | Deny | Deny | Deny | Deny | BFF: `proxyAdminToWakeru`; Server: `protect + adminOnly` | **No `VendorAuditLog`**; `/admin/media` hides buttons after leaving `PENDING` |
| Dismiss review report / Delete review | Region | Allow | Allow | Deny | Deny | Deny | Deny | Deny | BFF: `proxyAdminToWakeru`; Server: `protect + adminOnly` | Dismiss writes `VendorAuditLog`; **Delete hard-deletes with NO audit & swallows errors** (irreversible) |
| Verify payout KYC / Update batch status / Issue GST invoice | Region | Allow | Allow | Deny | Deny | Deny | Deny | Deny | BFF: `proxyAdminToWakeru`; Server: `protect + adminOnly` | Writes `VendorAuditLog`; `Mark Paid Out` **DB-only, irreversible in UI**; invoice idempotent |
| Reply / resolve / close support tickets (incl. internal notes) | Region | Allow | Allow | Deny | Deny | Deny | Deny | Deny | BFF: `proxyAdminToWakeru`; Server: `protect + adminOnly` | Status change writes `VendorAuditLog` |
| View bookings, reservations, demand, audit logs | Region | Allow | Allow | Deny | Deny | Deny | Deny | Deny | BFF: `proxyAdminToWakeru`; Server: `protect + adminOnly` | Read-only (no cancel/refund actions) |
| View Swagger `/api-docs` | Backend origin | Allow | Allow | **Leak** (direct) | **Leak** (direct) | **Leak** (direct) | **Leak** (direct) | **Leak** (direct) | Web proxy enforces `verifyAdminFromTokens`; **Express `/api-docs` & `/api-docs.json` have ZERO auth in all envs!** | Read-only |
| Activate/onboard vendor account | User | Allow (bypass on `/vendor`, not wizard) | Allow (bypass on `/vendor`, not wizard) | Allow | — | — | Flag `vendorRegistrationEnabled` | Standalone `POST /vendor/register` | Server checks `vendorRegistrationEnabled` (`POST /vendor/register` & `/session`) | Writes `VendorAuditLog` |
| View Vendor Portal (`/vendor/**`) | Vendor / Business | Allow | Allow | Allow | Allow | Allow | `/onboarding` only | Deny | Middleware: cookie presence; Client: `RoleGuard(['VENDOR','ADMIN'])`; Server: `protectVendor` | — |
| Edit business profile (`PATCH /vendor/businesses/:id`) | Business | Allow (if owner/member) | Allow (if owner/member) | Allow | Allow | Deny | Deny | Deny | Server: **`requireBusinessPermission('business:write')`** (`vendor.routes.ts:84-85`) | Reversible; **can mutate `category` & `status:'active'` post-approval!** |
| Create service (`POST /vendor/businesses/:id/services`) | Business | — | — | Allow | Allow | Deny | Deny | Deny | Server: **`requireBusinessPermission('services:write')`** (`vendor.routes.ts:227`) | Hybrid auto-publish if biz live |
| Update/submit/duplicate/delete service | Business | — | — | Allow | Allow | **Leak** | Deny | Deny | **NO `requireBusinessPermission` on `PATCH`/`PUT`/`submit`/`duplicate`/`DELETE` (`vendor.routes.ts:228-232`)!** | Hard delete irreversible |
| Upload/reorder/delete media; offers; campaigns; availability; KYC submit; analytics; org edit | Business | — | — | Allow | Allow | **Leak** | Deny | Deny | UI shows everything; **NO `requireBusinessPermission` / `requireVendorOwner`** on routes (`vendor.routes.ts:74-79,94-106,147-153,197-247`)! | Campaigns check `requireVerifiedVendor` (only checks `vendor.status==='active'`!) |
| Manage team (`POST/PATCH/DELETE /members`) | Business | — | — | Allow | Deny | Deny | Deny | Deny | UI: `team/page.tsx:50` (`actorRole==='owner'`); Server: `VendorStaffService` enforces `team:manage` | Writes `VendorAuditLog` |
| List/accept/confirm/decline/cancel/complete bookings & reservations | Business | — | — | Allow (linked JWT) | Allow (linked JWT) | Allow (linked JWT) | Deny | Deny | Server: `protectVendor` (**standalone `vendor_access` JWT breaks on `IdempotencyMiddleware`!**) | Self-booking blocked; cancel requires reason (`>=3` chars) for vendor; creates `Reservation` / `RefundRecord` |
| Reply to business review | Business | — | — | Allow | Allow | **Leak** | Deny | Deny | `vendor.routes.ts:144` checks vendor match only | One-time reply |
| View reviews (`GET /vendor/businesses/:id/reviews`) | Business | — | — | Allow | Allow | Allow | **Leak** (any auth vendor) | — | **NO ownership check (`vendor.routes.ts:237`)** — reuses public handler (`published` only) | Read-only |
| Read wallet, ledger, GST statements, invoices, payout settings | Vendor | — | — | Allow | **Leak** | **Leak** | Deny | Deny | **NO `requireVendorOwner` on GETs (`vendor.routes.ts:179,182-183,185-187`)**; Priority-3 auth sets `req.vendorId = member.business.vendorId` | Read-only |
| Update payout settings (`PUT/PATCH /vendor/payouts`) | Vendor | — | — | Allow | Deny | Deny | Deny | Deny | BFF: step-up cookie (**bypassable via `confirmEmail`+`'CONFIRM'`**); Server: `requireVendorOwner` | **No `VendorAuditLog`! Can self-assign `kycStatus: 'VERIFIED'`!** |
| Withdraw payout batch (`POST /vendor/payouts/batch`) | Vendor | — | — | Allow (linked JWT) | Deny | Deny | Deny | Deny | Server: `requireVendorOwner` + `IdempotencyMiddleware` (**breaks standalone JWT**) | **Skips KYC check! No gateway call! Immediately `PAID_OUT`!** |
| Create/read/reply/close vendor support ticket | Vendor | — | — | Allow | Allow | Allow | Deny | Deny | Server: `protectVendor` (**IDOR:** `createVendorTicket` doesn't check `businessId`/`bookingRequestId` ownership!) | Writes `VendorAuditLog` on create |
| Create booking hold / request / checkout / cancel | Traveler | Allow | Allow | Allow (not own biz) | Allow (not own biz) | Allow (not own biz) | Allow | Deny | Server: `protect` + `IdempotencyMiddleware`; blocks self-booking | Writes `BookingRequest`, `InventoryHold`, `BookingPayment`, `DomainOutboxEvent` |
| Start/read traveler conversation | Traveler | Allow | Allow | Allow | Allow | Allow | **UI Blocked** | Deny | Backend `/discover/traveler/conversations` allows; **Web button routes to `/vendor/inbox/:id?asTraveler=1` (blocked by `RoleGuard(['VENDOR','ADMIN'])`)!** | DB + Socket.IO |
| Record ad event (`POST /discover/events`) | Public | Allow | Allow | Allow | Allow | Allow | Allow | Allow | Public rate limit only; `servingToken` optional! | **Can drain competitor CPC budget!** |
| Record lead interaction (`POST /discover/businesses/:id/interactions`) | Public | Allow | Allow | Allow | Allow | Allow | Allow | **Broken** | **`IdempotencyMiddleware` rejects guests (`401`/`400`)** | Creates `BusinessLead` |
| Payment webhook (`POST /discover/payments/webhook*`) | Provider | — | — | — | — | — | — | HMAC | No auth/rate limiter; **non-prod skips HMAC if secret unset** | Updates `BookingPayment`, `Reservation`, `RefundRecord`, `VendorWalletLedger` |

---

## 3. Defensive Security, RBAC & Integrity Findings (Static Analysis)

### Critical
1. **`IdempotencyMiddleware` broken for standalone `vendor_access` JWTs and guests** — `wakeru/src/middleware/idempotency.middleware.ts:115-140` requires `req.user.userId|id|firebaseUid` and UUID `Idempotency-Key`, while `protectVendor` only sets `req.vendorId` for `vendor_access` tokens. Affects `PATCH /vendor/booking-requests/:id`, `POST .../confirm`, `POST .../cancel`, `PATCH /vendor/reservations/:id/complete`, `POST /vendor/payouts/batch`, and guest `POST /discover/businesses/:id/interactions` (`vendor.routes.ts:117,123,131,141,184`, `discovery.routes.ts:62`).
2. **Self-assignable payout KYC & gateway account IDs** — `PUT/PATCH /vendor/payouts` (`advertisement.validators.ts:765-807`, `InboxAndPayoutService.ts:468-535`) accepts `kycStatus: 'VERIFIED'`, `payoutsEnabled: true`, `razorpayLinkedAccountId`, and `stripeConnectedAccountId`, auto-setting `kycStatus = 'VERIFIED'` and `isVerified = true` with zero provider verification, plus mutable `payoutCurrency` even with a non-zero balance.
3. **Unverified simulated payout withdrawals** — `VendorWalletLedgerService.createPayoutBatch` (`:451-574`) omits `kycStatus === 'VERIFIED'` and `payoutsEnabled` checks, makes zero gateway calls, fabricates `providerPayoutId`, and writes `status: 'PAID_OUT'` immediately.
4. **Staff/manager horizontal & vertical escalation across vendor account** — `protectVendor` Priority 3 (`advertisement.middleware.ts:106-125`) sets `req.vendorId = member.business.vendorId`. Only `PUT/PATCH /businesses/:id`, `POST /businesses/:id/services`, `POST/PATCH/DELETE /members`, and `PUT/PATCH /payouts` + `POST /payouts/batch` check `requireBusinessPermission` or `requireVendorOwner`. A `staff` user invited to one listing can access/mutate every other listing of that vendor, services, media, offers, campaigns, KYC submissions, org profile, wallet, ledger, GST statements, and invoices.
5. **Payout step-up bypass (`wakeru-web`)** — `wakeru-web/src/app/api/v1/vendor/payouts/step-up/route.ts:103-109` accepts `{ confirmEmail: <vendorEmail>, confirmPhrase: 'CONFIRM' }` for **any** vendor session — even standalone passworded or 2FA-enabled accounts. Does not check `idToken` freshness (`auth_time`).
6. **Unauthenticated CPC ad-budget drain** — `POST /api/v1/discover/events` (`discovery.routes.ts:39`, `AdTrackingService.ts:73-84,131-141`) leaves `servingToken` optional and never verifies `campaign.businessId === businessId`; `AdBudgetAccountingService.recordSpend` (`:134-142`) performs unlocked read-modify-write (lost updates under concurrency).

### High
7. **Unfiltered BFF catch-all proxy** — `wakeru-web/src/app/api/v1/[...path]/route.ts` has no allowlist/denylist. Proxies `/app-release/admin/*`, `/notifications/admin/*` (bypassing `adminGuard`), `/subscription/simulate-purchase`, and `/discover/payments/webhook*`.
8. **Bookings, holds & checkouts allowed on non-live listings** — `BookingRequestService.ts:553-875`, `BookingPaymentService.ts:202-290`, and `InventoryHoldService.ts:134-142` do not enforce `active + verified + APPROVED_LIVE`; `createBookingRequest` falls back to `findFirst` or auto-creates a ₹0 `BusinessService` if missing.
9. **`listingPaymentMode === null` bypasses payout guard in checkout** — `ListingLaunchPolicy.ts:23` returns `null` when mode is `null`, and `BookingPaymentService.ts:254-262` never checks `modeBlocker`.
10. **Vendor `confirm` ignores `ONLINE_ESCROW` capture status** — `BookingRequestService.ts:1143-1198`.
11. **Webhooks skip amount/currency verification; non-prod skips HMAC** — `BookingPaymentService.ts:588-951`.
12. **PII / secret leakage** — `getVendorReservations`, `getVendorReservationById`, `completeReservation` (`BookingRequestService.ts:1969-2026,2153-2199,2378-2396`) return raw `travelerUserId`, `travelerHash`, `ownerMongoUserId`, and `service.attributes` (potential `vaultPin`/`wifiPassword`). Public `GET /discover/org/:slug` (`VendorOrganizationService.ts:205-238`) returns raw `vendorId`/`ownerMongoUserId`.
13. **Client-controlled region routing** — `regionRouter.ts:135-149` trusts `X-Region-Code`/query/body with no check against user or admin region scope.
14. **Admin `reviewCampaign` bypasses `CampaignStateMachine`** — `admin.service.ts:67-88` allows arbitrary state overwrites without reason or prerequisite checks.
15. **Broken traveler messaging route in web** — `discover/business/[id]/client-page.tsx:503-505` navigates travelers to `/vendor/inbox/${convId}?asTraveler=1`, blocked by `RoleGuard(['VENDOR', 'ADMIN'])` (`VendorShell.tsx:83-91`).

### Medium
16. **Express `/api-docs` & `/api-docs.json` exposed without auth in all environments** (`wakeru/src/app.ts:240-256`).
17. **Cross-vendor IDOR in `SupportTicketService.createVendorTicket`** (`:34-64`): omits ownership check on `businessId` / `bookingRequestId`.
18. **Hardcoded fallback crypto secrets**: `BookingRequestService.ts:382` (`"wakeru_fulfillment_key"`), `VendorAssetUploadService.ts:112` (`'wakeru-local-kyc-signing-secret'`), `ServingToken.ts:74` (`'ad-serving-secret-fallback'`), `VendorPhoneOtpService.ts:32` (`'wakeru-vendor-otp-fallback'`); unsalted SHA-256 in `ReviewIntegrityPolicy.ts:33`.
19. **BFF cookie/refresh drift**: `admin/businesses/[id]/verify/route.ts:33-48` drops refreshed tokens & `Set-Cookie` headers; `vendor/bookings/[id]/*` drop `refreshToken`/`Set-Cookie`; `auth/login` direct vendor path does not clear stale traveler cookies; `wakeru_region_code` client cookie lacks `Secure`; dynamic IDs interpolated without `encodeURIComponent`.
20. **SSR fail-open on backend 5xx** — `wakeru-web/src/app/(admin)/layout.tsx:21-26` renders `<AdminShell>` when `check.unreachable === true` (BFF still fails closed with `502`).
21. **Post-approval business mutation** — `updateBusiness` (`advertisement.repository.ts:552-595`) lets vendors change `category`/`subcategory` without re-KYC and set `status: 'active'` even when `REJECTED` or `SUSPENDED_DOCS_EXPIRED`.
22. **Unvalidated URLs & media bypasses** — `requestVerification` skips `validateAllowedExternalMediaUrl`; `uploadBusinessMediaMultipart` doesn't allowlist `mediaType`; `syncApprovedCoverAndInvalidate` allows `HIDDEN` cover; `deleteBusinessMedia` promotes next media without checking `APPROVED`; `reviewMedia` maps unknown action to `APPROVED`.
23. **`requireVerifiedVendor` misnomer** (`advertisement.middleware.ts:139-151`) checks `vendor.status === 'active'` only.
24. **Missing audit log writes** on `DELETE /admin/reviews/:id`, `POST /admin/media/:id/review`, `PATCH /admin/verifications/documents/:id/review`, `PUT /vendor/payouts`, and `POST /vendor/payouts/batch`.

### Low
25. **`AuthContext.normalizeBackendUser` demotes `superadmin`/`vendor`** (`AuthContext.tsx:258-263`) when absent from `roles[]`.
26. **`wakeru/scripts/manage_admin.ts` targets MongoDB**, not Core PostgreSQL.
27. **`GET /vendor/businesses/:businessId/reviews` lacks ownership check** (returns `published` only).
28. **`GET /discover/businesses/:id/offers` returns inactive/expired offers** (`advertisement.repository.ts:172`).
29. **`ThemeBackdrop.tsx:87` permits `http://` wallpaper URLs** (in addition to `https://` and `/uploads/seasonal-themes/`).
30. **`review/page.tsx:76` hardcodes `provenance: 'VERIFIED_BOOKING'`** without a `reservationId` (backend ignores client provenance, but misleading contract).
