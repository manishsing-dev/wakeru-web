# 05 — Lifecycles and Cross-Portal Flows

> End-to-end state machines, sequence diagrams, transition tables, and payment-mode reality checks grounded in `wakeru` (`41e14aa`) and `wakeru-web` (`e9a4a07`). Transitions marked *(Unverified)* or *(Simulated)* must not be treated as live production guarantees.

---

## 1. Business / Listing Review & Visibility Lifecycle

### State Diagram (`VendorJourneyStateService.ts:5-198` + `VerificationStateMachine.ts:10-66`)

```mermaid
stateDiagram-v2
    [*] --> draft: POST /vendor/businesses
    draft --> under_review: POST .../verification (strictRequiredDocs=true)
    submitted --> under_review: Admin opens / assigns (legacy state)
    under_review --> live: Admin approve (status=active, kycState=APPROVED_LIVE, verificationStatus=verified)
    under_review --> changes_requested: Admin reject (reason required in state machine)
    changes_requested --> under_review: Vendor resubmits docs
    live --> approved_paused: Vendor pauses (status=inactive or isOpen=false)
    approved_paused --> live: Vendor resumes (status=active, isOpen=true)
    live --> suspended: Admin suspends vendor OR cron pauseExpiredKycListings (SUSPENDED_DOCS_EXPIRED)
    approved_paused --> suspended: Admin suspends vendor
    suspended --> live: Admin reinstates vendor (unless SUSPENDED_DOCS_EXPIRED)
    suspended --> under_review: Vendor re-submits renewed KYC docs
    draft --> closed: deletedAt set / status=closed
    live --> closed: deletedAt set / status=closed
```

> **Note on "Return for changes":** No separate `return` API or status exists. Admin **Reject** maps `kycState = 'REJECTED'` / `verificationStatus = 'rejected'`, which `resolveUnifiedBusinessLifecycle` renders as **`Changes Requested`** (`changes_requested`).

### Cross-Portal Listing Review Sequence

```mermaid
sequenceDiagram
    actor V as Vendor
    participant WebV as wakeru-web (/vendor)
    participant API as wakeru API (regional shard)
    actor A as Admin
    participant WebA as wakeru-web (/admin/businesses)
    actor T as Traveler

    V->>WebV: Create listing + pin + services + media
    WebV->>API: POST /vendor/businesses & /services & /media
    Note over API: Business: draft/DRAFT<br/>Media: PENDING<br/>Service: pending_review (since biz not live)
    V->>WebV: Select listingPaymentMode + upload KYC + Submit
    WebV->>API: PATCH /vendor/businesses/:id { listingPaymentMode }
    WebV->>API: POST /vendor/businesses/:id/verification
    Note over API: Business: under_review / UNDER_REVIEW<br/>BusinessVerification + VerificationHistory saved
    A->>WebA: Open VERIFY queue & Inspect docs (signed URL)
    WebA->>API: PATCH /admin/businesses/:id/verify { action }
    Note over API: Checks: contact verified + paymentMode +<br/>payout KYC (if WAKERU_COLLECTED) + docs valid/unexpired<br/>Writes VendorAuditLog & VerificationHistory
    API-->>V: VendorGovernanceNotificationService (email + in-app + push)
    T->>API: GET /discover/businesses/nearby or /:id
    Note over API: Visible ONLY when status='active' AND<br/>verificationStatus='verified' AND kycState='APPROVED_LIVE' AND deletedAt IS NULL
```

### Transition Table — Listing & KYC

| Transition | Actor | Prerequisites | Persisted State Change | Notification / Audit | Failure / Rollback |
| --- | --- | --- | --- | --- | --- |
| `[*] → draft` | Vendor | Active vendor account | `Business` (`status='draft'`, `verificationStatus='pending'`, `kycState='DRAFT'`), `BusinessMember(owner)` | None | `400` validation |
| `draft / changes_requested → under_review` | Vendor | Required docs uploaded & unexpired; `listingPaymentMode` selected; payout verified if `WAKERU_COLLECTED` | `BusinessVerification`, `VerificationDocument`, `VerificationHistory`, `Business.kycState='UNDER_REVIEW'`, `VendorOrganization.legalStatus` synced | None on submit *(Unverified whether email fires)* | `400` missing/expired doc or launch blocker; vendor re-uploads (note: staged uploads lost on reload!) |
| `under_review → live` | Admin | `hasVerifiedVendorContact` (email or SMS per flag); all required docs verified & unexpired; `listingPaymentMode` + payout KYC if `WAKERU_COLLECTED` | `Business`: `verificationStatus='verified'`, `kycState='APPROVED_LIVE'`, `status='active'`, `lastVerifiedAt`; `VerificationHistory`; `VendorAuditLog` | Email + in-app + push via `VendorGovernanceNotificationService` *(live delivery Unverified)* | `400 VENDOR_CONTACT_VERIFICATION_REQUIRED` or doc/payout blocker. **Note:** `verifyBusinessDecision` skips `VerificationStateMachine.validateTransition`. |
| `under_review → changes_requested` | Admin | Rejection reason (`reason` / default string) | `Business`: `verificationStatus='rejected'`, `kycState='REJECTED'`, `rejectionReason` | Email + in-app + push; `VendorAuditLog` + `VerificationHistory` | Reversible by vendor resubmitting or admin approving |
| `live → suspended` (expiry cron) | System (`pauseExpiredKycListings`, hourly) | Any required `VerificationDocument.expiresAt <= now` (skips `payout_kyc` if `DIRECT`) | Doc `status='expired'`; `Business`: `kycState='SUSPENDED_DOCS_EXPIRED'`, `verificationStatus='suspended'`, `status='inactive'` | `VendorAuditLog` | Vendor must upload renewed docs & pass re-review |
| `live → suspended` (vendor suspend) | Admin | Optional reason | `VendorAccount.status='suspended'`; cascades `Business.status='inactive'`, `isOpen=false` | `VendorAuditLog` (stores `cascadedBusinessIds`) | Admin `Reinstate` restores cascaded businesses (except `SUSPENDED_DOCS_EXPIRED`) |

---

## 2. Business Service Hybrid Approval Flow

`resolveHybridServiceStatus` (`VendorJourneyStateService.ts:206-240`):

| Action | Business State | Resulting `BusinessService.status` | `isAvailable` | Traveler Visible? | Audit |
| --- | --- | --- | :---: | :---: | --- |
| Save as draft | Any | `draft` | `false` | No | `ServiceApproval(decision='draft')` |
| Pause / `isAvailable=false` | Live | `paused` | `false` | No | `ServiceApproval(decision='paused')` |
| Pause / `isAvailable=false` | Not live | `draft` | `false` | No | `ServiceApproval(decision='draft')` |
| Archive | Any | `archived` | `false` | No | `ServiceApproval(decision='archived')` |
| Create / Submit | **Approved & Live** | **`published`** *(auto-published!)* | `true` | Yes | `ServiceApproval(decision='auto_published')` |
| Create / Submit | Draft / Unverified / Changes Requested | `pending_review` | `false` | No | `ServiceApproval(decision='submitted')` |
| Admin Approve | Any *(no source-state guard)* | `published` | `true` | Yes | `ServiceApproval` + `VendorAuditLog` |
| Admin Reject | Any *(no source-state guard)* | `rejected` | `false` | No | `ServiceApproval` + `VendorAuditLog` |

> **Edit bug warning:** In `wakeru-web/src/app/(vendor)/vendor/businesses/[id]/services/page.tsx:993-994`, saving an edit with `isAvailable` checked sends `status: 'published'`, which can overwrite `pending_review` / `rejected` state if backend accepts it.

---

## 3. Quote vs Booking vs Hold vs Reservation Lifecycle

### Runtime Reality vs Blueprint Design Intent
- **Blueprint intent** (`ServiceBlueprintService.ts:104-383`): defines `INSTANT_BOOK`, `REQUEST_TO_BOOK`, and `QUOTE_FIRST` (`QUOTE_MILESTONE` for `photographer`).
- **Actual runtime** (`BookingRequestService.ts:458-490,663-683`): **does NOT execute `BlueprintBookingStrategy` or `bookingFlowMode`.** Every booking request enters `status = 'pending'`. `photographer` and `shop` aren't matched in `deriveBookingTypeFromCategory`, so they fall back to **`STAY` (`DATE_RANGE` / `PER_DURATION`)**. Zero quote-negotiation or milestone acceptance endpoints exist!

### State Diagram (`BookingStateMachine.ts:11-125`)

```mermaid
stateDiagram-v2
    [*] --> pending: POST /discover/businesses/:id/booking-requests
    pending --> accepted: Vendor accept (creates Reservation=confirmed)
    pending --> declined: Vendor decline
    pending --> expired: Cron expireStaleRequests (*/15m)
    pending --> cancelled: Traveler/Vendor cancel
    accepted --> confirmed: Vendor confirm & issue pass
    accepted --> completed: Vendor complete
    accepted --> cancelled: Cancel (vendor requires reason>=3 chars; traveler blocked if startAt<=now)
    confirmed --> completed: Vendor complete (no escrow release trigger!)
    confirmed --> cancelled: Cancel + CancellationRefundService (if payment exists)
    declined --> [*]
    expired --> [*]
    cancelled --> [*]
    completed --> [*]
```

### Booking & Escrow Sequence

```mermaid
sequenceDiagram
    actor T as Traveler
    participant API as wakeru API
    participant DB as Regional Shard + Outbox
    participant Cron as worker.ts Cron
    actor V as Vendor
    participant GW as Razorpay / Stripe / Mock

    T->>API: POST /discover/services/:id/holds (TTL 5-30m, advisory lock 1001)
    API->>DB: InventoryHold(ACTIVE), increments heldSeats (TIME_SLOT)
    T->>API: POST /discover/businesses/:id/booking-requests
    API->>DB: BookingRequest(pending), priceSnapshotMinor, optional autoAddReservationToTrip
    Note over API: Bug: draft/rejected/inactive biz NOT blocked!
    V->>API: PATCH /vendor/booking-requests/:id { action: 'accept' }
    API->>DB: BookingRequest(accepted) + Reservation(confirmed)
    T->>API: POST /discover/bookings/:id/checkout { paymentMode }
    alt PAY_AT_HOST (DIRECT)
        API->>DB: BookingPayment(PAY_AT_HOST_CONFIRMED) + DomainOutboxEvent(booking.confirmed)
    else ONLINE_ESCROW (WAKERU_COLLECTED)
        API->>GW: Create Order / PaymentIntent (or *_mock_* if keys unset)
        GW-->>T: Checkout orderId / clientSecret
        GW->>API: POST /discover/payments/webhook (or /stripe)
        API->>DB: BookingPayment(ESCROW_HELD, escrowReleaseAt=max(now,startAt)+24h) + Outbox(booking.confirmed)
    end
    Cron->>DB: dispatchPendingEvents (* * * * *)
    Note over Cron: Syncs TravelPlan + BookingNotificationDispatcher<br/>(Socket.IO + in-app + push; email=false, sms=false)
    Cron->>GW: releaseEscrowToAvailable (*/15m)
    Note over GW: Razorpay: PATCH /transfers/:id {on_hold:false}<br/>Stripe: 100% NO-OP! Always returns released=true!
    Cron->>DB: VendorWalletLedger (ESCROW_RELEASE_DEBIT + AVAILABLE_CREDIT)
```

> **Note:** If a payment is captured *after* expiry/cancellation, `BookingPayment` moves to `LATE_CAPTURE_REFUND_PENDING` and emits `DomainOutboxEvent('payment.late_capture_refund_pending')`. **`DomainOutboxService.deliverEvent` (`:124-151`) has NO handler for that event and silently marks it `PROCESSED`!**

---

## 4. Cancellation & Refund Flow

`CancellationRefundService.ts:32-71`:

| Policy Key | Refund Tiers | Host Cancel Penalty Score |
| --- | --- | ---: |
| `flexible_24h` | `100%` if `>= 24h` before start, else `0%` | `10` |
| `moderate_72h` *(default)* | `100%` if `>= 72h`, `50%` if `>= 24h`, else `0%` | `15` |
| `strict` | `50%` if `>= 168h` (7d), else `0%` | `20` |
| `custom` | `100%` if `>= 48h`, `50%` if `>= 12h`, else `0%` | `10` |

- **Vendor cancellation:** Always **`100%` refund** + decrements `VendorOrganization.reliabilityScore`. Requires `reason` (`length >= 3`) when `accepted`/`confirmed`.
- **Traveler cancellation:** Blocked on `accepted`/`confirmed` when `startAt <= now`.
- **Execution:** If a `BookingPayment` exists, creates `RefundRecord(PENDING → PROCESSED | FAILED)`, calls gateway `reverseTransfer` + `refund` (or mock IDs if unconfigured / `*_mock_*`), debits `VendorWalletLedger` (`REFUND_DEBIT`), updates `BookingPayment` (`REFUNDED` / `PARTIALLY_REFUNDED`), and enqueues `DomainOutboxEvent('booking.cancelled')`.

---

## 5. Payment Mode Reality Matrix

**Never equate a recorded ledger entry with a real money transfer.**

| Mode | Listing Config | Checkout `paymentMode` | Real Charge Taken? | Escrow Hold & Release? | Vendor Payout Transfer? | Current Truth in Code |
| --- | --- | --- | --- | --- | --- | --- |
| **Quote-only / On-request** | `DIRECT` + `basePriceMinor = 0` (or photographer blueprint intent) | `PAY_AT_HOST` (fallback; no quote engine) | **No** | **No** | **No** | **Partial / Proposed:** Traveler sees `"Quote on request"`; no quote-proposal, counter-offer, or milestone payment flow exists. |
| **External / Direct pay** | `listingPaymentMode = 'DIRECT'` | `PAY_AT_HOST` | **No** (settled off-platform between traveler & host) | **No** | **No** | **Implemented:** Records `BookingPayment(status='PAY_AT_HOST_CONFIRMED')`. Skips `payout_kyc` requirement on listing launch & expiry cron. |
| **Wakeru-collected (IN + INR)** | `listingPaymentMode = 'WAKERU_COLLECTED'` | `ONLINE_ESCROW` | **Conditional:** Real Razorpay Order if `RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` set; else **mock** | **Conditional:** Real `PATCH /transfers/:id` (`on_hold: false`) if configured; else no-op | **NO** — `createPayoutBatch` makes **zero** gateway calls | **Partial / Simulated Payouts:** Capture/escrow release wired to Razorpay Route *(Unverified live)*; payout batch withdrawal fabricates `pout_rzp_*` and marks `PAID_OUT` immediately. |
| **Wakeru-collected (US / EU / SEA / non-INR)** | `listingPaymentMode = 'WAKERU_COLLECTED'` | `ONLINE_ESCROW` | **Conditional:** Real Stripe PaymentIntent if `STRIPE_SECRET_KEY` set; else **mock** | **NO:** `createEscrowTransfer` never called; **`releaseTransfer` is a 100% no-op** | **NO** — `createPayoutBatch` fabricates `pout_stripe_*` | **Mock/Stub for Escrow Release & Payouts:** Only PaymentIntent creation & refund/reversal hit Stripe API *(Unverified live)*. |
| **Admin "Mark Paid Out"** | N/A | N/A | **No** | **No** | **NO** (DB status update only) | **DB-Only:** `adminUpdatePayoutBatchStatus` updates `PayoutBatch.status` and marks issued `VendorInvoice.status = 'paid'` with advisory lock `2014`. |

---

## 6. Vendor Payout, Wallet Ledger & GST Invoice Flow

1. **Wallet & Ledger:** `VendorPayoutAccount` holds `walletBalanceMinor` and `pendingEscrowMinor` (`BigInt`, serialized to strings). `VendorWalletLedger` entry types: `ESCROW_CREDIT`, `ESCROW_RELEASE_DEBIT`, `AVAILABLE_CREDIT`, `REFUND_DEBIT`, `PAYOUT_HOLD`, `PAYOUT_DEBIT`, `FEE_DEDUCTION`. Buckets: `PENDING_ESCROW`, `AVAILABLE`, `PAYOUT_PROCESSING`, `PAID_OUT`, `REFUNDED`.
2. **Vendor Payout Batch (`POST /vendor/payouts/batch`):** Acquires advisory lock per vendor, deducts `walletBalanceMinor`, links unbatched `AVAILABLE_CREDIT` rows whose exact sum equals `payoutAmount` (else leaves `linkedCredits = []`), fabricates `pout_stripe_*` / `pout_rzp_*` / `pout_local_*`, writes `PayoutBatch(status='PAID_OUT')` and `VendorWalletLedger(PAYOUT_DEBIT)` — **does NOT check `kycStatus === 'VERIFIED'` or `payoutsEnabled` and makes ZERO gateway calls.**
3. **Admin Invoice (`POST /admin/payouts/batches/:batchId/invoice`):** Advisory lock `2014`; idempotent (returns existing non-cancelled invoice); reconciles linked `BookingPayment` rows against `totalAmountMinor` (fails `400` on mismatch or missing fee details); uses float `Math.round(Number(...) * fxRate)` (precision drift risk vs `Decimal.js`).
4. **Notification Reality:** **No email/SMS/push** confirmed on payout batch creation or invoice issuance.

---

## 7. Secondary Lifecycles (Campaigns, Media, Support, Reviews)

| Lifecycle | Allowed States & Transitions | Notification & Audit | Known Gaps |
| --- | --- | --- | --- |
| **Ad Campaign** (`CampaignStateMachine.ts`) | `draft → pending_review` (`vendor\|admin`); `pending_review → active\|rejected` (`admin`; `active` requires verified active biz); `rejected → draft\|pending_review`; `active → paused\|budget_exhausted\|completed\|expired`; `paused → active\|completed`; `budget_exhausted → active\|paused\|completed`; `completed`/`expired` terminal. | Writes `VendorAuditLog`. No email/push confirmed. | Admin `reviewCampaign` (`admin.service.ts:67-88`) **bypasses `CampaignStateMachine`**. |
| **Business Media** | Upload starts `PENDING` → Admin sets `APPROVED \| REJECTED \| HIDDEN` (no transition guard). | **No `VendorAuditLog`**. No vendor notification confirmed. | `MediaModerationService` / `GoogleCloudImageSafetyModerator` are **unwired**; unknown action defaults to `APPROVED`; `HIDDEN` can stay cover. |
| **Support Ticket** | `open \| in_progress \| awaiting_user \| resolved \| closed`. Admin sets freely. Non-internal admin reply: `open → awaiting_user`. Vendor reply blocked on `closed`; reopens `awaiting_user \| resolved → open`. Vendor can `close` from any state. | Writes `VendorAuditLog` on create/status. UI explicitly warns email delivery is not confirmed synchronously. | No `bookingRequestId`/`businessId` ownership check on vendor create. |
| **Review & Review Report** | `BusinessReview` created directly as `published` (provenance computed server-side from booking/lead). `ReviewReport` starts `pending` → admin `dismissed`. Admin `DELETE /admin/reviews/:id` hard-deletes. | Dismiss writes `VendorAuditLog`; **delete writes NO audit log**. | No `resolve` endpoint for reports; vendor cannot flag/edit/delete reply. |

---

## 8. Notification Channels Summary

| Trigger | In-App DB | Push (FCM) | Socket.IO | Email (Resend/Brevo/SMTP) | SMS (Twilio) |
| --- | :---: | :---: | :---: | :---: | :---: |
| Vendor welcome / register | No | No | No | Yes *(Unverified live)* | No |
| Contact OTP (`email` / `sms`) | No | No | No | When channel=`email` *(Unverified)* | When channel=`sms` (`503` if unset) |
| Business verify / reject / suspend / reinstate | Yes | Yes | No | Yes *(Unverified live)* | No |
| Booking confirmed / cancelled (via Outbox) | Yes | Yes | `booking:status_updated` | **No** (`email: false`) | **No** (`sms: false`) |
| Inbox message / read receipt | DB only | No | `inbox:message` / `inbox:read` | No | No |
| Payout batch / invoice / media / campaign review | No | No | No | No | No |
| Support ticket reply | DB only | No | No | Not confirmed synchronously | No |
