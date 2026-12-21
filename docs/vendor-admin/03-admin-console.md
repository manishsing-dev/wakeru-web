# 03 — Admin Console

> Complete inventory of all **17 reachable `page.tsx` routes** under `wakeru-web/src/app/(admin)/` and all **8 `/api/v1/admin` + `master/admin` BFF handlers** (plus `/api-docs` proxy). Grounded in `wakeru-web` (`e9a4a07`) and `wakeru` (`41e14aa`). Status labels reflect **code present** only; runtime execution was **not** performed in this pass.

---

## 1. Shell, Navigation, Auth & Data Scope

- **Boundary files:** `src/app/(admin)/layout.tsx` (`force-dynamic`), `loading.tsx`, `error.tsx`.
- **SSR Guard (`src/app/(admin)/layout.tsx:10-29`):**
  - Missing both `wakeru_access_token` and `wakeru_refresh_token` → redirects `/login?next=/admin`.
  - Calls `verifyAdminFromServerCookies()`. `401` → `/login?next=/admin`; `403` → `/dashboard`.
  - **Fail-open SSR caveat (`:21-26`):** When `check.unreachable === true` (backend 5xx/network error), still renders `<AdminShell>{children}</AdminShell>` and relies on client `RoleGuard` + fail-closed BFF routes (`502`).
- **Client Shell (`src/features/admin/AdminShell.tsx:1-602`):**
  - Wraps all pages in `<RoleGuard allowedRoles={['ADMIN']} portalName="Admin Operations Console">` (`:358`).
  - **Role-specific menu differences:** **None.** `isSuperAdmin` (`:83`) only changes subtitle text (`'Super admin'` vs `'Operations'`). Exception: `/admin` Broadcast card checks backend `notificationsApi.checkAdminPermission().canBroadcast`.
  - **Navigation Groups (`ADMIN_NAV_GROUPS`, `:24-59` — 16 links):**
    - *Workspace:* Overview (`/admin`)
    - *Marketplace:* Master data (`/admin/master`), Businesses & KYC (`/admin/businesses`), Vendor partners (`/admin/vendors`), Ad campaigns (`/admin/campaigns`), Media moderation (`/admin/media`)
    - *Operations:* Booking queue (`/admin/bookings`), Reservations (`/admin/reservations`), Payouts & KYC (`/admin/payouts`), Support tickets (`/admin/support`), Demand insights (`/admin/demand`), Reported reviews (`/admin/reviews/reports`)
    - *System:* Appearance (`/admin/appearance`), Plans & entitlements (`/admin/plans`), Audit logs (`/admin/audit-logs`), API documentation (`/admin/api-docs`)
  - **Deep link not in sidebar:** `/admin/plans/[id]` (also handles `/admin/plans/new`).
  - **Mobile bottom bar (`:61`):** `/admin`, `/admin/master`, `/admin/businesses`, `/admin/bookings` + `More` drawer.
  - **Unlinked / dead admin pages:** **0**. `src/app/dev/**` is **not** linked from `AdminShell.tsx`.
- **Data scope:** Every request carries `X-Region-Code` (`IN | US | EU | SEA`, default `IN`) from the shell's region selector. Regional marketplace queries hit the selected shard; global config/plans/themes/regions endpoints operate on `control` schema regardless of selected region.
- **Note on dead trailing comments:** 5 admin files (`AdminShell.tsx`, `GenericMasterManager.tsx`, `MasterConfigPanels.tsx`, `MasterGeoPanel.tsx`, `MasterModals.tsx`) carry ~4,300+ lines of commented-out legacy snapshots after active code.

---

## 2. Screen-by-Screen Inventory (All 17 Routes)

### 2.1 `/admin` — Operations Overview, Flags, Releases & Broadcast
- **File:** `src/app/(admin)/admin/page.tsx` + `src/features/admin/rolloutPreview.ts` · **Status:** **Implemented**
- **Allowed roles:** `admin` / `superadmin` (Broadcast additionally checks `canBroadcast`).
- **Tabs:** `overview` (default), `marketplace`, `insights`, `controls`.
- **Controls & Actions:**
  - *Overview:* KPI strip, 8 quick-action links, `Master Lists (X/Y)` → `/admin/master`, plus `App Releases` + `Admin Update Broadcast` cards (duplicated on `controls` tab!).
  - *App Releases:* `platform` (`web`/`android`/`ios`), `version` (req), `downloadUrl` (default `'https://www.wakeru.net'`), `releaseNotes` (opt), `Publish Release` (always `isActive: true`; no confirm dialog; omits `buildNumber`/`displayLabel`/`forceUpdate`/`broadcastNotification`).
  - *Admin Update Broadcast:* `title`, `targetVersion`, `link` (default `'/notifications'`, req), `message`, `Send Broadcast` (disabled if `!canBroadcast`; **irreversible, no confirm dialog**, omits `forceUpdate`).
  - *Marketplace:* 4 stat cards linking to `/admin/businesses`, `/admin/media`, `/admin/campaigns`.
  - *Insights:* Read-only Demand Velocity + latest 5 audit events (`View all` → `/admin/audit-logs`).
  - *Controls:* Global flag toggles (`marketplaceEnabled`, `vendorRegistrationEnabled`, `adsEnabled` — omits `vendorContactVerificationChannel`), regional shard toggles (`marketplaceEnabled`, `checkoutEnabled`, `readOnlyMode` — omits `isActive`), read-only `Effective Rollout Preview` table (`Web` vs `Mobile`). All toggles fire immediate `PATCH` with **no confirm dialog**.
- **APIs:** `GET /admin/overview`, `/admin/stats`, `/admin/demand-insights`, `/admin/local/audit-logs?page=1&limit=5`, `/notifications/admin/check-permission`, `/app-release/latest?platform=web`, `/app-release/admin/all`, `/admin/flags`, `/admin/regions`; `POST /notifications/admin/broadcast-update`, `/app-release/admin/publish`; `PATCH /admin/flags`, `/admin/regions/:code`.
- **Affected screens & invalidations:** Flag toggle updates `['admin','overview','controls']` & `['platform','flags']` (does not clear `localStorage`). Region toggle misses `['admin','regions']` used by `/admin/plans` and `/admin/master`. Release invalidates `['appRelease','latest']`.
- **Reversibility:** Flags/region toggles reversible. Release has **no unpublish/edit UI**. Broadcast is **irreversible**.
- **Audit / Caveats:** `localStatsQuery`, `insightsQuery`, `releasesQuery`, `controlsQuery` swallow errors silently with `.catch(...)`. **BFF bypass:** `/app-release/admin/*` and `/notifications/admin/*` pass through unguarded `src/app/api/v1/[...path]/route.ts` (relying solely on backend guards).

### 2.2 `/admin/master` — Master Data & Configuration (7 Sub-Tabs)
- **Files:** `src/app/(admin)/admin/master/page.tsx`, `src/features/admin/master/{GenericMasterManager,MasterGeoPanel,MasterConfigPanels,MasterModals,masterEntities.config}.*` · **Status:** **Implemented**
- **Allowed roles:** `admin` / `superadmin` (`403` displays persistent `permissionWarning` banner).
- **Cache invalidation:** `invalidateAllMasterCaches` clears `localStorage` prefixes `wakeru:master_bootstrap:`, `wakeru:geo:`, `wakeru_master_bootstrap_`, `wakeru_geo_` and invalidates master/geo/region/flag queries.
- **Sub-tabs:**
  1. **`items` (Master Lists):** Category chip strip, debounced search (`300ms`), status select, sort select, page size (`20`/`50`), column toggle menu, CSV Export (**current page only!**), CSV Import (`MasterCsvImportModal`, sequential `POST` per row, stops early only on `403`, preserves failed rows), `Add Item` / `Edit` (`MasterItemFormModal`, Zod validated, metadata helpers for geo/destinations), bulk `Activate`/`Deactivate` (destructive confirm; no bulk delete), row `Enable`/`Disable` (8s toast **Undo** on single deactivate, no `.catch()`), `Delete` (permanent confirm dialog), `Audit` modal (loads 20 **unfiltered** system audit logs, no error state), `Sync`.
  2. **`geo` (Geography):** 3-column Country (`IN` default) → State → City cascading selector with client search (no pagination), `Sync Geo Defaults to DB`, Add/Edit/Enable/Disable/Delete per column (toggling built-in default creates a DB override via `createItem`). City supports `lat`/`lng`. Errors hide offline defaults (`RetryErrorState`).
  3. **`categories`:** Lists categories (no search/filter/pagination/delete); `New Category` / `Edit` modal (Zod validated; deactivate to hide).
  4. **`mappings` (Category Mappings):** Loads up to 2,500 items client-side; select business category + master item, `Required on setup` / `Pre-selected default`, `Link`, `Unlink` (confirm dialog). No edit for existing mapping; no error UI on `configQuery`.
  5. **`blueprints` (Service Blueprints):** Lists blueprints (no search/filter/delete); `Upsert Blueprint` / `Configure` modal (slug, scheduling/pricing/fulfillment/bookingFlow enums, cancellation default hardcoded `flexible_24h`/`moderate_72h`/`strict`, version, active, KYC docs CSV). **Missing:** `vendorFormSchema` and `travelerFormSchema` editors.
  6. **`policies` (Cancellation Policies):** Lists policy cards (no search/filter/delete/EmptyState); `New Policy` / `Edit Tiers` modal (penalty score `0–100`, dynamic tiers array).
  7. **`regions` (Regions & FX):** Toggles `marketplaceEnabled` and `checkoutEnabled` per region (**omits `readOnlyMode` and `isActive`**; no confirm dialog). Read-only FX matrix (`INR`/`USD`/`EUR`/`GBP`/`SGD` base vs hardcoded 6 quotes; no error UI).
- **APIs:** `GET/POST/PUT /master/admin/categories`, `GET/POST/PUT/PATCH/DELETE /master/admin/items*`, `POST /master/admin/sync-defaults`, `POST/DELETE /master/admin/category-mappings*`, `GET /master/admin/stats`, `PUT /master/admin/blueprints/:slug`, `PUT /master/admin/cancellation-policies/:policyKey`, `GET /master/geo/*?includeInactive=true`, `GET /master/fx-rates`, `PATCH /admin/regions/:code`, `GET /admin/local/audit-logs`.
- **Audit:** Master mutations write `VendorAuditLog` with `vendorId: 'admin:<adminUserId>'`.

### 2.3 `/admin/businesses` — Businesses, Services, Media, Vendors & KYC Queue
- **File:** `src/app/(admin)/admin/businesses/page.tsx` · **Status:** **Implemented** *(caveats below)*
- **Tabs:** `VERIFY` (default), `SERVICES`, `MEDIA`, `VENDORS`.
- **Filters / Pagination:**
  - `VERIFY`: debounced search (`250ms`), chips (`ALL`/`PENDING`/`VERIFIED`/`REJECTED`), paginated (`20`).
  - `SERVICES`: debounced search, chips (`pending_review`/`rejected`/`published`/`ALL`), **hardcoded `page: 1, limit: 25` (no pagination UI)**.
  - `MEDIA`: **no search, no status filter**, paginated (`20`).
  - `VENDORS`: debounced search, **no status filter**, paginated (`20`).
- **Buttons / Modals:**
  - `VERIFY`: `Inspect`, `Approve` (immediate, no confirm dialog), `Reject` (modal, optional reason, default `'Incomplete KYC documentation'`). **Note:** No separate `"Return for edits"` / `"Changes requested"` action exists — `Reject` serves that purpose (`changes_requested` lifecycle label).
  - `SERVICES`: `Approve` (immediate), `Reject` (modal, default `'Pricing, billing unit, or description needs updates.'`).
  - `MEDIA`: Raw `<img>`, `Approve` / `Reject` shown on all items (**no `HIDDEN` button**, no confirm dialog).
  - `VENDORS`: `Suspend` / `Reinstate` confirm dialog (**no reason input**, unlike `/admin/vendors`).
  - **Inspect Modal:** 4 tabs (`overview`, `services`, `media`, `verifications`; omits `'offers'`/`'campaigns'`). `verifications` tab has `Approve Audit` (sends `{ action: 'verify', documentsVerified: true, locationVerified: true }`, omits `phoneVerified` & `documentDecisions`), `Reject Audit` (**hardcoded reason, no input/confirm**), per-doc `View File` (signed URL), `Verify Doc`, `Reject Doc` (inline input prefilled `'Document is blurry or expired.'`).
- **APIs:** `GET /admin/overview`, `/admin/businesses`, `/admin/businesses/:id`, `/admin/businesses/:id/:section`, `/admin/services`, `/admin/media`, `/admin/vendors`, `/admin/verifications/documents/:docId/signed-url`; `PATCH /admin/businesses/:id/verify` (**hits drifted BFF route!**), `/admin/services/:id/review`, `/admin/vendors/:id/suspend|reinstate`, `/admin/verifications/documents/:docId/review`; `POST /admin/media/:id/review`, `/admin/verifications/:id/review`.
- **Affected screens / Audit:** Invalidates `['local','admin']` (+ `['local','discover']` on vendor suspend/reinstate). Writes `VendorAuditLog` on business verify, service review, vendor suspend/reinstate (**missing** on media review & doc review!).
- **Caveats:** `handleApproveBiz`, `handleRejectBiz`, `handleMediaAction` have **no `onError` callbacks** (silent failures). Inspect modal `sectionQuery` shows `"No ${section}"` on error.

### 2.4 `/admin/vendors` — Vendor Partners & Global Onboarding Flags
- **File:** `src/app/(admin)/admin/vendors/page.tsx` · **Status:** **Implemented**
- **Scope:** Regional list (`X-Region-Code`) + global platform flag card.
- **Filters / Pagination:** Chips (`ALL`/`ACTIVE`/`SUSPENDED`), debounced search (`250ms`), paginated (`20`).
- **Actions:** `Pause`/`Enable Vendor Registration` (`vendorRegistrationEnabled`, immediate PATCH); `Vendor contact verification` select (`email` / `sms`, immediate PATCH); `Suspend Partner` / `Reinstate Partner` modal with optional reason (toasts `cascadedBusinessesCount`, `activeReservationsCount`, `restoredBusinessesCount`).
- **APIs:** `GET /admin/overview`, `/admin/vendors`, `/config/flags`; `PATCH /admin/flags`, `/admin/vendors/:id/suspend`, `/admin/vendors/:id/reinstate`.
- **Side effects / Reversibility:** Suspends vendor + cascades businesses to `inactive` / `isOpen: false` (unless `SUSPENDED_DOCS_EXPIRED`); reinstates paired businesses. Writes `VendorAuditLog`; invalidates `['local','admin']` & `['local','discover']`.

### 2.5 `/admin/campaigns` — Ad Campaigns Moderation
- **File:** `src/app/(admin)/admin/campaigns/page.tsx` · **Status:** **Implemented** *(basic)*
- **Filters / Pagination:** Chips (`ALL`/`PENDING`/`ACTIVE`/`REJECTED`), debounced search (`250ms`), paginated (`20`).
- **Actions:** `Approve` and `Reject` **always shown regardless of current status** (no confirm dialog, no reason modal — default `'Campaign violates advertising guidelines.'`, no inspect modal).
- **APIs:** `GET /admin/campaigns`, `POST /admin/campaigns/:id/review`.
- **Caveats:** Refetches local query only (misses `adminOverview`). Backend `LocalAdminService.reviewCampaign` **bypasses `CampaignStateMachine`**.

### 2.6 `/admin/media` — Media Moderation Queue
- **File:** `src/app/(admin)/admin/media/page.tsx` · **Status:** **Implemented** *(basic)*
- **Filters / Pagination:** Chips (`PENDING` default / `APPROVED` / `REJECTED` / `ALL`), paginated (`20`). **No search.**
- **Actions:** `PENDING` rows only: `Approve`, `Reject` (no confirm dialog, no reason input, no `HIDDEN` action, no lightbox).
- **Reversibility:** **No reverse button in this UI** once status leaves `PENDING` (unlike `/admin/businesses` `MEDIA` tab).
- **APIs:** `GET /admin/media`, `POST /admin/media/:id/review`. **No `VendorAuditLog` written.**

### 2.7 `/admin/bookings` — Booking Queue *(Read-Only)*
- **File:** `src/app/(admin)/admin/bookings/page.tsx` · **Status:** **Implemented (read-only)**
- **Filters / Pagination:** Chips (`ALL`/`REQUESTED`/`ACCEPTED`/`DECLINED`), debounced search (`250ms`), paginated (`20`).
- **Actions:** `Refresh` + row click opens `BusinessDetailDrawer` (price snapshot, type, service, dates, payment mode, region, notes). **Zero accept/decline/cancel/refund/export actions.**
- **APIs:** `GET /admin/overview`, `/admin/booking-requests`, `/admin/booking-requests/:id`.

### 2.8 `/admin/reservations` — Reservations & Keys *(Read-Only)*
- **File:** `src/app/(admin)/admin/reservations/page.tsx` · **Status:** **Implemented (read-only)**
- **Filters / Pagination:** Chips (`ALL`/`CONFIRMED`/`COMPLETED`/`CANCELLED`), debounced search (`250ms`), paginated (`20`).
- **Actions:** `Refresh` + row click drawer (Status, Value, Service, Date — displays **no** QR/vault/OTP/guest email despite page title `"Reservations & Keys"`). **Zero intervention actions.**
- **APIs:** `GET /admin/reservations`, `/admin/reservations/:id`.

### 2.9 `/admin/payouts` — Payouts, Bank KYC & GST Invoices
- **File:** `src/app/(admin)/admin/payouts/page.tsx` · **Status:** **Partial**
- **Tabs:** `ACCOUNTS` (default), `BATCHES`.
- **Filters / Pagination:** `ACCOUNTS`: search (**no debounce**), `kycStatus` chips (`ALL`/`PENDING`/`SUBMITTED`/`VERIFIED`/`REJECTED`), paginated (`20`). `BATCHES`: status chips (`ALL`/`PENDING`/`PROCESSING`/`PAID_OUT`/`FAILED`), paginated (`20`), **no search, no `vendorAccountId` filter**.
- **Actions:**
  - `ACCOUNTS`: `Verify Payout KYC` (no confirm dialog) / `Reject` (**hardcoded reason, no modal/confirm**).
  - `BATCHES`: `Mark Paid Out` (no confirm dialog, **no `providerPayoutId` input**; **missing `PROCESSING` and `FAILED` buttons** despite API support!), `Generate GST Invoice` (idempotent, hidden if invoice exists; **no view/PDF/void UI**). **No manual payout batch creation.**
- **Reality check:** `Mark Paid Out` **only updates DB** — zero bank/Razorpay/Stripe transfer is executed!
- **APIs:** `GET /admin/payouts/accounts`, `PATCH /admin/payouts/accounts/:accountId/kyc`, `GET /admin/payouts/batches`, `PATCH /admin/payouts/batches/:batchId/status`, `POST /admin/payouts/batches/:batchId/invoice`. Writes `VendorAuditLog`.

### 2.10 `/admin/support` — Support Tickets & Disputes
- **File:** `src/app/(admin)/admin/support/page.tsx` · **Status:** **Implemented**
- **Filters / Pagination:** Status chips (`open` default / `in_progress` / `awaiting_user` / `resolved` / `closed` / `ALL`), search (**no debounce**), paginated (`20`). **Missing:** `priority` and `category` filter UI.
- **Actions (Modal):** Status buttons (`Mark In Progress`, `Resolve`, `Close` — **no button to revert to `open`/`awaiting_user`**), optional `Resolution Note`, reply textarea (`<2` chars silently ignored), `Internal ops note (hidden from partner)` checkbox, per-ticket draft preservation. Toast explicitly notes: *"External email delivery is not confirmed synchronously."*
- **APIs:** `GET /admin/support/tickets`, `/admin/support/tickets/:id`; `POST .../messages`; `PATCH .../status`. Writes `VendorAuditLog` on status change.

### 2.11 `/admin/demand` — Travel Demand Velocity *(Read-Only)*
- **File:** `src/app/(admin)/admin/demand/page.tsx` · **Status:** **Implemented (read-only) / Mock/Stub data backing**
- **Filters:** Debounced `city` input (`250ms`). No date range, sort, pagination, or export.
- **Reality check:** Backend `AdAnalyticsService.getTravelerDemandInsights` **ignores `city`** and synthesizes `businessItemsCount * 10` (k-anonymity `>= 5`). Also **TS mismatch:** `src/api/admin.ts:464` types return as `DemandInsight[]`, while pages read `{ topSearchedDestinations, peakBookingWindows, averageGroupSize }`.
- **APIs:** `GET /admin/demand-insights`.

### 2.12 `/admin/reviews/reports` — Reported Reviews
- **File:** `src/app/(admin)/admin/reviews/reports/page.tsx` · **Status:** **Implemented**
- **Filters / Pagination:** Status chips (`pending` default / `dismissed` / `ALL`), paginated (`20`). **No search.**
- **Actions:** Desktop: `Inspect` modal, `Dismiss` (immediate, no confirm; no undo), `Remove Review` (destructive confirm, **irreversible hard delete**). Mobile: **omits `Inspect`**. Buttons remain enabled even on already-`dismissed` reports.
- **APIs:** `GET /admin/reviews/reports`, `/admin/reviews/:reviewId`; `PATCH /admin/reviews/reports/:reportId/dismiss` (writes `VendorAuditLog`); `DELETE /admin/reviews/:reviewId` (**swallows errors, no `VendorAuditLog`!**).

### 2.13 `/admin/appearance` — Seasonal Event Themes
- **Files:** `src/app/(admin)/admin/appearance/page.tsx`, `SeasonalThemesAdminClient.tsx`, `src/features/appearance/seasonalSchedule.ts` · **Status:** **Implemented** *(Cross-ref `WEB-09` in `WORKING.md`)*
- **Controls:** Timezone badge (`Asia/Kolkata` default), safe non-live preview (`Landing`/`Dashboard`, `Desktop`/`Mobile 390px`, `Light`/`Dark`; **hardcoded preview name `'Manish'`** at `:627`), theme editor (`name`, `targetSurface`, `presetKey`, `accentPreset`, wallpaper upload ≤ `5 MB` `png/jpeg/webp` or curated/clear/gradient, switches for `Orbital & Ornament Circles` & `Small Christmas Tree & Snow`, DST-safe `startsAt`/`endsAt` schedule), `Publish & Rollback Log` (latest 15).
- **Missing editor fields:** `circleDensity`, `treeScale`, `ornamentCount`, `opacity`, `dashboardIntensity`, `timezone` selector, and `restoreThemeId` picker on Roll Back.
- **Actions:** `Save Draft`, `Schedule Window`, `Publish Now` (confirm dialog; **two non-atomic calls:** create/update then publish), `Disable` (destructive confirm), `Roll Back` (destructive confirm; shown on all statuses).
- **APIs:** `GET/POST /admin/seasonal-themes`, `PATCH /admin/seasonal-themes/:id`, `POST .../upload-wallpaper`, `.../publish`, `.../disable`, `.../rollback`. Writes `SeasonalThemeAuditLog`. Invalidates `seasonalThemes.all` (clients poll every `30s`).

### 2.14 `/admin/plans` — Plans & Feature Flags
- **Files:** `src/app/(admin)/admin/plans/page.tsx`, `queryKey.ts` · **Status:** **Implemented**
- **Controls:** KPI strip, `Create Plan` → `/admin/plans/new`, `Global Feature Flags` (`marketplaceEnabled`, `adsEnabled` — `FlagSwitch` lacks `aria-label`), `Regional Launch Toggles` (`marketplaceEnabled` only), plan cards (`Configure` → `/admin/plans/[id]`, `Archive` w/ confirm dialog + hardcoded reason), `Plan Audit Trail` (`limit: 20`).
- **Caveat:** `useAdminRegions()` catches errors and returns `[]`, so `regionsIsError` is unreachable.
- **APIs:** `GET /admin/plans`, `/admin/plans/audit-logs`, `/config/flags`, `/admin/regions`; `POST /admin/plans/:id/archive`; `PATCH /admin/flags`, `/admin/regions/:code`. Writes `SubscriptionAuditLog`.

### 2.15 `/admin/plans/[id]` — Plan Editor *(Deep Link)*
- **File:** `src/app/(admin)/admin/plans/[id]/page.tsx` · **Status:** **Implemented** *(handles `id === 'new'`)*
- **Fields:** Plan Key (disabled on edit), Name, Description, Base Monthly/Yearly prices, Currency, Display Order, Billing Interval (`free`/`month`/`year`/`lifetime`), Status (`active`/`draft`/`archived`), Default & Public toggles, Regional Tiers (`INR`/`USD`/`EUR`/`SGD`), 7 Feature Flags (`trip_creation`, `advanced_analytics`, `receipt_ocr`, `expense_export`, `recurring_expenses`, `custom_trip_cover`, `priority_support`), 6 Quota Limits (`trips`, `peoplePerTrip`, `stopsPerTrip`, `expensesPerTrip`, `monthlyReceiptOCR`, `monthlyExports`), optional Audit Reason. Sends `expectedUpdatedAt` for optimistic concurrency.
- **Validation:** Only checks non-empty `key` and `name` (no Zod).
- **APIs:** `GET/PATCH /admin/plans/:id`, `POST /admin/plans`. Invalidates `ADMIN_PLANS_QUERY_KEY` & `['subscription']`.

### 2.16 `/admin/audit-logs` — System Audit Logs *(Read-Only)*
- **File:** `src/app/(admin)/admin/audit-logs/page.tsx` · **Status:** **Implemented (basic)**
- **Filters / Pagination:** **Only 4 hardcoded action chips:** `ALL`, `BOOKING_ACCEPT`, `BUSINESS_VERIFY`, `MEDIA_APPROVE`. Paginated (`20`). **No search, date filter, detail modal, or export.** JSON details truncated inline.
- **APIs:** `GET /admin/local/audit-logs`.

### 2.17 `/admin/api-docs` — Embedded Swagger UI
- **File:** `src/app/(admin)/admin/api-docs/page.tsx` (Server Component) + `src/app/api-docs/[[...path]]/route.ts` · **Status:** **Implemented / Unverified** (runtime availability)
- **Behavior:** Server probes `${origin}/api-docs/` (`6s` timeout, **no auth cookies**). Renders `<iframe src="/api-docs/">` when reachable, or warning banner. BFF proxy checks `verifyAdminFromTokens` and sets `X-Content-Type-Options: nosniff`, `no-store`.
- **Security note:** Express backend itself serves `/api-docs` and `/api-docs.json` **unauthenticated in every environment** (`wakeru/src/app.ts:240-256`).

---

## 3. Admin BFF Route Handlers (`wakeru-web/src/app/api/v1/`)

| BFF Route | Methods | Upstream Path | Guard | Status / Issues |
| --- | --- | --- | --- | --- |
| `admin/[...path]/route.ts` | `GET,POST,PUT,PATCH,DELETE` | `/admin/${subPath}` | `proxyAdminToWakeru` | Active catch-all for flags, regions, plans, media, services, verifications, reviews, campaigns, bookings, reservations, payouts, support, seasonal-themes, stats, `local/audit-logs`, `demand-insights`. |
| `admin/overview/route.ts` | `GET` | `/admin/overview` | `proxyAdminToWakeru` | Active alias. |
| `admin/businesses/route.ts` | `GET` | `/admin/businesses` | `proxyAdminToWakeru` | Active alias. |
| `admin/businesses/[id]/verify/route.ts` | `PATCH, POST` | `/admin/businesses/${id}/verify` | Manual `verifyAdminFromTokens` | **Bugs:** forces `PATCH` on `POST`; forwards stale `tokens.*` instead of `check.*`; drops all `Set-Cookie` headers (`:33-48`). |
| `admin/vendors/route.ts` | `GET` | `/admin/vendors` | `proxyAdminToWakeru` | Active alias. |
| `admin/audit-logs/route.ts` | `GET` | `/admin/local/audit-logs` | `proxyAdminToWakeru` | **Bypassed** (client calls `/admin/local/audit-logs`). |
| `admin/demand/route.ts` | `GET` | `/admin/demand-insights` | `proxyAdminToWakeru` | **Bypassed** (client calls `/admin/demand-insights`). |
| `master/admin/[...path]/route.ts` | `GET,POST,PUT,PATCH,DELETE` | `/master/admin/${subPath}` | `proxyAdminToWakeru` | Active. |
| `/api-docs/[[...path]]/route.ts` | `GET, HEAD` | `${origin}/api-docs/${docsPath}` | Manual `verifyAdminFromTokens` | Active; blocks `.`/`..`; forwards no cookies. |
| **`[...path]/route.ts` (Bypass)** | ALL | `/app-release/admin/*`, `/notifications/admin/*` | **NO `adminGuard`** | Relies solely on backend auth/RBAC. |

---

## 4. Duplication & Missing Screens Summary

- **Duplicated controls:** Global flags appear in **3 places** (`/admin`, `/admin/vendors`, `/admin/plans`); Regional toggles in **3 places** (`/admin`, `/admin/master`, `/admin/plans`); Media queue in **2 places** (`/admin/media`, `/admin/businesses`); Vendor standing in **2 places** (`/admin/vendors`, `/admin/businesses`); Audit logs in **5 places** (`/admin/audit-logs`, `/admin`, `/admin/master`, `/admin/plans`, `/admin/appearance`); Releases & Broadcast rendered twice inside `/admin`.
- **Missing admin screens (no UI exists):**
  - User management (search, ban/unban, role assignment)
  - Trips / Expenses / Settlements operations console
  - Browse-all-reviews moderation (only reported reviews)
  - Booking/reservation intervention (cancel, force-complete, refund, dispute resolution)
  - Refunds / chargebacks console
  - Payout batch creation, `PROCESSING`/`FAILED` transitions, `providerPayoutId` entry, invoice viewer/PDF download
  - `superadmin`-only RBAC management or separate audit/config permissions
