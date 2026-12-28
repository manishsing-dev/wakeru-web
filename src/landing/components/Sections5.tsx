'use client';
import { useState } from "react";
import { SectionHead, Reveal, inr, MaskLines, BtnLink, CardPattern, AmbientMist, type CardPatternKind } from "../lib/ui";
import { IconArrow, IconTrophy, IconSpark, IconMedal, IconCompass } from "../lib/icons";
import storyStyles from "./PassportPreview.module.css";

/* ================= INSIGHTS ================= */
const MONTHS = [
  { m: "Jul", v: 38 }, { m: "Aug", v: 62 }, { m: "Sep", v: 24 }, { m: "Oct", v: 46 },
  { m: "Nov", v: 58 }, { m: "Dec", v: 92 }, { m: "Jan", v: 40 }, { m: "Feb", v: 30 },
];

export function Insights() {
  const [hover, setHover] = useState(5);

  return (
    <section id="insights" className="relative landing-section-mist text-ink border-t border-ink/8 overflow-hidden">
      <AmbientMist flip />
      <div className="relative z-10 mx-auto max-w-[90rem] px-5 sm:px-8 py-12 lg:py-16">
        <SectionHead
          dark={false}
          kicker="Travel insights"
          title={[<>Your trips tell a story.</>, <>Your spending does too.</>]}
          copy="After every trip, Wakeru turns raw expenses into patterns you'll actually use on the next adventure."
        />

        <div className="mt-14 grid lg:grid-cols-[1.05fr_0.95fr] gap-6">
          {/* callout + stats */}
          <div className="space-y-4">
            <Reveal>
              <div className="landing-glass rounded-[1.5rem] text-ink p-6 sm:p-8 relative overflow-hidden">
                <CardPattern kind="sun" />
                <span className="relative z-10 font-mono text-[10px] uppercase tracking-[0.22em] text-coral">Sample insights comparison</span>
                <p className="relative z-10 mt-3 font-display font-bold text-[clamp(1.4rem,2.6vw,1.9rem)] leading-snug text-ink">
                  Track category shifts across <span className="text-coral">stays, dining &amp; transport.</span>
                </p>
                <p className="relative z-10 mt-2 text-[0.9rem] text-ink/65">Wakeru turns raw trip receipts into clear category comparisons and daily burn trends.</p>
              </div>
            </Reveal>
            <div className="grid sm:grid-cols-2 gap-4">
              {([
                { k: "Average trip spend", v: "Per-trip burn rate", note: "Computed from logged items", icon: "💸", pattern: "waves" },
                { k: "Top spend category", v: "Accommodation share", note: "Dynamic category breakdown", icon: "🏨", pattern: "dunes" },
                { k: "Destination history", v: "Cities & Stops", note: "Grouped across your trips", icon: "🌴", pattern: "rings" },
                { k: "Seasonal peaks", v: "Monthly Trend", note: "Interactive spend chart", icon: "📊", pattern: "sun" },
              ] as Array<{ k: string; v: string; note: string; icon: string; pattern: CardPatternKind }>).map((s, i) => (
                <Reveal key={s.k} delay={i * 110}>
                  <div className="landing-glass-inner relative overflow-hidden h-full rounded-2xl p-5 transition-all duration-300 hover:-translate-y-1 hover:border-coral/50">
                    <CardPattern kind={s.pattern} />
                    <div className="relative z-10 flex items-center justify-between">
                      <p className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-ink/50">{s.k}</p>
                      <span className="text-lg">{s.icon}</span>
                    </div>
                    <p className="relative z-10 mt-2 font-display font-bold text-[1.25rem] tracking-tight text-ink">{s.v}</p>
                    <p className="relative z-10 text-[0.78rem] text-ink/60 mt-1">{s.note}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>

          {/* chart */}
          <Reveal delay={160}>
            <div className="landing-glass h-full rounded-[1.5rem] p-6 sm:p-7 flex flex-col">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-[1.15rem]">Spend by month</h3>
                <span className="font-mono text-[10.5px] uppercase tracking-wider text-ink/45">last 8 months</span>
              </div>
              <div className="mt-6 flex-1 flex items-end gap-2.5 sm:gap-3.5 min-h-[240px]">
                {MONTHS.map((mo, i) => (
                  <button
                    key={mo.m}
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    onClick={() => setHover(i)}
                    className="group relative flex-1 flex flex-col items-center justify-end h-full"
                    aria-label={`${mo.m}: ₹${(mo.v * 520).toLocaleString("en-IN")}`}
                  >
                    <span className={`pointer-events-none absolute -top-1 transition-all duration-300 rounded-lg px-2.5 py-1 font-mono text-[10px] whitespace-nowrap shadow-lift ${hover === i ? "opacity-100 bg-paper text-ink -translate-y-1" : "opacity-0"}`}>
                      {inr(mo.v * 520)}
                    </span>
                    <span
                      className={`anim-grow w-full max-w-[44px] rounded-t-xl transition-colors duration-300 ${i === 5 ? "bg-coral" : "bg-ink/12 group-hover:bg-ink/25"}`}
                      style={{ height: `${mo.v * 2.1}px`, animationDelay: `${i * 70}ms` }}
                    />
                    <span className={`mt-2.5 font-mono text-[10.5px] ${hover === i ? "text-coral font-semibold" : "text-ink/45"}`}>{mo.m}</span>
                  </button>
                ))}
              </div>
              <p className="mt-4 rounded-xl bg-coral/8 border border-coral/25 px-4 py-3 text-[0.85rem] text-ink/75">
                <strong className="text-coral">Sample chart:</strong> Monthly spend trends update automatically as your crew logs shared expenses.
              </p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ================= ACHIEVEMENTS + LEADERBOARD ================= */
const ACH = [
  { icon: "🏆", name: "Weekend Wanderer", desc: "Completed 5 trips", prog: "5/5", unlocked: true },
  { icon: "🌍", name: "Globe Trotter", desc: "Visited 10 destinations", prog: "10/10", unlocked: true },
  { icon: "💸", name: "Budget Master", desc: "Stayed under budget 3 times", prog: "3/3", unlocked: false },
  { icon: "🤝", name: "Travel Crew", desc: "Traveled with 10 friends", prog: "8/10", unlocked: false },
  { icon: "🔥", name: "Travel Streak", desc: "3 trips this year", prog: "2/3", unlocked: false },
];

export function Achievements() {
  const [state, setState] = useState(ACH.map((a) => a.unlocked));

  return (
    <section id="achievements" className="relative landing-section-mist text-ink border-t border-ink/8 overflow-hidden">
      <AmbientMist />
      <div className="absolute inset-0 topo" aria-hidden />
      <div className="relative z-10 mx-auto max-w-[90rem] px-5 sm:px-8 py-12 lg:py-16">
        <SectionHead
          kicker="Gamification"
          title={[<>Turn every trip</>, <>into an <span className="text-coral">achievement.</span></>]}
          copy="Milestones, streaks and leaderboards make the practical parts of travel genuinely fun. Tap the locked ones ↓"
        />

        <div className="mt-14 grid lg:grid-cols-[1.25fr_0.75fr] gap-6 items-start">
          <div>
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {ACH.map((a, i) => {
                const on = state[i];
                const [cur, max] = a.prog.split("/").map(Number);
                const ready = cur === max;
                return (
                  <Reveal key={a.name} delay={i * 90}>
                    <button
                      onClick={() => ready && !on && setState(state.map((s, k) => (k === i ? true : s)))}
                      disabled={!ready && !on}
                      className={`relative w-full text-left rounded-[1.3rem] p-5 transition-all duration-500 overflow-hidden h-full ${
                        on
                          ? "landing-glass border-sun/45 shadow-[0_18px_44px_-18px_rgb(255_179_80/0.35)]"
                          : ready
                          ? "landing-glass border-dashed border-coral/50 hover:-translate-y-1 cursor-pointer"
                          : "landing-glass opacity-75"
                      }`}
                    >
                      {on && (
                        <span className="stamp absolute right-3 top-3 text-ink text-[8.5px] px-2.5 py-1.5 uppercase anim-pop">Unlocked</span>
                      )}
                      <span className={`grid place-items-center h-13 w-13 rounded-2xl text-[1.55rem] ${on ? "bg-sun/15" : "bg-paper grayscale"}`} style={{ height: 52, width: 52 }}>
                        {a.icon}
                      </span>
                      <h3 className={`mt-3.5 font-display font-bold text-[1.05rem] ${on ? "text-ink" : "text-ink/65"}`}>{a.name}</h3>
                      <p className="text-[0.78rem] text-ink/65 mt-1">{a.desc}</p>
                      <div className="mt-3.5 flex items-center gap-2.5">
                        <div className="h-1.5 flex-1 rounded-full bg-paper overflow-hidden border border-ink/10">
                          <div className={`h-full rounded-full ${on ? "bg-sun" : "bg-coral/70"}`} style={{ width: `${(cur / max) * 100}%` }} />
                        </div>
                        <span className="font-mono text-[10.5px] text-ink/65 tabular-nums">{a.prog}</span>
                      </div>
                      {!on && ready && (
                        <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.18em] text-coral flex items-center gap-1.5">
                          <IconSpark size={11} /> Tap to claim
                        </p>
                      )}
                    </button>
                  </Reveal>
                );
              })}
              {/* teaser tile */}
              <Reveal delay={480}>
                <div className="rounded-[1.3rem] border border-dashed border-slate-300 p-5 grid place-items-center text-center min-h-[180px] bg-white">
                  <div>
                    <IconTrophy size={26} className="mx-auto text-coral" />
                    <p className="mt-2.5 font-mono text-[10px] uppercase tracking-[0.2em] text-ink/70">Crew milestones</p>
                    <p className="text-[0.78rem] text-ink/60 mt-1">Unlocked from real trips &amp; settlements</p>
                  </div>
                </div>
              </Reveal>
            </div>
          </div>

          {/* leaderboard */}
          <Reveal delay={200}>
            <div className="landing-glass rounded-[1.5rem] p-6 sm:p-7">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-[1.2rem] text-ink">How leaderboard scores work</h3>
                <span className="font-mono text-[10px] uppercase tracking-wider text-ink/55">Sample preview</span>
              </div>
              <ul className="mt-6 space-y-3">
                {[
                  { name: "Trip Organizer", rule: "Planning stops & budgets", metric: "Completion", tone: "#087f70" },
                  { name: "On-Time Settler", rule: "Clearing balances promptly", metric: "Reliability", tone: "#2563eb" },
                  { name: "Budget Keeper", rule: "Staying within trip target", metric: "Discipline", tone: "#059669" },
                  { name: "Memory Builder", rule: "Sharing route photos & notes", metric: "Participation", tone: "#64748b" },
                ].map((p, i) => (
                  <li key={p.name} className="anim-pop flex items-center gap-3.5 rounded-xl bg-cream border border-slate-200 px-4 py-3 transition-all duration-300 hover:translate-x-1" style={{ animationDelay: `${i * 120}ms` }}>
                    <IconMedal size={24} tone={p.tone} />
                    <span className="flex-1">
                      <span className="block font-semibold text-[0.95rem] text-ink">{p.name}</span>
                      <span className="block font-mono text-[10px] uppercase tracking-wider text-ink/60">{p.rule}</span>
                    </span>
                    <span className="rounded-full bg-white border border-slate-200 px-2.5 py-1 font-mono text-[10px] font-semibold text-ink/75">{p.metric}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-[0.8rem] text-ink/65 leading-relaxed">
                Rankings reflect real completed trips, on-time settlements, and budget accuracy inside your crew.
              </p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ================= TRIP STORY ================= */
export function Story() {
  return <section id="story" className={storyStyles.section} aria-labelledby="public-story-heading">
    <div className={storyStyles.layout}>
      <div className={storyStyles.copy}>
        <span className={storyStyles.kicker}>TRAVEL PASSPORT / WAKERU JOURNAL</span>
        <h2 id="public-story-heading">The journey ends.<br/><em>The story stays.</em></h2>
        <p>Revisit the places you planned and the details you recorded in a personal keepsake. Your trip history stays in your private Wakeru workspace, ready when you return.</p>
        <a href="/dashboard">Explore your trips <IconArrow size={18} aria-hidden="true"/></a>
      </div>
      <div className={storyStyles.art}>
        <div className={storyStyles.book} aria-hidden="true">
          <div className={storyStyles.cover}><span>W A K E R U</span><div className={storyStyles.seal}><IconCompass size={58}/></div><small>EXPLORER EDITION</small><strong>Travel Passport</strong><span>GOA WEEKEND</span><div className={storyStyles.rule}/><small>FIELD JOURNAL / 01</small></div>
          <div className={storyStyles.spread}>
            <div className={storyStyles.paper}><small>FIELD JOURNAL / 02</small><h3>The recorded route</h3><IconCompass size={42}/><span>GOA · INDIA</span></div>
            <div className={storyStyles.paper}><small>ITINERARY</small><h3>Three planned days.</h3><ol><li>01 / Panaji</li><li>02 / Old Goa</li><li>03 / Beach day</li></ol><small>A TRAVEL RECORD, NOT PROOF OF VISITS.</small></div>
          </div>
        </div>
        <p className={storyStyles.caption}>Illustrative passport preview / fictional trip</p>
      </div>
    </div>
  </section>;
}

/* ================= YEAR IN REVIEW ================= */
const YEAR_DIMENSIONS: { title: string; subtitle: string; icon: string; pattern: CardPatternKind }[] = [
  { title: "Trips Taken", subtitle: "Planned & completed", icon: "🧳", pattern: "waves" },
  { title: "Stops Visited", subtitle: "Cities & routes", icon: "🏙️", pattern: "sun" },
  { title: "Travel Crew", subtitle: "Shared journeys", icon: "🤝", pattern: "dunes" },
  { title: "Group Spend", subtitle: "Category totals", icon: "💸", pattern: "rings" },
  { title: "Receipts Logged", subtitle: "Verified records", icon: "🧾", pattern: "waves" },
  { title: "Milestones", subtitle: "Earned badges", icon: "🏆", pattern: "sun" },
  { title: "Settlements", subtitle: "Closed cleanly", icon: "✅", pattern: "dunes" },
];

export function YearReview() {
  return (
    <section id="year" className="relative landing-section-mist text-ink border-t border-slate-200 overflow-hidden">
      <AmbientMist />
      <div className="relative z-10 mx-auto max-w-[90rem] px-5 sm:px-8 py-12 lg:py-16 text-center">
        <Reveal>
          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-coral flex items-center justify-center gap-3">
            <IconCompass size={15} /> Year in review
          </p>
        </Reveal>
        <MaskLines
          as="h2"
          className="font-display font-bold tracking-tight text-ink mt-5 text-[clamp(2.2rem,5.4vw,4rem)] leading-[1.04]"
          lines={[<>See every dimension of the year you traveled.</>]}
        />

        <div className="mt-10 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3.5 max-w-6xl mx-auto">
          {YEAR_DIMENSIONS.map((s, i) => (
            <Reveal key={s.title} delay={i * 75}>
              <div className="landing-glass relative overflow-hidden group h-full rounded-2xl px-4 py-5 transition-all duration-300 hover:-translate-y-1 hover:border-coral/40">
                <CardPattern kind={s.pattern} />
                <span className="relative z-10 text-[1.45rem] inline-block transition-transform duration-500 group-hover:scale-110">{s.icon}</span>
                <p className="relative z-10 mt-2.5 font-display font-bold text-[1rem] text-ink leading-tight">{s.title}</p>
                <p className="relative z-10 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink/60 mt-1">{s.subtitle}</p>
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal delay={300}>
          <div className="mt-10 flex justify-center">
            <BtnLink href="/dashboard" variant="primary">
              Create Your Travel Year
              <IconArrow size={16} className="transition-transform duration-300 group-hover:translate-x-1" />
            </BtnLink>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
