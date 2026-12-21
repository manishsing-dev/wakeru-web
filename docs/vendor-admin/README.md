# Wakeru Vendor Portal & Admin Console — Documentation Hub

> **Start here.** This documentation suite traces the implemented Wakeru **Vendor Portal**, **Admin Console**, supporting **Express/Prisma/PostgreSQL** backend, and affected **TripSplitNative** shared traveler flows strictly from source code. No application code, database schema, Notion record, or deployment state was modified while producing these docs.

---

## Inspection Baseline

| Repository | Branch | Commit | Commit Date (IST) | Commit Subject | Working Tree |
| --- | --- | --- | --- | --- | --- |
| `wakeru-web` | `development` | `e9a4a07bf16e9e4752b6a8ba296d14bfe27e5481` | `2026-12-21 21:58:41 +0530` | `DEV-06: supply the development runtime in QA startup test fixtures` | Clean (no uncommitted changes) |
| `wakeru` | `development` | `41e14aa983b9124c667c5cc634ac6267f8b7457d` | `2026-12-21 21:58:42 +0530` | `DEV-06: validate isolated QA settings before backend startup` | Clean (no uncommitted changes) |
| `TripSplitNative` | `development` | `ad458a9ff9683cd36a05472594a52eff243b5a12` | `2026-12-21 21:43:07 +0530` | `test: add comprehensive test suite for API sync, ETag caching, and contracts` | Clean (no uncommitted changes) |

- **Evidence source:** 100% committed code at the commits above. Zero findings rely on uncommitted edits, Notion proposals, or UI hints alone. *(Note: during the final `git status` check, three unrelated files in `wakeru-web` — `src/features/vendor/VendorOnboardingWizard.tsx`, `tests/vendor-onboarding-and-stepup.spec.ts`, and `tests/vendor-web63-web70.spec.ts` — appeared modified by an external process after inspection began. They were preserved untouched and are not reflected in this committed-code snapshot.)*
- **Repository instructions checked:** `wakeru-web/AGENTS.md`, `wakeru-web/CLAUDE.md`, `wakeru-web/README.md`, `wakeru-web/docs/README.md`, and `wakeru/README.md`.
- **Workspace root:** `D:\Split\New` (outside Git). `TripSplit/` (legacy Expo app) exists alongside `TripSplitNative/` and was not audited for this pass.

---

## Document Index

| # | Document | Covers |
| --- | --- | --- |
| 1 | [01-system-map.md](./01-system-map.md) | App boundaries, portal entry points, auth/session & region routing, Core vs regional PostgreSQL databases, external dependencies, web-to-API flow, cron jobs, feature flags, and environment differences. |
| 2 | [02-vendor-portal.md](./02-vendor-portal.md) | All 27 vendor portal screens and 13 vendor BFF routes: onboarding, listing creation, drafts, settings, services, pricing, inventory, availability, media, preview, contact verification, KYC, bookings/quotes, offers, campaigns, reviews, analytics, team, payouts/tax, support, and hotel vs photographer vs scheduled activity differences. |
| 3 | [03-admin-console.md](./03-admin-console.md) | All 17 admin console screens and 8+1 admin BFF routes: overview, flags, releases, broadcast, master data (7 tabs), businesses/KYC, vendors, campaigns, media, bookings, reservations, payouts, support, demand insights, reported reviews, appearance, plans/entitlements, audit logs, and Swagger API docs. |
| 4 | [04-roles-and-permissions.md](./04-roles-and-permissions.md) | Role × scope × action matrix across platform admins, vendor owners, organization/business managers & staff, travelers, and guests; UI vs BFF vs backend enforcement; defensive security and RBAC findings. |
| 5 | [05-lifecycles-and-cross-portal-flows.md](./05-lifecycles-and-cross-portal-flows.md) | State and sequence diagrams for listing review, KYC, services, quotes vs bookings, cancellation/refunds, payouts, campaigns, support, and media; payment mode reality matrix (quote-only vs direct vs Wakeru-collected vs simulated ledger). |
| 6 | [06-api-and-data-reference.md](./06-api-and-data-reference.md) | Endpoint-by-endpoint API map, mount aliases, Prisma models/relationships, state enums, money/currency/FX rules, date/timezone rules, idempotency/retry contracts, sanitized JSON examples, and `TripSplitNative` contract differences. |
| 7 | [07-master-data-and-configuration.md](./07-master-data-and-configuration.md) | Authoritative master categories, 25 business categories, 26 service-type mappings, 30 price units, 13 KYC doc types, 11 blueprints, region routes, fee rules, cancellation policies, geo seeds, resolution order, and hardcoded vs configurable controls. |
| 8 | [08-qa-and-known-gaps.md](./08-qa-and-known-gaps.md) | Prioritized test matrix by vendor type and admin role, safe local/staging verification playbook, confirmed defects, code/doc mismatches, incomplete features, improvement suggestions, and verified Notion references. |

---

## Feature Status & Verification Legend

### Feature Status Labels

| Label | Meaning |
| --- | --- |
| **Implemented** | End-to-end screen/BFF/API/DB code exists in the inspected commits and is wired together (may still note minor caveats or bugs). |
| **Partial** | Core path exists, but significant expected actions, validations, fields, or backend integrations are missing or incomplete. |
| **Mock/Stub** | Code exists but returns fabricated, simulated, hardcoded, or no-op results instead of executing a real external integration or persisted workflow. |
| **Feature-flagged** | Behavior is gated by runtime `PlatformFlag`, `RegionRoutingTable`, or environment flags. |
| **Proposed** | Referenced in schemas, blueprints, types, or docs, but not executed by the active runtime path. |
| **Unverified** | Cannot be confirmed via static code inspection alone (requires live DB, real gateway sandbox, external provider, or deployed staging environment). |

### Code Present vs Locally Verified vs Verified in Staging

| Evidence Tier | What It Proves | Status in This Documentation Pass |
| --- | --- | --- |
| **Code present** | Route, component, controller, validator, service, and Prisma model exist in the committed source code listed above. | **Completed** for all files cited in this suite. |
| **Locally verified** | Exercised against local dev server, mock services, isolated disposable PostgreSQL/Redis, or Playwright/Jest tests. | **Not executed in this pass** (read-only documentation audit). Historical local runs exist in workspace logs (`WORKING.md`), but are not treated as proof of staging or current vendor/admin parity. |
| **Verified in staging** | Exercised on an isolated deployed environment with live auth, real SMTP/SMS/Cloudinary, regional shards, and payment gateway sandboxes. | **Not verified.** No staging or production environment was accessed. |

---

## Role Distinction: Vendor vs Organization Handler vs Platform Admin

The codebase models three distinct actor concepts across two PostgreSQL databases (`core` `control` schema and regional marketplace shards). Several UI labels blur them together, so use these exact definitions across all documents:

| Concept | Storage & Identifier | How Created / Assigned | What It Actually Controls | Key Caveat Verified in Code |
| --- | --- | --- | --- | --- |
| **Vendor (Partner Account Owner)** | Regional shard `VendorAccount` (`id`, `mongoUserId?`, `email`, `status`, `planType`). Core `User` gets `'vendor'` in `roles[]` and `activeMode: 'vendor'` when linked. | Either standalone (`POST /api/v1/vendor/register`) or single-identity switch/onboard from a traveler account (`POST /api/v1/vendor/session` / `/onboard`). | Owns the partner account, `VendorOrganization`, `VendorPayoutAccount`, `VendorWalletLedger`, `PayoutBatch`, `VendorInvoice`, and any `Business` where `Business.vendorId === VendorAccount.id`. | Two auth paths exist: standalone `vendor_access` JWT (no `req.user`) and linked core `access` JWT (`req.user` set). `IdempotencyMiddleware` breaks for standalone `vendor_access` JWTs (see [04-roles-and-permissions.md](./04-roles-and-permissions.md)). |
| **Organization Handler** (`VendorOrganization` + `BusinessMember` `manager` / `staff`) | Brand entity: regional shard `VendorOrganization` (`1:1` with `VendorAccount`). Per-business delegation: `BusinessMember` (`role: 'owner' \| 'manager' \| 'staff'`, `status: 'active' \| 'invited' \| 'revoked'`). | Organization is auto-created/updated on vendor onboarding/edit. Staff/managers are invited per listing via `POST /api/v1/vendor/businesses/:businessId/members`. | **Intended:** `VendorOrganization` groups multiple listings under one brand/portfolio (`/discover/org/[slug]`). `manager` handles listing/services/media/bookings/inbox/analytics/support (not payouts or team); `staff` handles read/bookings/inbox/support. | **No separate org-level RBAC role exists.** Multi-listing delegation is per-`Business` only. **Critical gap:** Priority-3 auth in `protectVendor` sets `req.vendorId = member.business.vendorId`, and most vendor endpoints check only `business.vendorId === req.vendorId` instead of `requireBusinessPermission(...)`, allowing a `staff` member on one listing to reach other listings, wallet, and payouts (see [04-roles-and-permissions.md](./04-roles-and-permissions.md)). |
| **Platform Admin** (`admin` / `superadmin`) | Core DB `User.role` / `User.roles[]` (`'admin'` or `'superadmin'`). `hasRequiredRole` treats `superadmin` as inheriting `admin`. | Auto-promoted in `corePrisma.user` from `OWNER_EMAIL` (`superadmin`) or `ADMIN_EMAILS` (`admin`) during auth resolution/profile fetch (`AuthIdentityResolver.ts`, `auth.controller.ts`). | Global operations console (`/admin`), marketplace moderation/KYC/media/campaigns/reviews, payout KYC/status/invoices, support tickets, master data, platform flags, regional shards, plans, seasonal themes, releases, broadcasts, and audit logs. | **No distinct `superadmin` enforcement** exists in `adminGuard.ts`, `adminOnly`, or `AdminShell.tsx` (only subtitle copy changes; broadcast checks backend `canBroadcast`). Note: `wakeru/scripts/manage_admin.ts` is outdated and still targets MongoDB, not PostgreSQL. |

- **Traveler (`customer` / `user` / `premium`)**: Core `User` browsing `/discover`, comparing venues, creating booking requests/holds/checkouts, messaging hosts (currently broken route in web — see [08-qa-and-known-gaps.md](./08-qa-and-known-gaps.md)), leaving reviews, and pinning confirmed bookings to trips.
- **Unauthenticated Guest**: Can view public landing, `/api/v1/config/flags`, `/api/v1/config/seasonal-theme`, `/api/v1/master/*`, and `/api/v1/discover/*` public endpoints (note: `wakeru-web` `(traveler)/layout.tsx` still forces login for `/discover`, `/explore`, `/compare`, `/saved`).

---

## One-Page Marketplace Lifecycle

```mermaid
flowchart LR
    subgraph V["Vendor Portal (wakeru-web /vendor)"]
        V1["1. Register or Switch Mode\n(POST /vendor/register or /session)"]
        V2["2. Brand + Contact OTP\n(email or SMS flag)"]
        V3["3. Create Draft Listing\n(status=draft, kycState=DRAFT)"]
        V4["4. Services, Media, Pin\n& Payment Mode\n(DIRECT or WAKERU_COLLECTED)"]
        V5["5. Upload KYC & Submit\n(kycState=UNDER_REVIEW)"]
        V6["6. Manage Bookings,\nInbox, Offers, Campaigns"]
        V7["7. Wallet & Payout Batch\n(simulated PAID_OUT*)"]
    end

    subgraph A["Admin Console (wakeru-web /admin)"]
        A1["Review KYC & Docs\n(/admin/businesses)"]
        A2["Moderate Media &\nPending Services"]
        A3["Review Campaigns &\nReview Reports"]
        A4["Verify Payout KYC &\nGenerate GST Invoice"]
        A5["Global Flags, Regions,\nMaster Data & Plans"]
    end

    subgraph T["Traveler (wakeru-web & TripSplitNative)"]
        T1["Discover Live Listings\n(active + verified + APPROVED_LIVE)"]
        T2["Hold / Request Booking\n(all start status=pending)"]
        T3["Checkout\n(PAY_AT_HOST or ONLINE_ESCROW)"]
        T4["Reservation, Voucher\n& Verified Review"]
    end

    V1 --> V2 --> V3 --> V4 --> V5
    V5 --> A1
    V4 -. "media=PENDING;\nservices=pending_review if unverified" .-> A2
    A1 -- "Approve (contact + docs +\nmode/payout checks)" --> T1
    A1 -- "Reject (reason)" --> V5
    A2 -- "Approve" --> T1
    A5 -. "governs categories,\nblueprints, flags, regions" .-> V3
    A5 -. "governs discovery,\nfees, checkoutEnabled" .-> T1
    T1 --> T2 --> V6
    V6 -- "Accept / Confirm\n(creates Reservation)" --> T3
    T3 -- "T+24h escrow cron*\n(Stripe release is NO-OP)" --> V7
    T3 --> T4
    V6 -. "campaigns" .-> A3
    V7 -. "KYC / batch status /\ninvoice (DB-only)" .-> A4
```

*\*Key runtime caveats: `createPayoutBatch` makes zero payment-gateway calls and marks batches `PAID_OUT` immediately; `StripeConnectGateway.releaseTransfer` is a no-op returning `{ released: true }`; `GoogleCloudImageSafetyModerator` is mocked and unwired to uploads. See [05-lifecycles-and-cross-portal-flows.md](./05-lifecycles-and-cross-portal-flows.md).*

---

## Coverage Summary

| Area | Discovered | Documented | Status Rollup |
| --- | ---: | ---: | --- |
| Vendor Portal pages (`wakeru-web/src/app/(vendor)/`) | 27 | 27 | 15 Implemented · 3 Implemented/Feature-flagged · 9 Partial · 0 Mock/Stub · 0 Unlinked/Dead |
| Vendor BFF route handlers (`wakeru-web/src/app/api/v1/vendor/`) | 13 | 13 | 9 Active · 4 Unreferenced alias routes |
| Admin Console pages (`wakeru-web/src/app/(admin)/`) | 17 | 17 | 15 Implemented (incl. 3 read-only) · 1 Partial (`/admin/payouts`) · 1 Implemented/Unverified (`/admin/api-docs`) · 0 Mock/Stub · 0 Unlinked/Dead |
| Admin BFF route handlers (`wakeru-web/src/app/api/v1/admin/` + `master/admin/` + `/api-docs`) | 9 | 9 | 6 Active · 2 Bypassed explicit aliases (`audit-logs`, `demand`) · 1 Drifted (`businesses/[id]/verify`); plus `/app-release/admin/*` & `/notifications/admin/*` pass through unguarded `/api/v1/[...path]` |
| Backend marketplace/admin/master/config/theme/plan routers (`wakeru`) | 10 mount groups | 10 | Exhaustively mapped in [06-api-and-data-reference.md](./06-api-and-data-reference.md) (incl. `/advertisement` & `/local` legacy re-mounts) |
| `TripSplitNative` shared marketplace API consumers | 9 API modules | 9 | Documented in [01-system-map.md](./01-system-map.md) and [06-api-and-data-reference.md](./06-api-and-data-reference.md) (no seasonal themes; missing vendor flags) |

---

## Top Unresolved Product Decisions

1. **Real money movement vs recorded ledger for payouts, escrow, and checkout** — `VendorWalletLedgerService.createPayoutBatch` fabricates `providerPayoutId` values and writes `PAID_OUT` without calling Razorpay/Stripe, `StripeConnectGateway.releaseTransfer` is a no-op, and `PUT /vendor/payouts` lets vendors self-assign `kycStatus: 'VERIFIED'` and gateway account IDs. Product must decide whether Wakeru ships **payout-provider execution** (with real KYC gating and Stripe transfers), **manual ops settlement** (changing status flow to `PENDING → PROCESSING → PAID_OUT` with bank proof), or **DIRECT / quote-only only** at launch.
2. **Blueprint-driven booking flows vs legacy `BookingType` fallback** — Eleven `ServiceBlueprint` definitions specify `INSTANT_BOOK`, `REQUEST_TO_BOOK`, and `QUOTE_FIRST` (with `QUOTE_MILESTONE` for photographers and `ROUTE_DISPATCH` for taxis), yet `BookingRequestService.createBookingRequest` runs none of them — every request starts as `pending`, and `photographer`/`shop` fall back to `STAY` (`DATE_RANGE`/`PER_DURATION`). Product must decide whether to implement blueprint strategy execution or scope launch UI/copy strictly to request-to-book + direct quote inquiry.
3. **Single-identity vs standalone vendor accounts & multi-business staff RBAC** — Supporting both standalone `vendor_access` JWTs (no `req.user`, breaking `IdempotencyMiddleware`) and linked core `User` accounts creates split auth, cookie priority, and step-up paths; meanwhile `BusinessMember` staff/manager roles leak across all listings and wallet endpoints via `protectVendor` Priority-3. Product must decide whether standalone vendor login is retained (requiring proper idempotency/step-up fixes) and whether organization-level vs per-listing RBAC is enforced before onboarding multi-staff operators.
