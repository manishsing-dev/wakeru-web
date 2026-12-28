'use client';
import { useState } from "react";
import { SectionHead, Reveal, MaskLines, WaveBands, CardPattern, AmbientMist, type CardPatternKind } from "../lib/ui";
import {
  IconArrow, IconCheck, IconRoute, IconReceipt, IconSplit, IconWallet, IconChart, IconUsers,
  IconCamera, IconMap, IconCompass, IconBell, IconTrophy, IconMedal, IconPin, IconSpark,
  IconInstagram, IconXSocial, IconLinkedIn, Logo, IconPlane, IconCalendar, IconLink, IconEye,
  IconTicket, IconLock, IconShield,
} from "../lib/icons";
import { IMG } from "../lib/images";

/* ================= CREW USE CASES ================= */
const CREW_SCENARIOS: Array<{
  tag: string;
  title: string;
  copy: string;
  meta: string;
  icon: string;
  pattern: CardPatternKind;
}> = [
  {
    tag: "FRIENDS & WEEKEND TRIPS",
    title: "Shared costs without end-of-trip guesswork",
    copy: "Keep accommodation, shared rides, meals, and tickets in one live ledger so everyone sees who owes what at any moment.",
    meta: "2 to 12 travelers · Instant splits",
    icon: "🧳",
    pattern: "sun",
  },
  {
    tag: "MULTI-CITY CREWS",
    title: "Itineraries, stops & multi-currency math in sync",
    copy: "Plan multi-stop routes alongside budgets and currency conversions instead of switching between notes, maps, and spreadsheets.",
    meta: "Multi-currency · Stop-by-stop view",
    icon: "🗺️",
    pattern: "waves",
  },
  {
    tag: "STAYS & LOCAL HOSTS",
    title: "Direct discovery, inquiries & digital stay info",
    copy: "Travelers explore local venues and compare options, while verified hosts manage listings, bookings, and leads in one portal.",
    meta: "Traveler + Host workspaces",
    icon: "🏨",
    pattern: "dunes",
  },
];

export function Testimonials() {
  return (
    <section id="stories" className="relative landing-section-mist text-ink border-t border-slate-200 overflow-hidden">
      <AmbientMist flip />
      <div className="relative z-10 mx-auto max-w-[90rem] px-5 sm:px-8 py-12 lg:py-16">
        <SectionHead
          kicker="Built for real workflows"
          title={[<>Travelers focus on the trip.</>, <>Wakeru handles the coordination.</>]}
        />
        <div className="mt-12 grid md:grid-cols-3 gap-6 max-w-6xl mx-auto">
          {CREW_SCENARIOS.map((s, i) => (
            <Reveal key={s.tag} delay={i * 120}>
              <article className="landing-glass relative h-full rounded-2xl text-ink p-6 transition-all duration-300 hover:-translate-y-1 hover:border-coral/40 flex flex-col justify-between overflow-hidden">
                <CardPattern kind={s.pattern} />
                <div className="relative z-10">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.2em] text-coral font-semibold">{s.tag}</span>
                    <span className="grid place-items-center h-9 w-9 rounded-xl bg-cream border border-slate-200 text-lg">{s.icon}</span>
                  </div>
                  <h3 className="mt-4 font-display text-[1.18rem] font-bold leading-snug text-ink">{s.title}</h3>
                  <p className="mt-2.5 text-[0.9rem] leading-relaxed text-ink/70">{s.copy}</p>
                </div>
                <div className="relative z-10 mt-6 pt-4 border-t border-dashed border-slate-200 flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-ink/55">{s.meta}</span>
                  <span className="rounded-full bg-cream border border-slate-200 px-2.5 py-0.5 font-mono text-[9px] uppercase text-ink/70">Workflow</span>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ================= FEATURE GRID ================= */
const FEATURES: { icon: React.ReactNode; title: string; copy: string }[] = [
  { icon: <IconRoute size={19} />, title: "Trip Planning", copy: "Plan destinations, stops, itineraries and travel details." },
  { icon: <IconCalendar size={19} />, title: "Day-by-Day Schedule", copy: "Organize each day into morning, afternoon, sunset and stay segments." },
  { icon: <IconCheck size={19} />, title: "Packing Checklist", copy: "Group packing list with real-time progress tracking." },
  { icon: <IconReceipt size={19} />, title: "Expense Tracking", copy: "Track every expense across the journey." },
  { icon: <IconCamera size={19} />, title: "AI Receipt OCR", copy: "Extract receipt lines, then review prices, tax and optional tip." },
  { icon: <IconSplit size={19} />, title: "Smart Splitting", copy: "Equal, custom, or line-item assignment with proportional tax." },
  { icon: <IconCheck size={19} />, title: "Settlements", copy: "Greedy min-cash-flow algorithm simplifies who owes whom." },
  { icon: <IconLink size={19} />, title: "WhatsApp Ledger", copy: "1-click formatted settlement share via WhatsApp." },
  { icon: <IconWallet size={19} />, title: "Multi-Currency", copy: "Track expenses in INR, USD, EUR, GBP, JPY, AED and THB with reviewed exchange rates." },
  { icon: <IconChart size={19} />, title: "Budget Health", copy: "Real-time gauge of spend vs. budget with category breakdown." },
  { icon: <IconCompass size={19} />, title: "Discover Directory", copy: "Fuzzy search across verified stays, dining and adventures." },
  { icon: <IconEye size={19} />, title: "Comparison Matrix", copy: "Compare up to 4 venues side-by-side on price, rating and amenities." },
  { icon: <IconUsers size={19} />, title: "Friends", copy: "Travel and collaborate with your crew." },
  { icon: <IconMap size={19} />, title: "Maps", copy: "Visualize your journey and destinations." },
  { icon: <IconCompass size={19} />, title: "Insights", copy: "Understand your travel and spending patterns." },
  { icon: <IconBell size={19} />, title: "Reminders", copy: "Never forget a payment." },
  { icon: <IconTrophy size={19} />, title: "Achievements", copy: "Turn travel milestones into achievements." },
  { icon: <IconMedal size={19} />, title: "Leaderboards", copy: "Compete with your travel crew." },
  { icon: <IconPin size={19} />, title: "Trip Stories", copy: "Turn completed trips into memories." },
  { icon: <IconSpark size={19} />, title: "Year in Review", copy: "See your entire travel year." },
  { icon: <IconTicket size={19} />, title: "Vendor Commerce", copy: "Host portal with listing setup, location, inquiries and offers." },
  { icon: <IconLock size={19} />, title: "IoT Smart Key", copy: "Digital stay-pass preview with sample access and validity information." },
  { icon: <IconShield size={19} />, title: "Admin Console", copy: "KPIs, verification queue, demand velocity and audit logs." },
  { icon: <IconPin size={19} />, title: "Direct Booking", copy: "Book villas, guides, and experiences directly from verified hosts. No middlemen." },
];

export function FeatureGrid() {
  return (
    <section id="all-features" className="relative landing-section-mist text-ink border-t border-ink/8 overflow-hidden">
      <AmbientMist />
      <div className="relative z-10 mx-auto max-w-[90rem] px-5 sm:px-8 py-12 lg:py-16">
        <SectionHead
          dark={false}
          kicker="The full toolkit"
          title={[<>24 tools you can stop</>, <>juggling between apps.</>]}
        />
        <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={(i % 3) * 90}>
              <div className="landing-glass relative overflow-hidden group flex items-start gap-4 rounded-2xl p-5 transition-all duration-300 hover:border-coral/50 hover:-translate-y-1 h-full">
                <CardPattern kind={(["waves", "sun", "dunes", "rings"] as CardPatternKind[])[i % 4]} className="opacity-55" />
                <span className="relative z-10 grid place-items-center h-10 w-10 rounded-xl bg-cream border border-slate-200 text-coral transition-all duration-500 group-hover:bg-coral group-hover:text-white group-hover:-rotate-6 shrink-0">
                  {f.icon}
                </span>
                <span className="relative z-10">
                  <span className="block font-display font-bold text-[1.02rem] tracking-tight">{f.title}</span>
                  <span className="block mt-1 text-[0.85rem] text-ink/60 leading-relaxed">{f.copy}</span>
                </span>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ================= PRICING ================= */
export function Pricing() {
  return (
    <section id="pricing" className="relative landing-section-mist text-ink border-t border-ink/8 overflow-hidden">
      <AmbientMist flip />
      <div className="absolute inset-0 dots-light opacity-60" aria-hidden />
      <div className="relative z-10 mx-auto max-w-[90rem] px-5 sm:px-8 py-12 lg:py-16">
        <SectionHead
          center
          kicker="Pricing"
          title={[<>Start free. Upgrade</>, <>when the trips get bigger.</>]}
          copy="No card needed to plan your first trip."
        />

        <div className="mt-14 grid md:grid-cols-2 gap-6 max-w-4xl mx-auto items-stretch">
          {/* free */}
          <Reveal>
            <div className="landing-glass relative h-full rounded-[1.5rem] p-7 sm:p-8 flex flex-col overflow-hidden">
              <CardPattern kind="rings" />
              <div className="relative z-10 flex flex-1 flex-col">
                <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-ink/65">Drifter</p>
                <p className="mt-3 font-display font-bold text-[2.6rem] text-ink leading-none">Free</p>
                <p className="mt-1 font-mono text-[11px] uppercase tracking-wider text-ink/65">forever · every trip</p>
                <div className="my-6 flex items-center gap-4" aria-hidden>
                  <span className="h-px flex-1 bg-slate-200" />
                  <span className="perf-y h-6" />
                  <span className="h-px flex-1 bg-slate-200" />
                </div>
                <ul className="space-y-3">
                  {["Unlimited trips & itineraries", "Expense tracking & smart splitting", "Simplified settlements", "Trip budgets & timeline", "Invite up to 8 travelers per trip"].map((f) => (
                    <li key={f} className="flex items-center gap-3 text-[0.92rem] text-ink/65">
                      <span className="grid place-items-center rounded-full bg-sea/15 text-ink" style={{ height: 22, width: 22 }}><IconCheck size={12} /></span>
                      {f}
                    </li>
                  ))}
                </ul>
                <div className="mt-auto pt-8">
                  <a href="/dashboard" className="group w-full inline-flex items-center justify-center gap-2 rounded-full border border-slate-200 bg-white/90 hover:bg-white px-6 py-3.5 font-bold text-[0.92rem] transition-all duration-300 hover:-translate-y-0.5">
                    Start for free <IconArrow size={15} className="transition-transform duration-300 group-hover:translate-x-1" />
                  </a>
                </div>
              </div>
            </div>
          </Reveal>
          {/* plus */}
          <Reveal delay={140}>
            <div className="landing-glass relative h-full rounded-[1.5rem] border-coral/40 p-7 sm:p-8 flex flex-col overflow-hidden shadow-[0_20px_50px_-24px_var(--landing-primary-shadow)]">
              <CardPattern kind="sun" />
              <div className="relative z-10 flex flex-1 flex-col">
                <span className="rounded-full bg-cream border border-slate-200 self-end text-ink font-mono text-[9px] px-3 py-1 uppercase font-semibold mb-1">Hosts &amp; Teams</span>
                <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-coral">Host &amp; Pro Suite</p>
                <p className="mt-3 font-display font-bold text-[2.2rem] text-ink leading-none">
                  Early Access
                </p>
                <p className="mt-1 font-mono text-[11px] uppercase tracking-wider text-ink/65">built for verified hosts &amp; power travelers</p>
                <div className="my-6 flex items-center gap-4" aria-hidden>
                  <span className="h-px flex-1 bg-slate-200" />
                  <span className="perf-y h-6" />
                  <span className="h-px flex-1 bg-slate-200" />
                </div>
                <ul className="space-y-3">
                  {["Everything in Drifter", "Receipt scanning & line-item splits", "Insights & spending analytics", "Host listing, bookings & CRM inbox", "Digital stay-pass workflow preview", "Unlimited travelers per trip"].map((f) => (
                    <li key={f} className="flex items-center gap-3 text-[0.92rem] text-ink/65">
                      <span className="grid place-items-center rounded-full bg-coral/15 text-coral" style={{ height: 22, width: 22 }}><IconCheck size={12} /></span>
                      {f}
                    </li>
                  ))}
                </ul>
                <div className="mt-auto pt-8">
                  <a href="/dashboard" className="group w-full inline-flex items-center justify-center gap-2 rounded-full bg-coral hover:bg-coral2 px-6 py-3.5 font-bold text-[0.92rem] text-white transition-all duration-300 hover:-translate-y-0.5 shadow-[0_12px_32px_-10px_var(--landing-primary-shadow)]">
                    Explore Workspace <IconArrow size={15} className="transition-transform duration-300 group-hover:translate-x-1" />
                  </a>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
        <Reveal delay={250}>
          <p className="mt-8 text-center font-mono text-[11px] uppercase tracking-[0.2em] text-ink/65">
            Free core trip splitting · Host onboarding open for direct partners
          </p>
        </Reveal>
      </div>
    </section>
  );
}

/* ================= FAQ ================= */
const FAQS = [
  { q: "What is Wakeru?", a: "Wakeru is a travel companion for groups — one app that combines trip planning, shared expense tracking, fair splitting, settlements, travel insights, friends, reminders, achievements and trip memories." },
  { q: "Is Wakeru only for splitting expenses?", a: "No. Splitting is one part of the journey. Wakeru covers the whole arc: plan the itinerary, track spending, manage budgets, settle up, then relive the trip through stories, insights and your year in review." },
  { q: "Can I plan my entire trip in Wakeru?", a: "Yes — destinations, stops, dates, travel segments, bookings and budget live on one itinerary timeline that your whole crew can see and edit." },
  { q: "Can multiple people add expenses?", a: "Absolutely. Everyone in the trip can add expenses in real time. Each one is timestamped, categorized and attributed to the person who paid." },
  { q: "Can expenses be split differently?", a: "Yes. Split equally, by custom amounts, or by weighted shares — Wakeru recalculates everyone's share instantly and always balances to the exact rupee." },
  { q: "How does Wakeru calculate settlements?", a: "It uses a greedy min-cash-flow algorithm that works out each person's net balance, then simplifies the group into the fewest possible payments — so three transfers can replace six." },
  { q: "Can I track a trip budget?", a: "Yes. Set a budget, watch spend against it in real time, and see burn-per-day, category breakdowns and what's left." },
  { q: "Can I invite friends?", a: "Yes — share an invite link, manage your crew, and keep a history of shared trips and activity with each friend." },
  { q: "Can I track receipts?", a: "Yes. Attach receipt photos to expenses, or use the AI OCR scanner that reads the bill in 4 stages — contrast, OCR, dish parsing, and tax verification — then assigns each line item to specific travelers." },
  { q: "Does Wakeru work for couples and families?", a: "Very well. It works for any group size from two upwards — honeymoons, family reunions, festivals, road trips." },
  { q: "Can I see my travel history?", a: "Yes. Completed trips become stories with stats, stops and memories, and everything feeds your personal travel history." },
  { q: "What are Wakeru achievements?", a: "Milestones you earn by traveling — trips completed, destinations visited, budgets honored, streaks kept. Fun, lightly competitive, never naggy." },
  { q: "Can I see my year in review?", a: "Yes. At year-end Wakeru wraps your trips, cities, friends, spending and achievements into a personal travel recap." },
  { q: "Does Wakeru support multiple currencies?", a: "Yes. Track expenses across INR, USD, EUR, GBP, JPY, AED and THB with recorded exchange rates and trip budget information. The landing converter uses illustrative rates." },
  { q: "Can I share the settlement on WhatsApp?", a: "Yes. One tap generates a beautifully formatted settlement summary, copies it to your clipboard, and opens WhatsApp with the message pre-filled — ready to send to the group." },
  { q: "Is there a day-by-day itinerary planner?", a: "Yes. Organize each day into 4 segments — morning, afternoon, sunset and stay — with a group packing checklist that tracks progress in real time." },
  { q: "Can I discover and compare venues?", a: "Yes. The Discover Directory lets you search verified stays, dining and adventures, then compare up to 4 venues side-by-side on price, capacity, ratings and amenities." },
  { q: "Can vendors and hosts list their properties?", a: "Yes. Wakeru Local supports listing setup for boutique villas, beach clubs, dive schools and dining lounges, with host inquiries, offers, verification and booking review." },
  { q: "What is the IoT smart key?", a: "The sample digital stay pass shows how check-in details could be presented. Physical lock integration and automatic access credentials are not available in this preview. Follow the host’s confirmed check-in instructions." },
  { q: "Is there an admin console for platform operators?", a: "Yes. One console shows platform KPIs, partner verification queue, regional demand velocity intelligence, and immutable audit logs — everything trust & safety and investors need." },
  { q: "Can I book stays, guides, and experiences directly on Wakeru?", a: "Yes. Wakeru is designed to connect travelers directly with verified local hosts — boutique villas, local guides, activity providers, and dining venues — with transparent pricing and trip-expense linking." },
  { q: "How does Wakeru differ from standalone aggregators?", a: "Instead of treating planning, booking, group splitting, and settlement as separate apps, Wakeru unites direct local host discovery with group expense splitting and automated min-cash-flow settlements." },
];

export function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section id="faq" className="relative landing-section-mist text-ink border-t border-ink/8 overflow-hidden">
      <AmbientMist />
      <div className="absolute inset-0 dots-light opacity-50" aria-hidden />
      <div className="relative z-10 mx-auto max-w-4xl px-5 sm:px-8 py-16 lg:py-22">
        <SectionHead
          dark={false}
          center
          kicker="FAQ"
          title={[<>Questions? Boarding answers.</>]}
        />
        <div className="mt-12 space-y-3">
          {FAQS.map((f, i) => (
            <Reveal key={f.q} delay={Math.min(i * 50, 300)}>
              <div className={`rounded-2xl transition-all duration-300 ${open === i ? "landing-glass border-coral/40" : "landing-glass-inner hover:border-ink/30"}`}>
                <button
                  onClick={() => setOpen(open === i ? -1 : i)}
                  aria-expanded={open === i}
                  className="w-full flex items-center justify-between gap-4 px-5 sm:px-6 py-4.5 text-left py-5"
                >
                  <span className="font-display font-bold text-[1.02rem] tracking-tight">{f.q}</span>
                  <span className={`grid place-items-center h-8 w-8 rounded-full shrink-0 transition-all duration-400 ${open === i ? "bg-coral text-ink rotate-45" : "bg-ink/6 text-ink/60"}`}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                  </span>
                </button>
                <div className={`grid transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${open === i ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                  <div className="overflow-hidden">
                    <p className="px-5 sm:px-6 pb-5 text-[0.95rem] leading-relaxed text-ink/70 max-w-2xl">{f.a}</p>
                  </div>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ================= FINAL CTA ================= */
export function FinalCta() {
  return (
    <section
      id="get-started"
      className="relative overflow-hidden"
      style={{
        background:
          'linear-gradient(135deg, #ffffff 0%, color-mix(in oklab, var(--landing-primary) 9%, #f8fafc) 100%)',
      }}
    >
      <picture className="absolute inset-0 pointer-events-none">
        <source type="image/webp" srcSet="/landing-cta-480.webp 480w, /landing-cta-768.webp 768w, /landing-cta-1260.webp 1260w" sizes="100vw" />
        {/* Decorative local image, original PNG retained only as a format fallback. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={IMG.ctaFinal} alt="" aria-hidden loading="lazy" decoding="async" className="h-full w-full object-cover opacity-55" />
      </picture>
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(to top, rgba(255,255,255,0.92) 0%, color-mix(in oklab, var(--landing-primary) 8%, rgba(255,255,255,0.78)) 55%, rgba(255,255,255,0.68) 100%)',
        }}
      />
      <CardPattern kind="sun" />
      <div className="relative z-10 mx-auto max-w-5xl px-5 sm:px-8 py-28 lg:py-40 text-center">
        <Reveal>
          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-coral flex items-center justify-center gap-3">
            <IconPlane size={15} /> Final boarding call
          </p>
        </Reveal>
        <MaskLines
          as="h2"
          className="font-display font-bold tracking-tight text-ink mt-6 text-[clamp(2.2rem,5.4vw,4rem)] leading-[1.05] text-balance"
          lines={[<>The best trips aren&apos;t remembered</>, <>for the spreadsheets.</>]}
        />
        <Reveal delay={200}>
          <p className="mt-6 text-[1.15rem] text-ink/75 max-w-xl mx-auto">
            Plan less. Track less. Worry less. <strong className="text-ink">Travel more.</strong>
          </p>
        </Reveal>
        <Reveal delay={320}>
          <div className="mt-9 flex flex-wrap justify-center gap-4">
            <a href="/dashboard" className="group inline-flex items-center gap-2.5 rounded-full bg-coral hover:bg-coral2 px-8 py-4 font-bold text-white text-[1rem] transition-all duration-300 hover:-translate-y-0.5 shadow-[0_18px_50px_-12px_var(--landing-primary-shadow)]">
              Create Your First Trip
              <IconArrow size={17} className="transition-transform duration-300 group-hover:translate-x-1.5" />
            </a>
            <a href="#features" className="inline-flex items-center gap-2 rounded-full border border-ink/20 hover:border-ink/40 hover:bg-ink/5 px-8 py-4 font-semibold text-ink transition-all duration-300">
              Explore Wakeru
            </a>
          </div>
        </Reveal>
        <Reveal delay={420}>
          <p className="mt-6 font-mono text-[11px] uppercase tracking-[0.22em] text-ink/60">Free to get started · your crew will thank you</p>
        </Reveal>
      </div>
    </section>
  );
}

/* ================= FOOTER ================= */
const FOOT = [
  {
    h: "Product",
    links: [["Features", "#features"], ["Trip Planner", "#planner"], ["Expense Splitting", "#split"], ["Settlements", "#settle"], ["Discover", "#discover"], ["AI Receipt OCR", "#ai-receipt"], ["Insights", "#insights"], ["Achievements", "#achievements"]],
  },
  {
    h: "For Hosts",
    links: [["Vendor Commerce", "#vendor"], ["IoT Smart Key", "#smartkey"], ["Flash Offers", "#vendor"], ["CRM Leads", "#vendor"], ["Analytics", "#vendor"]],
  },
  {
    h: "Platform",
    links: [["Admin Console", "#admin"], ["Direct Booking", "#book"], ["Security", "#security"], ["How It Works", "#how"]],
  },
  {
    h: "Company",
    links: [["About", "#top"], ["Contact", "mailto:hello@wakeru.net"], ["Careers", "mailto:careers@wakeru.net"], ["Help Center", "#faq"], ["Privacy", "/privacy"], ["Terms", "#security"]],
  },
];

export function Footer() {
  return (
    <footer className="relative bg-paper text-ink border-t border-slate-200 overflow-hidden">
      <WaveBands variant="section" flip />
      {/* animated route */}
      <svg className="absolute top-8 left-0 w-full h-16 opacity-25" viewBox="0 0 1400 60" preserveAspectRatio="none" aria-hidden>
        <path d="M0 40 C 200 10, 400 60, 700 30 S 1200 10, 1400 35" fill="none" stroke="var(--landing-primary)" strokeWidth="2" strokeDasharray="7 8" className="anim-dash" />
      </svg>
      <div className="relative z-10 mx-auto max-w-7xl px-5 sm:px-8 pt-20 pb-10">
        <div className="grid lg:grid-cols-[1.2fr_2fr] gap-12">
          <div>
            <a href="#top" className="flex items-center gap-2.5 w-fit group">
              <span className="transition-transform duration-500 group-hover:rotate-[14deg]"><Logo size={34} /></span>
              <span className="font-display font-bold text-[1.5rem] tracking-tight text-ink">Wak<span className="text-ink/75">eru</span></span>
            </a>
            <p className="mt-4 font-display font-bold text-[1.1rem] text-ink/85">Travel together. Split smarter.</p>
            <p className="mt-2 text-[0.9rem] text-ink/65 max-w-xs leading-relaxed">
              Plan the adventure. Share the expenses. Keep the memories.
            </p>
            <div className="mt-6 flex gap-3">
              {[
                { icon: <IconInstagram size={18} />, label: "Instagram", href: "https://instagram.com/wakeru.app" },
                { icon: <IconXSocial size={16} />, label: "X", href: "https://x.com/wakeruapp" },
                { icon: <IconLinkedIn size={18} />, label: "LinkedIn", href: "https://linkedin.com/company/wakeru" },
              ].map((s) => (
                <a key={s.label} href={s.href} target="_blank" rel="noreferrer" aria-label={s.label} className="grid place-items-center h-10 w-10 rounded-full border border-ink/15 text-ink/70 transition-all duration-300 hover:border-coral hover:text-coral2 hover:-translate-y-1">
                  {s.icon}
                </a>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            {FOOT.map((col) => (
              <nav key={col.h} aria-label={col.h}>
                <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-ink/75">{col.h}</p>
                <ul className="mt-4 space-y-2.5">
                  {col.links.map(([label, href]) => (
                    <li key={label}>
                      <a href={href} className="text-[0.9rem] text-ink/70 hover:text-coral2 transition-colors duration-300 inline-flex items-center gap-1.5 group/link">
                        <span className="h-px w-0 bg-coral2 transition-all duration-300 group-hover/link:w-3" />
                        {label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        <div className="mt-14 pt-7 border-t border-ink/8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="font-mono text-[11px] text-ink/75">© 2026 Wakeru. Made for better trips.</p>
          <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-ink/75 flex items-center gap-2">
            GOA <IconPlane size={12} className="text-coral2/60" /> BALI <IconPlane size={12} className="text-coral2/60" /> NEXT?
          </p>
        </div>
      </div>
    </footer>
  );
}
