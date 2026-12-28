'use client';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type CSSProperties } from "react";

import { observeLandingVisibility } from "./visibility";

/* ---------- helpers ---------- */
export const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

function subscribeReducedMotion(callback: () => void) {
  const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

export function usePrefersReduced() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

export function useInView<T extends HTMLElement>(threshold = 0.18, once = true) {
  const ref = useRef<T | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The fallback can notify synchronously when IntersectionObserver is unavailable.
    // Install a no-op until the real cleanup function has been returned.
    const subscription = { unsubscribe: () => {} };
    subscription.unsubscribe = observeLandingVisibility(el, threshold, visible => {
      if (visible) {
        setOn(true);
        if (once) subscription.unsubscribe();
      } else if (!once) {
        setOn(false);
      }
    });
    return subscription.unsubscribe;
  }, [threshold, once]);
  return { ref, on };
}

/* ---------- scroll reveal ---------- */
export function Reveal({
  children,
  delay = 0,
  y = 26,
  immediate = false,
  className = "",
  style,
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  immediate?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const { ref, on } = useInView<HTMLDivElement>(0.14);
  const shown = immediate || on;
  return (
    <div
      ref={ref}
      className={`landing-reveal ${className}`}
      style={{
        ...style,
        opacity: shown ? 1 : 0,
        transform: shown ? "none" : `translateY(${y}px)`,
        transition: `opacity 0.6s ease ${delay}ms, transform 0.7s cubic-bezier(0.16,1,0.3,1) ${delay}ms`,
      }}
    >
      {children}
    </div>
  );
}

/* ---------- line-mask heading reveal ---------- */
export function MaskLines({
  lines,
  className = "",
  as: Tag = "h2",
  stagger = 110,
  immediate = false,
}: {
  lines: ReactNode[];
  className?: string;
  as?: "h1" | "h2" | "h3" | "p";
  stagger?: number;
  immediate?: boolean;
}) {
  const { ref, on } = useInView<HTMLDivElement>(0.3);
  const shown = immediate || on;
  return (
    <div ref={ref} className={`${shown ? "mask-on" : ""} ${className}`}>
      <Tag className="contents">
        {lines.map((l, i) => (
          <span key={i} className="mask-line">
            <span style={{ transitionDelay: `${i * stagger}ms` }}>{l}</span>
          </span>
        ))}
      </Tag>
    </div>
  );
}

/* ---------- animated counter ---------- */
export function CountUp({
  to,
  prefix = "",
  suffix = "",
  duration = 1500,
  decimals = 0,
  immediate = false,
  className = "",
}: {
  to: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
  decimals?: number;
  immediate?: boolean;
  className?: string;
}) {
  const { ref, on } = useInView<HTMLSpanElement>(0.4);
  const reduced = usePrefersReduced();
  // Initialize to `to` so SSR / initial crawls never render 0 or 0% before intersection triggers.
  const [val, setVal] = useState(to);
  const raf = useRef(0);
  useEffect(() => {
    if (immediate) return;
    if (!on || reduced) return;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / duration);
      setVal(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [on, to, duration, reduced, immediate]);
  const effectiveVal = immediate || reduced || !on ? to : val;
  const display = decimals
    ? effectiveVal.toFixed(decimals)
    : Math.round(effectiveVal).toLocaleString("en-IN");
  return (
    <span ref={ref} className={className}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
}

/* ---------- section header ---------- */
export function Kicker({ children, dark = true }: { children: ReactNode; dark?: boolean }) {
  return (
    <p
      className={`inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.18em] ${
        dark
          ? "border-coral2/20 bg-coral/8 text-coral2"
          : "border-coral/20 bg-coral/6 text-coral"
      }`}
    >
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${dark ? "bg-coral2" : "bg-coral"}`} />
      {children}
    </p>
  );
}

export function SectionHead({
  kicker,
  title,
  copy,
  dark = false,
  center = false,
}: {
  kicker: string;
  title: ReactNode[];
  copy?: ReactNode;
  dark?: boolean;
  center?: boolean;
}) {
  return (
    <div className={`max-w-3xl ${center ? "mx-auto text-center" : ""}`}>
      <Reveal>
        <div className={center ? "flex justify-center" : ""}>
          <Kicker dark={dark}>{kicker}</Kicker>
        </div>
      </Reveal>
      <MaskLines
        as="h2"
        className={`font-display font-bold tracking-[-0.035em] text-balance mt-5 text-[clamp(1.9rem,4.4vw,3.25rem)] leading-[1.04] ${
          dark ? "text-paper" : "text-ink"
        }`}
        lines={title}
      />
      {copy && (
        <Reveal delay={140}>
          <p
            className={`mt-5 text-[1.02rem] leading-relaxed max-w-2xl ${
              dark ? "text-cream/70" : "text-ink/70"
            } ${center ? "mx-auto" : ""}`}
          >
            {copy}
          </p>
        </Reveal>
      )}
    </div>
  );
}

/* ---------- avatar ---------- */
const AV_COLORS = ["#FF5A36", "#FFB350", "#35C98E", "#6AB9E9", "#E96FA4", "#9B7BE8", "#F2D34E"];
export function avatarColor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 997;
  return AV_COLORS[h % AV_COLORS.length];
}
export function Avatar({
  name,
  size = 34,
  className = "",
  ring = false,
}: {
  name: string;
  size?: number;
  className?: string;
  ring?: boolean;
}) {
  const c = avatarColor(name);
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full font-display font-bold text-ink shrink-0 ${
        ring ? "ring-2 ring-paper" : ""
      } ${className}`}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(135deg, ${c}, ${c}cc)`,
        fontSize: size * 0.4,
      }}
      aria-label={name}
      title={name}
    >
      {name.slice(0, 1)}
    </span>
  );
}

/* ---------- layered theme-token card & section patterns ---------- */
export type CardPatternKind = "waves" | "sun" | "dunes" | "rings";

export function AmbientMist({ flip = false }: { flip?: boolean }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden select-none">
      <div
        className={`absolute -top-24 ${flip ? "right-[-10%]" : "left-[-10%]"} h-[360px] w-[55%] rounded-full blur-3xl`}
        style={{
          background:
            "radial-gradient(circle, color-mix(in oklab, var(--landing-primary) 16%, transparent) 0%, transparent 72%)",
        }}
      />
      <div
        className={`absolute top-[25%] ${flip ? "left-[-8%]" : "right-[-8%]"} h-[380px] w-[52%] rounded-full blur-3xl`}
        style={{
          background:
            "radial-gradient(circle, rgb(186 230 253 / 0.42) 0%, transparent 72%)",
        }}
      />
      <div
        className="absolute -bottom-24 left-[20%] h-[320px] w-[60%] rounded-full blur-3xl"
        style={{
          background:
            "radial-gradient(circle, color-mix(in oklab, var(--landing-primary) 12%, transparent) 0%, transparent 72%)",
        }}
      />
    </div>
  );
}

export function WaveBands({
  variant = "card",
  flip = false,
  className = "",
}: {
  variant?: "card" | "section";
  flip?: boolean;
  className?: string;
}) {
  const opacities =
    variant === "section"
      ? [0.04, 0.07, 0.105, 0.14]
      : [0.045, 0.085, 0.125, 0.175];

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 bottom-0 overflow-hidden select-none ${
        variant === "section" ? "h-24 sm:h-32" : "h-28 sm:h-36"
      } ${className}`}
    >
      <svg
        viewBox="0 0 400 160"
        preserveAspectRatio="none"
        className={`h-full w-full ${flip ? "-scale-x-100" : ""}`}
      >
        <path
          d="M0 92 Q 110 72 210 92 T 400 72 L 400 160 L 0 160 Z"
          fill="var(--landing-primary)"
          fillOpacity={opacities[0]}
        />
        <path
          d="M0 108 Q 95 124 210 104 T 400 94 L 400 160 L 0 160 Z"
          fill="var(--landing-primary)"
          fillOpacity={opacities[1]}
        />
        <path
          d="M0 124 Q 130 108 250 126 T 400 112 L 400 160 L 0 160 Z"
          fill="var(--landing-primary)"
          fillOpacity={opacities[2]}
        />
        <path
          d="M0 140 Q 115 152 240 138 T 400 130 L 400 160 L 0 160 Z"
          fill="var(--landing-primary)"
          fillOpacity={opacities[3]}
        />
      </svg>
    </div>
  );
}

export function CardPattern({
  kind = "waves",
  flip = false,
  className = "",
}: {
  kind?: CardPatternKind;
  flip?: boolean;
  className?: string;
}) {
  if (kind === "waves") {
    return <WaveBands variant="card" flip={flip} className={className} />;
  }

  if (kind === "sun") {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
      >
        <svg
          viewBox="0 0 320 220"
          preserveAspectRatio="xMaxYMax slice"
          className={`h-full w-full ${flip ? "-scale-x-100" : ""}`}
        >
          {/* Layered theme-token rising sun circles & orbital ring */}
          <circle cx="290" cy="195" r="145" fill="var(--landing-primary)" fillOpacity="0.04" />
          <circle cx="290" cy="195" r="110" fill="var(--landing-primary)" fillOpacity="0.065" />
          <circle cx="290" cy="195" r="76" fill="var(--landing-primary)" fillOpacity="0.095" />
          <circle cx="290" cy="195" r="44" fill="var(--landing-primary)" fillOpacity="0.14" />
          <circle
            cx="290"
            cy="195"
            r="128"
            fill="none"
            stroke="var(--landing-primary)"
            strokeOpacity="0.18"
            strokeWidth="1.2"
            strokeDasharray="4 6"
          />
          <circle cx="176" cy="138" r="3.5" fill="var(--landing-primary)" fillOpacity="0.32" />
        </svg>
      </div>
    );
  }

  if (kind === "dunes") {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
      >
        <svg
          viewBox="0 0 360 200"
          preserveAspectRatio="none"
          className={`h-full w-full ${flip ? "-scale-x-100" : ""}`}
        >
          {/* Sweeping corner quarter-dune bands */}
          <path d="M90 200 C 145 125, 240 80, 360 56 L 360 200 Z" fill="var(--landing-primary)" fillOpacity="0.045" />
          <path d="M150 200 C 195 142, 270 108, 360 92 L 360 200 Z" fill="var(--landing-primary)" fillOpacity="0.08" />
          <path d="M210 200 C 245 162, 300 136, 360 128 L 360 200 Z" fill="var(--landing-primary)" fillOpacity="0.12" />
          <path d="M268 200 C 292 178, 326 164, 360 160 L 360 200 Z" fill="var(--landing-primary)" fillOpacity="0.165" />
        </svg>
      </div>
    );
  }

  // kind === "rings"
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
    >
      <svg
        viewBox="0 0 320 200"
        preserveAspectRatio="xMaxYMin slice"
        className={`h-full w-full ${flip ? "-scale-x-100" : ""}`}
      >
        <circle cx="285" cy="18" r="118" fill="none" stroke="var(--landing-primary)" strokeOpacity="0.11" strokeWidth="1.5" />
        <circle cx="285" cy="18" r="88" fill="var(--landing-primary)" fillOpacity="0.04" />
        <circle cx="285" cy="18" r="56" fill="var(--landing-primary)" fillOpacity="0.07" />
        <circle cx="285" cy="18" r="28" fill="var(--landing-primary)" fillOpacity="0.11" />
        <path
          d="M0 172 Q 110 144 210 168 T 320 148 L 320 200 L 0 200 Z"
          fill="var(--landing-primary)"
          fillOpacity="0.06"
        />
      </svg>
    </div>
  );
}

/* ---------- small bits ---------- */
export function Dot({ className = "bg-sea" }: { className?: string }) {
  return (
    <span className="relative inline-flex h-2 w-2">
      <span className={`absolute inline-flex h-full w-full rounded-full ${className}`} style={{ animation: "pingSoft 2.2s cubic-bezier(0,0,0.2,1) infinite" }} />
      <span className={`relative inline-flex h-2 w-2 rounded-full ${className}`} />
    </span>
  );
}

export function BtnLink({
  href,
  children,
  variant = "primary",
  className = "",
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "ghost" | "cream";
  className?: string;
}) {
  const v =
    variant === "primary"
      ? "bg-coral text-paper hover:bg-coral2 shadow-[0_10px_30px_-10px_var(--landing-primary-shadow)]"
      : variant === "cream"
      ? "bg-paper text-ink hover:bg-cream"
      : "border border-cream/25 text-cream hover:bg-cream/10 hover:border-cream/50";
  return (
    <a
      href={href}
      className={`group inline-flex items-center gap-2.5 rounded-full px-6 py-3.5 font-semibold text-[0.95rem] transition-all duration-300 hover:-translate-y-0.5 active:translate-y-0 ${v} ${className}`}
    >
      {children}
    </a>
  );
}
