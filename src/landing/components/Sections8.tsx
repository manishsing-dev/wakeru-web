'use client';
import { useState } from "react";
import { SectionHead, Reveal, inr, Avatar, CardPattern, AmbientMist, type CardPatternKind } from "../lib/ui";
import {
  IconCheck, IconArrow, IconPin, IconShield, IconLock, IconTicket,
} from "../lib/icons";

/* ═══════════════════════════════════════════════════════════════
   VENDOR COMMERCE PLATFORM — host portal capabilities preview
   ═══════════════════════════════════════════════════════════════ */

const CATEGORIES = [
  { emoji: "🏨", name: "Stays & Villas", note: "Rooms, availability & passes", color: "var(--landing-primary)" },
  { emoji: "🍽️", name: "Dining & Clubs", note: "Tables, menus & group splits", color: "#059669" },
  { emoji: "🏄", name: "Adventures", note: "Guided slots & crew capacity", color: "#2563eb" },
  { emoji: "🛋️", name: "Experiences", note: "Day passes & workshops", color: "#0284c7" },
  { emoji: "🧘", name: "Wellness", note: "Retreats & session bookings", color: "#7c3aed" },
];

const FUNNEL = [
  { stage: "Listing Impression", detail: "Search & map view" },
  { stage: "Detail Opened", detail: "Amenities & media" },
  { stage: "Rate / Split Check", detail: "Per-person calculator" },
  { stage: "Booking Request", detail: "Dates & party size" },
  { stage: "Booking Confirmed", detail: "Confirmed host instructions" },
];

const BOOKINGS = [
  { guest: "Group Booking #1", party: 6, dates: "Check-in window · 4 nights", status: "ACCEPTED", amount: 48000 },
  { guest: "Family Stay #2", party: 4, dates: "Weekend stay · 3 nights", status: "REQUESTED", amount: 32000 },
  { guest: "Crew Retreat #3", party: 8, dates: "Group request · 4 nights", status: "REQUESTED", amount: 72000 },
  { guest: "Weekend Slot #4", party: 2, dates: "Alternate dates requested", status: "DECLINED", amount: 18000 },
];

function StatusPill({ status }: { status: string }) {
  const map: Record<string, { bg: string; text: string; dot: string }> = {
    ACCEPTED: { bg: "bg-sea/12", text: "text-ink", dot: "bg-sea" },
    REQUESTED: { bg: "bg-sun/12", text: "text-ink", dot: "bg-sun" },
    DECLINED: { bg: "bg-coral/12", text: "text-coral", dot: "bg-coral" },
    COMPLETED: { bg: "bg-sky2/12", text: "text-ink", dot: "bg-sky2" },
  };
  const s = map[status] ?? map.REQUESTED;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full ${s.bg} ${s.text} px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider font-semibold`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {status}
    </span>
  );
}

export function VendorCommerce() {
  const [tab, setTab] = useState<"bookings" | "analytics" | "leads">("bookings");
  const [declineOpen, setDeclineOpen] = useState(false);

  return (
    <section id="vendor" className="relative landing-section-mist text-ink border-t border-ink/8 overflow-hidden">
      <AmbientMist />
      <div className="absolute inset-0 dots-light opacity-50" aria-hidden />
      <div className="relative z-10 mx-auto max-w-[90rem] px-5 sm:px-8 py-12 lg:py-16">
        <div className="grid lg:grid-cols-[1fr_1fr] gap-14 items-start">
          {/* left — pitch */}
          <div className="lg:sticky lg:top-28">
            <SectionHead
              dark={false}
              kicker="For hosts & vendors"
              title={[<>Turn your property</>, <>into a <span className="underline-stroke">booking machine.</span></>]}
              copy="Wakeru Local helps hosts set up listings, manage inquiries, offers and booking reviews in one place."
            />

            <Reveal delay={200}>
              <div className="mt-8 grid grid-cols-2 gap-3">
                {CATEGORIES.map((c, idx) => (
                  <div key={c.name} className="landing-glass relative overflow-hidden rounded-xl px-4 py-3.5 transition-all duration-300 hover:-translate-y-0.5 hover:border-coral/40">
                    <CardPattern kind={(["waves", "sun", "dunes", "rings", "waves"] as CardPatternKind[])[idx % 5]} className="opacity-65" />
                    <div className="relative z-10 flex items-center gap-2.5">
                      <span className="text-[1.2rem]">{c.emoji}</span>
                      <div>
                        <p className="font-display font-bold text-[0.92rem] leading-tight text-ink">{c.name}</p>
                        <p className="font-mono text-[10px] text-ink/55 mt-0.5">{c.note}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Reveal>

            <Reveal delay={320}>
              <div className="mt-6 flex flex-wrap gap-2.5">
                {["📍 1-click GPS capture", "🔑 Stay-pass preview", "💬 WhatsApp CRM", "🏷️ Flash offers", "⭐ Verified reviews"].map((f) => (
                  <span key={f} className="rounded-full bg-paper text-ink px-3.5 py-1.5 font-mono text-[10.5px] uppercase tracking-wider">{f}</span>
                ))}
              </div>
            </Reveal>
          </div>

          {/* right — live dashboard */}
          <div className="space-y-5">
            <Reveal>
              <div className="landing-glass relative overflow-hidden rounded-[1.5rem] text-ink p-6 sm:p-7">
                <CardPattern kind="dunes" className="opacity-60" />
                <div className="relative z-10">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="grid place-items-center h-10 w-10 rounded-xl bg-coral/12 text-coral"><IconTicket size={18} /></span>
                    <div>
                      <h3 className="font-display font-bold text-[1.15rem] text-ink">Sample Host Workspace</h3>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-ink/65">Boutique Stay · Direct Portal Preview</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-cream border border-slate-200 text-ink font-mono text-[9px] px-2.5 py-1 uppercase font-semibold">Interactive Preview</span>
                </div>

                {/* tabs */}
                <div className="mt-5 flex gap-1.5 p-1 rounded-full bg-cream border border-slate-200">
                  {(["bookings", "analytics", "leads"] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setTab(t)}
                      className={`flex-1 px-3 py-2 rounded-full text-[0.78rem] font-bold capitalize transition-all duration-300 ${tab === t ? "bg-coral text-white shadow-sm" : "text-ink/65 hover:text-ink"}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {/* bookings tab */}
                {tab === "bookings" && (
                  <div className="mt-5 anim-pop">
                    <div className="flex flex-wrap gap-2 mb-4">
                      {[
                        { label: "Sample Requests", count: 2 },
                        { label: "Accepted", count: 1 },
                        { label: "Declined", count: 1 },
                      ].map((p) => (
                        <span key={p.label} className="rounded-full bg-cream border border-slate-200 text-ink px-3 py-1 font-mono text-[10px] uppercase tracking-wider font-semibold">
                          {p.label} · {p.count}
                        </span>
                      ))}
                    </div>
                    <ul className="space-y-2.5">
                      {BOOKINGS.map((b) => (
                        <li key={b.guest} className="flex items-center gap-3 rounded-xl bg-paper border border-slate-200 px-4 py-3 transition-colors">
                          <Avatar name={b.guest} size={30} />
                          <span className="flex-1 min-w-0">
                            <span className="block font-semibold text-[0.88rem] text-ink truncate">{b.guest}</span>
                            <span className="block font-mono text-[10px] text-ink/65 mt-0.5">{b.party} guests · {b.dates}</span>
                          </span>
                          <span className="font-display font-bold text-[0.95rem] text-ink tabular-nums">{inr(b.amount)}</span>
                          <StatusPill status={b.status} />
                        </li>
                      ))}
                    </ul>
                    <div className="mt-4 flex gap-2">
                      <button className="flex-1 rounded-xl bg-coral text-white font-bold text-[0.82rem] py-2.5 hover:bg-coral2 transition-colors">✓ Accept Request</button>
                      <button onClick={() => setDeclineOpen(!declineOpen)} className="flex-1 rounded-xl bg-cream text-ink border border-slate-200 font-bold text-[0.82rem] py-2.5 hover:bg-slate-100 transition-colors">✕ Decline Reason</button>
                    </div>
                    {declineOpen && (
                      <div className="mt-3 rounded-xl bg-cream border border-slate-200 p-3 anim-pop">
                        <p className="font-mono text-[9.5px] uppercase tracking-wider text-ink/65 mb-2">Structured decline reason</p>
                        <div className="space-y-1.5">
                          {["Fully booked for this date", "Property under maintenance", "Party size exceeds capacity", "Custom reason"].map((r) => (
                            <label key={r} className="flex items-center gap-2.5 rounded-lg bg-white border border-slate-200 px-3 py-2 cursor-pointer">
                              <span className="h-3.5 w-3.5 rounded-full border border-slate-300" />
                              <span className="text-[0.82rem] text-ink/75">{r}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* analytics tab */}
                {tab === "analytics" && (
                  <div className="mt-5 anim-pop">
                    <div className="flex gap-2 mb-4">
                      <span className="rounded-full bg-cream border border-slate-200 text-ink px-3 py-1 font-mono text-[10px] uppercase tracking-wider font-semibold">Funnel Telemetry Preview</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 mb-5">
                      {[
                        { k: "Discovery Views", v: "Per Listing", note: "Real-time impressions" },
                        { k: "Detail Opens", v: "Session Depth", note: "Amenity & rate checks" },
                        { k: "Direct Leads", v: "CRM Inbox", note: "Party size & dates" },
                        { k: "Confirmed Payouts", v: "Zero Hidden Cuts", note: "Tracked per property" },
                      ].map((s) => (
                        <div key={s.k} className="rounded-xl bg-cream border border-slate-200 p-3">
                          <p className="font-mono text-[9px] uppercase tracking-wider text-ink/60">{s.k}</p>
                          <p className="font-display font-bold text-[1.02rem] text-ink mt-1">{s.v}</p>
                          <p className="font-mono text-[10px] text-ink/65 mt-0.5">{s.note}</p>
                        </div>
                      ))}
                    </div>
                    <p className="font-mono text-[9.5px] uppercase tracking-wider text-ink/65 mb-2.5">5-stage booking conversion funnel</p>
                    <div className="space-y-2">
                      {FUNNEL.map((f, i) => (
                        <div key={f.stage} className="flex items-center justify-between gap-3 rounded-lg bg-cream border border-slate-200 px-3 py-2">
                          <span className="font-mono text-[10.5px] font-semibold text-ink">0{i + 1} · {f.stage}</span>
                          <span className="font-mono text-[10px] text-ink/60">{f.detail}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* leads tab */}
                {tab === "leads" && (
                  <div className="mt-5 anim-pop">
                    <div className="flex flex-wrap gap-2 mb-4">
                      {[
                        { label: "Stage: Hot", count: "High intent" },
                        { label: "Stage: Warm", count: "Date check" },
                        { label: "Direct Chat", count: "1-tap follow-up" },
                      ].map((p) => (
                        <span key={p.label} className="rounded-full bg-cream border border-slate-200 text-ink px-3 py-1 font-mono text-[10px] uppercase tracking-wider font-semibold">
                          {p.label} · {p.count}
                        </span>
                      ))}
                    </div>
                    <ul className="space-y-2.5">
                      {[
                        { name: "Group Inquiry #1", dates: "Check-in window · 4 nights", party: 6, temp: "HOT" },
                        { name: "Family Stay Inquiry #2", dates: "Flexible weekend · 3 nights", party: 4, temp: "WARM" },
                        { name: "Custom Package #3", dates: "Group itinerary · 5 nights", party: 8, temp: "HOT" },
                      ].map((l) => (
                        <li key={l.name} className="flex items-center gap-3 rounded-xl bg-paper border border-slate-200 px-4 py-3">
                          <Avatar name={l.name} size={30} />
                          <span className="flex-1 min-w-0">
                            <span className="block font-semibold text-[0.88rem] text-ink truncate">{l.name}</span>
                            <span className="block font-mono text-[10px] text-ink/65 mt-0.5">{l.party} guests · {l.dates}</span>
                          </span>
                          <StatusPill status={l.temp === "HOT" ? "ACCEPTED" : "REQUESTED"} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              </div>
            </Reveal>

            {/* GPS capture card */}
            <Reveal delay={200}>
              <div className="rounded-[1.3rem] bg-paper border border-ink/10 p-5 shadow-lift">
                <div className="flex items-center gap-3">
                  <span className="grid place-items-center h-10 w-10 rounded-xl bg-coral/10 text-coral"><IconPin size={18} /></span>
                  <div className="flex-1">
                    <p className="font-display font-bold text-[0.95rem]">1-click GPS capture</p>
                    <p className="font-mono text-[10.5px] text-ink/50 mt-0.5">15.5045° N, 73.8278° E · Anjuna Beach</p>
                  </div>
                  <button className="rounded-full bg-paper text-ink px-4 py-2 font-bold text-[0.78rem] hover:bg-cream transition-colors">
                    📍 Capture
                  </button>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════════
   IoT SMART KEY — keyless check-in
   ═══════════════════════════════════════════════════════════════ */

export async function copySampleStayWifi(clipboard?: Pick<Clipboard, "writeText">): Promise<"copied" | "unavailable"> {
  try {
    if (!clipboard) return "unavailable";
    await clipboard.writeText("HostProperty_5G");
    return "copied";
  } catch {
    return "unavailable";
  }
}

export function SmartKey() {
  const [unlocked, setUnlocked] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "unavailable">("idle");

  return (
    <section id="smartkey" className="relative landing-section-mist text-ink border-t border-ink/8 overflow-hidden">
      <AmbientMist flip />
      <div className="absolute inset-0 topo" aria-hidden />
      <div className="relative z-10 mx-auto max-w-[90rem] px-5 sm:px-8 py-12 lg:py-16">
        <div className="grid lg:grid-cols-2 gap-14 items-center">
          <div>
            <SectionHead
              kicker="IoT smart key"
              title={[<>Stay details.</>, <><span className="text-coral">One clear pass.</span></>]}
              copy="Explore a sample digital stay pass for check-in information. This preview does not unlock a physical property or provide real access credentials. Follow confirmed host instructions."
            />
            <Reveal delay={200}>
              <ul className="mt-8 space-y-3 max-w-md">
                {[
                  ["🔐", "Illustrative access PIN (not a real lock credential)"],
                  ["📶", "Sample guest Wi-Fi name"],
                  ["📱", "Interactive simulated pass state"],
                  ["⏰", "Illustrative validity window"],
                  ["🎫", "Real access requires verified host instructions"],
                ].map(([icon, text]) => (
                  <li key={text} className="flex items-center gap-3 text-[0.92rem] text-ink/65">
                    <span className="text-lg">{icon}</span>
                    {text}
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>

          {/* key card */}
          <Reveal delay={150}>
            <div className="relative mx-auto max-w-sm">
              <div className="anim-float" style={{ ["--rot" as string]: "-1.5deg" }}>
                <div className="landing-glass relative overflow-hidden rounded-[1.6rem] p-6 sm:p-7 transition-all duration-700">
                  <CardPattern kind="sun" />
                  <div className="relative z-10 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <IconLock size={18} className={unlocked ? "text-ink" : "text-coral"} />
                      <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink/65">Digital Pass</span>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 font-mono text-[9px] uppercase tracking-wider font-semibold ${unlocked ? "bg-sea/15 text-ink" : "bg-coral/10 text-coral"}`}>
                      {unlocked ? "PREVIEW OPEN" : "PREVIEW LOCKED"}
                    </span>
                  </div>

                  <div className="mt-5">
                    <p className="font-display font-bold text-[1.3rem] text-ink">Sample Stay Pass</p>
                    <p className="font-mono text-[10.5px] text-ink/65 mt-1">Boutique Villa · Check-in Pass Preview</p>
                  </div>

                  {/* PIN display */}
                  <div className="mt-6 rounded-xl bg-cream border border-slate-200 p-4">
                    <p className="font-mono text-[9.5px] uppercase tracking-wider text-ink/65">Access PIN</p>
                    <p className="mt-1.5 font-mono font-bold text-[2rem] text-ink tracking-[0.3em] tabular-nums">
                      {unlocked ? "4 8 2 1 9 6" : "• • • • • •"}
                    </p>
                  </div>

                  {/* Wi-Fi */}
                  <div className="mt-3 rounded-xl bg-cream border border-slate-200 p-4 flex items-center justify-between">
                    <div>
                      <p className="font-mono text-[9.5px] uppercase tracking-wider text-ink/65">Guest Wi-Fi</p>
                      <p className="font-display font-bold text-[0.95rem] text-ink mt-0.5">HostProperty_5G</p>
                      <p className="font-mono text-[11px] text-ink/65 mt-0.5">Illustrative Wi-Fi name only</p>
                    </div>
                    <button
                      type="button"
                      aria-live="polite"
                      onClick={async () => setCopyStatus(await copySampleStayWifi(navigator.clipboard))}
                      className={`rounded-lg px-3 py-2 font-mono text-[10px] uppercase tracking-wider font-semibold transition-all duration-300 ${copyStatus === "copied" ? "bg-sea text-ink" : "bg-paper text-ink/65 hover:bg-paper"}`}
                    >
                      {copyStatus === "copied" ? "✓ Copied" : copyStatus === "unavailable" ? "Copy unavailable" : "Copy sample"}
                    </button>
                  </div>

                  {/* validity */}
                  <div className="mt-3 flex items-center justify-between font-mono text-[10px] text-ink/65">
                    <span>Valid from: Aug 18, 2:00 PM</span>
                    <span>→ Aug 22, 11:00 AM</span>
                  </div>

                  {/* unlock button */}
                  <button
                    onClick={() => setUnlocked(!unlocked)}
                    className={`mt-5 w-full rounded-xl py-3.5 font-bold text-[0.92rem] transition-all duration-500 ${unlocked ? "bg-paper border border-ink/10 text-ink hover:bg-cream" : "bg-coral text-ink hover:bg-coral2 shadow-[0_8px_24px_-8px_var(--landing-primary-shadow)]"}`}
                  >
                    {unlocked ? "🔒 Close preview" : "🔓 Open preview"}
                  </button>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════════
   ADMIN CONSOLE — governance & platform oversight architecture
   ═══════════════════════════════════════════════════════════════ */

const GOVERNANCE_CONTROLS = [
  { area: "KYC Review Queue", detail: "Business license, tax ID & property check", badge: "Verification" },
  { area: "Media Moderation", detail: "Approve or flag uploaded listing photos", badge: "Quality" },
  { area: "Demand & Categories", detail: "Track search volume across destination hubs", badge: "Analytics" },
  { area: "Dispute & Reports", detail: "Review flagged business reviews & issues", badge: "Trust" },
  { area: "Step-Up Payout Gate", detail: "Signed authorization for payout actions", badge: "Security" },
];

const AUDIT_SCHEMA = [
  { action: "VERIFICATION_APPROVED", scope: "Admin KYC Review", icon: "✓" },
  { action: "BOOKING_DECISION", scope: "Host Accept / Decline", icon: "🔑" },
  { action: "MEDIA_MODERATION", scope: "Asset Compliance Check", icon: "🖼️" },
  { action: "KYC_SUBMITTED", scope: "Vendor Onboarding", icon: "📋" },
  { action: "PAYOUT_STEP_UP", scope: "Verified Payout Event", icon: "🔐" },
];

export function AdminConsole() {
  return (
    <section id="admin" className="relative landing-section-mist text-ink border-t border-slate-200 overflow-hidden">
      <AmbientMist />
      <div className="relative z-10 mx-auto max-w-[90rem] px-5 sm:px-8 py-12 lg:py-16">
        <SectionHead
          dark={false}
          kicker="Platform operations"
          title={[<>One console for</>, <>trust, verification &amp; oversight.</>]}
          copy="Built-in admin tooling for KYC verification queues, listing quality checks, regional demand intelligence, and immutable audit logs."
        />

        <div className="mt-12 grid lg:grid-cols-3 gap-5">
          {/* Verification workflow */}
          <Reveal>
            <div className="landing-glass relative overflow-hidden rounded-[1.4rem] text-ink p-6 h-full">
              <CardPattern kind="waves" className="opacity-65" />
              <p className="relative z-10 font-mono text-[10px] uppercase tracking-[0.2em] text-coral">Host onboarding lifecycle</p>
              <div className="mt-4 space-y-4">
                {[
                  { k: "Draft Setup", v: "Step 1", note: "Host configures location, rooms & rates" },
                  { k: "KYC Submitted", v: "Step 2", note: "Registration & identity documents attached" },
                  { k: "Admin Review", v: "Step 3", note: "Compliance & address verification check" },
                  { k: "Approved Live", v: "Step 4", note: "Listing unlocked in public Discover search" },
                ].map((s) => (
                  <div key={s.k} className="flex items-center justify-between border-b border-slate-200 pb-3 last:border-0 last:pb-0">
                    <span>
                      <span className="block font-semibold text-[0.88rem] text-ink">{s.k}</span>
                      <span className="block font-mono text-[10px] text-ink/60 mt-0.5">{s.note}</span>
                    </span>
                    <span className="rounded-full bg-cream border border-slate-200 px-2.5 py-1 font-mono text-[10px] font-bold text-ink">{s.v}</span>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>

          {/* Governance controls */}
          <Reveal delay={120}>
            <div className="landing-glass relative overflow-hidden rounded-[1.4rem] p-6 h-full">
              <CardPattern kind="rings" className="opacity-65" />
              <p className="relative z-10 font-mono text-[10px] uppercase tracking-[0.2em] text-ink/55">Operations modules</p>
              <ul className="mt-4 space-y-2.5">
                {GOVERNANCE_CONTROLS.map((h) => (
                  <li key={h.area} className="flex items-center gap-2.5 rounded-lg bg-cream px-3 py-2.5 border border-slate-200 transition-colors hover:border-coral/40">
                    <IconPin size={13} className="text-coral shrink-0" />
                    <span className="flex-1 min-w-0">
                      <span className="block font-semibold text-[0.82rem] truncate text-ink">{h.area}</span>
                      <span className="block font-mono text-[9.5px] text-ink/55 mt-0.5">{h.detail}</span>
                    </span>
                    <span className="font-mono text-[10px] text-coral font-semibold">{h.badge}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>

          {/* Audit log schema */}
          <Reveal delay={240}>
            <div className="landing-glass relative overflow-hidden rounded-[1.4rem] text-ink p-6 h-full">
              <CardPattern kind="dunes" className="opacity-65" />
              <div className="relative z-10 flex items-center justify-between">
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink/55">Immutable audit events</p>
                <IconShield size={14} className="text-coral" />
              </div>
              <ul className="mt-4 space-y-2.5">
                {AUDIT_SCHEMA.map((log, i) => (
                  <li key={i} className="flex items-center gap-3 rounded-lg bg-cream border border-slate-200 px-3 py-2.5">
                    <span className="text-[0.9rem]">{log.icon}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-mono text-[10.5px] text-ink font-semibold truncate">{log.action}</span>
                      <span className="block font-mono text-[9px] text-ink/60 mt-0.5">{log.scope}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 font-mono text-[9.5px] text-ink/60 uppercase tracking-wider">Chronological · Traceable · RBAC-gated</p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════════
   DIRECT BOOKING COMMERCE — honest architecture & sample format
   ═══════════════════════════════════════════════════════════════ */

const BOOKABLE = [
  {
    emoji: "🏨",
    name: "Boutique Villas & Stays",
    location: "Coastal & Mountain Destinations",
    price: "Listed nightly rate",
    capacity: "Group friendly (2–12 guests)",
    amenities: ["Instant Group Split", "Amenity Tags", "House Policies"],
    badge: "Sample Stay Format",
  },
  {
    emoji: "🏄",
    name: "Outdoor & Water Charters",
    location: "Certified Local Operators",
    price: "Per-person slot pricing",
    capacity: "Small groups & crews",
    amenities: ["Gear Included", "Time-Slot Booking", "Safety Info"],
    badge: "Sample Activity Format",
  },
  {
    emoji: "🧭",
    name: "Local Heritage Guides",
    location: "City Walks & Day Routes",
    price: "Fixed group session fee",
    capacity: "Shared crew expense",
    amenities: ["Itinerary Stop Link", "Multilingual", "Direct Chat"],
    badge: "Sample Guide Format",
  },
  {
    emoji: "🍽️",
    name: "Group Dining & Tables",
    location: "Host Restaurants & Cafés",
    price: "Group table packages",
    capacity: "Multi-guest reservations",
    amenities: ["Pre-Set Menus", "Auto Bill Link", "Group Split Ready"],
    badge: "Sample Dining Format",
  },
];

const COMPARISON = [
  { feature: "Pricing model", tripsplit: "Transparent listed rate", others: "Stacked convenience markups" },
  { feature: "Host connection", tripsplit: "Direct host channel", others: "Intermediary support tickets" },
  { feature: "Expense tracking", tripsplit: "Auto-logged to trip ledger", others: "Separate manual entry" },
  { feature: "Group cost split", tripsplit: "Built-in per-person preview", others: "External calculator required" },
  { feature: "Check-in info", tripsplit: "Digital pass workflow", others: "Manual thread messages" },
];

export function DirectBooking() {
  return (
    <section id="book" className="relative landing-section-mist text-ink border-t border-ink/8 overflow-hidden">
      <AmbientMist flip />
      <div className="absolute inset-0 dots-light opacity-50" aria-hidden />
      <div className="relative z-10 mx-auto max-w-[90rem] px-5 sm:px-8 py-12 lg:py-16">
        <div className="grid lg:grid-cols-[1fr_1fr] gap-14 items-start">
          {/* left — the pitch */}
          <div className="lg:sticky lg:top-28">
            <SectionHead
              dark={false}
              kicker="Direct booking commerce"
              title={[<>Book the trip.</>, <><span className="underline-stroke">Don&apos;t just track it.</span></>]}
              copy="Explore verified venues and connect with hosts. Eligible listings support direct pay-at-host booking; other listings require a host quote. Review the confirmed price and terms before booking."
            />

            <Reveal delay={200}>
              <div className="landing-glass mt-8 rounded-[1.3rem] text-ink p-6">
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-coral">Direct Host Model vs. Typical Aggregators</p>
                <div className="mt-4 space-y-0">
                  {COMPARISON.map((row, i) => (
                    <div key={row.feature} className={`grid grid-cols-3 gap-3 py-3 ${i < COMPARISON.length - 1 ? "border-b border-slate-200" : ""}`}>
                      <span className="text-[0.85rem] text-ink/65">{row.feature}</span>
                      <span className="text-[0.85rem] font-bold text-ink">{row.tripsplit}</span>
                      <span className="text-[0.82rem] text-ink/55">{row.others}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex items-center gap-2 rounded-lg bg-cream border border-slate-200 px-3 py-2.5">
                  <IconCheck size={14} className="text-coral shrink-0" />
                  <p className="text-[0.82rem] text-ink">
                    Designed for direct host pricing linked straight into your trip ledger.
                  </p>
                </div>
              </div>
            </Reveal>

            <Reveal delay={320}>
              <div className="mt-6 flex flex-wrap gap-2.5">
                {["🏨 Villas & stays", "🧭 Local guides", "🏄 Adventures", "🍽️ Dining", "🧘 Wellness", "🍹 Nightlife"].map((c) => (
                  <span key={c} className="rounded-full bg-paper border border-ink/10 px-3.5 py-1.5 font-semibold text-[0.82rem] text-ink/75">{c}</span>
                ))}
              </div>
            </Reveal>
          </div>

          {/* right — bookable listings */}
          <div className="space-y-4">
            {BOOKABLE.map((v, i) => (
              <Reveal key={v.name} delay={i * 100}>
                <article className="landing-glass relative overflow-hidden group rounded-[1.3rem] p-5 transition-all duration-300 hover:-translate-y-1 hover:border-coral/40">
                  <CardPattern kind={(["waves", "sun", "dunes", "rings"] as CardPatternKind[])[i % 4]} className="opacity-65" />
                  <div className="relative z-10 flex items-start gap-4">
                    <span className="grid place-items-center h-14 w-14 rounded-xl bg-cream border border-slate-200 text-[1.8rem] shrink-0">{v.emoji}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-display font-bold text-[1.1rem] leading-tight text-ink">{v.name}</h3>
                          <p className="font-mono text-[10.5px] text-ink/55 mt-0.5 flex items-center gap-1.5">
                            <IconPin size={11} className="text-coral" /> {v.location}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-coral/10 text-coral px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-wider font-semibold whitespace-nowrap">
                          {v.badge}
                        </span>
                      </div>

                      <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[10.5px] text-ink/60">{v.capacity}</span>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {v.amenities.map((a) => (
                          <span key={a} className="rounded-full bg-cream border border-slate-200 px-2.5 py-0.5 font-mono text-[9.5px] text-ink/70">{a}</span>
                        ))}
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-3">
                        <p className="font-display font-bold text-[1rem] text-ink">{v.price}</p>
                        <a href="/discover" className="rounded-full bg-coral text-white px-4 py-2 font-bold text-[0.78rem] hover:bg-coral2 transition-colors duration-300 flex items-center gap-1.5">
                          Explore <IconArrow size={13} />
                        </a>
                      </div>
                    </div>
                  </div>
                </article>
              </Reveal>
            ))}

            <Reveal delay={450}>
              <div className="rounded-[1.3rem] bg-paper text-ink p-5 border border-slate-200 shadow-lift flex items-center gap-4">
                <span className="grid place-items-center h-12 w-12 rounded-xl bg-coral/10 text-coral shrink-0">
                  <IconShield size={20} />
                </span>
                <div className="flex-1">
                  <p className="font-display font-bold text-[0.98rem] text-ink">Verification-gated onboarding.</p>
                  <p className="text-[0.82rem] text-ink/65 mt-0.5">Hosts submit business license, tax ID, and property details for admin verification before going live.</p>
                </div>
                <span className="rounded-full bg-cream border border-slate-200 text-ink font-mono text-[9px] px-2.5 py-1 uppercase shrink-0 font-semibold">KYC Ready</span>
              </div>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}
