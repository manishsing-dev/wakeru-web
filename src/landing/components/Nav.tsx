'use client';
import { useEffect, useRef, useState } from "react";
import { Logo, IconMenu, IconCross, IconArrow, IconInstagram, IconXSocial, IconLinkedIn } from "../lib/icons";

const LINKS = [
  { label: "Features", href: "#features" },
  { label: "Discover", href: "#discover" },
  { label: "Book", href: "#book" },
  { label: "For Hosts", href: "#vendor" },
  { label: "Insights", href: "#insights" },
  { label: "Pricing", href: "#pricing" },
  { label: "FAQ", href: "#faq" },
];

export default function Nav() {
  const [open, setOpen] = useState(false);
  const [pastHero, setPastHero] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const hero = document.getElementById("top");
    if (!hero || typeof IntersectionObserver === "undefined") return;
    const mobile = window.matchMedia("(max-width: 1279px)");
    let observer: IntersectionObserver | undefined;
    const update = () => {
      observer?.disconnect();
      observer = undefined;
      if (!mobile.matches) return;
      observer = new IntersectionObserver(([entry]) => {
        if (entry) setPastHero(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
      });
      observer.observe(hero);
    };
    const onMedia = () => { setPastHero(false); update(); };
    update();
    mobile.addEventListener("change", onMedia);
    return () => { observer?.disconnect(); mobile.removeEventListener("change", onMedia); };
  }, []);

  useEffect(() => {
    if (!open) return;
    const opener = menuButton.current;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    const desktop = window.matchMedia("(min-width: 1280px)");
    const closeOnDesktop = () => {if (desktop.matches) setOpen(false);};
    desktop.addEventListener("change", closeOnDesktop);
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") {event.preventDefault();setOpen(false);return;}
      if (event.key !== "Tab" || !drawer.current) return;
      const items = Array.from(drawer.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'));
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {event.preventDefault();last?.focus();}
      else if (!event.shiftKey && document.activeElement === last) {event.preventDefault();first?.focus();}
    };
    document.addEventListener("keydown", keyboard);
    return () => {
      document.body.style.overflow = oldOverflow;
      desktop.removeEventListener("change", closeOnDesktop);
      document.removeEventListener("keydown", keyboard);
      if (!desktop.matches) opener?.focus();
    };
  }, [open]);

  return (
    <>
      <header
        className="fixed top-3 sm:top-5 inset-x-0 z-50 px-3 sm:px-6 pointer-events-none"
      >
        <nav
          className="landing-main-nav pointer-events-auto mx-auto flex max-w-7xl h-[64px] items-center justify-between gap-4 rounded-full border px-4 sm:px-8"
          aria-label="Main"
        >
          <a href="#top" className="flex items-center gap-2.5 group" aria-label="Wakeru home">
            <span className="transition-transform duration-500 group-hover:rotate-[14deg] group-hover:-translate-y-0.5">
              <Logo size={32} />
            </span>
            <span className="font-display font-bold text-[1.32rem] tracking-tight text-ink">
              Wak<span className="text-coral">eru</span>
            </span>
          </a>

          <ul className="hidden xl:flex items-center gap-1">
            {LINKS.map((l) => (
              <li key={l.href}>
                <a
                  href={l.href}
                  className="px-3.5 py-2 rounded-full text-[0.9rem] font-medium text-ink/75 hover:text-ink hover:bg-ink/5 transition-colors duration-300"
                >
                  {l.label}
                </a>
              </li>
            ))}
          </ul>

          <div className="hidden xl:flex items-center gap-3">
            <a
              href="/login"
              className="text-[0.9rem] font-semibold text-ink/80 hover:text-ink px-3 py-2 transition-colors"
            >
              Log in
            </a>
            <a
              href="/dashboard"
              className="group inline-flex items-center gap-2 rounded-full bg-coral hover:bg-coral2 px-5 py-2.5 text-[0.9rem] font-bold text-ink transition-all duration-300 hover:-translate-y-0.5 shadow-[0_8px_24px_-8px_var(--landing-primary-shadow)]"
            >
              Create a Trip
              <IconArrow size={15} className="transition-transform duration-300 group-hover:translate-x-1" />
            </a>
          </div>

          <button
            className="xl:hidden p-2.5 text-ink rounded-xl hover:bg-ink/5 transition-colors"
            ref={menuButton}
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            aria-expanded={open}
            aria-controls="landing-mobile-menu"
          >
            <IconMenu size={24} />
          </button>
        </nav>
      </header>

      {/* mobile drawer */}
      {open ? <div
        className={`fixed inset-0 z-[70] xl:hidden transition-all duration-500 ${
          open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      >
        <div className="absolute inset-0 bg-ink/35" onClick={() => setOpen(false)} />
        <div
          id="landing-mobile-menu" ref={drawer} role="dialog" aria-modal="true" aria-label="Navigation menu"
          className={`absolute inset-y-0 right-0 w-[86%] max-w-sm bg-paper border-l border-ink/10 p-7 flex flex-col overflow-y-auto transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            open ? "translate-x-0" : "translate-x-full"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.22em] text-coral">Menu</span>
            <button
              className="p-2.5 -mr-2 text-ink rounded-xl hover:bg-ink/5 transition-colors"
              ref={closeButton}
              onClick={() => setOpen(false)}
              aria-label="Close menu"
            >
              <IconCross size={22} />
            </button>
          </div>
          <nav className="mt-10 flex flex-col gap-1.5" aria-label="Mobile">
            {LINKS.map((l, i) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className={`font-display font-bold text-[1.7rem] text-ink/90 hover:text-coral py-2.5 border-b border-ink/8 transition-all duration-500 ${
                  open ? "translate-x-0 opacity-100" : "translate-x-6 opacity-0"
                }`}
                style={{ transitionDelay: open ? `${120 + i * 60}ms` : "0ms" }}
              >
                {l.label}
              </a>
            ))}
          </nav>
          <div className="mt-auto space-y-3">
            <a
              href="/dashboard"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center gap-2 rounded-full bg-coral px-5 py-4 font-bold text-ink"
            >
              Create a Trip <IconArrow size={16} />
            </a>
            <a
              href="/login"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center rounded-full border border-ink/15 px-5 py-3.5 font-semibold text-ink/85"
            >
              Log in
            </a>
            <div className="flex items-center justify-center gap-4 pt-3 text-ink/65">
              <a href="https://instagram.com/wakeru.app" target="_blank" rel="noreferrer" aria-label="Instagram" className="hover:text-coral transition-colors"><IconInstagram size={19} /></a>
              <a href="https://x.com/wakeruapp" target="_blank" rel="noreferrer" aria-label="X" className="hover:text-coral transition-colors"><IconXSocial size={17} /></a>
              <a href="https://linkedin.com/company/wakeru" target="_blank" rel="noreferrer" aria-label="LinkedIn" className="hover:text-coral transition-colors"><IconLinkedIn size={19} /></a>
            </div>
          </div>
        </div>
      </div> : null}

      {/* sticky mobile CTA */}
      <div
        aria-hidden={!pastHero || open}
        className={`fixed bottom-4 inset-x-4 z-[60] xl:hidden transition-[transform,opacity] duration-200 ${
          pastHero && !open ? "translate-y-0 opacity-100" : "translate-y-24 opacity-0 pointer-events-none"
        }`}
      >
        <a
          href="/dashboard"
          tabIndex={pastHero && !open ? 0 : -1}
          className="landing-fixed-cta flex items-center justify-between gap-3 rounded-full border px-5 py-3"
        >
          <span className="flex items-center gap-2.5">
            <Logo size={26} />
            <span>
              <span className="block font-display font-bold text-ink text-[0.95rem] leading-tight">Start your trip</span>
              <span className="block font-mono text-[10px] uppercase tracking-[0.18em] text-ink/65">Free to get started</span>
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-coral px-4 py-2 text-[0.82rem] font-bold text-ink">
            Create <IconArrow size={13} />
          </span>
        </a>
      </div>
    </>
  );
}
