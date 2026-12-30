'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { WakeruBrandMark } from '@/components/common/WakeruBrandMark';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { type CardPatternKind } from '@/landing/lib/ui';
import styles from './AuthSplitShell.module.scss';

interface FeatureItem {
  icon: AppIconName;
  title: string;
  desc: string;
}

const DEFAULT_FEATURES: FeatureItem[] = [
  {
    icon: 'plane',
    title: 'Group Trip Hub',
    desc: 'Real-time collaborative expense log for every destination.',
  },
  {
    icon: 'banknote',
    title: 'Smart Auto-Splits',
    desc: 'Calculate equal, percentage, shares, or itemized splits.',
  },
  {
    icon: 'circle-check',
    title: 'Instant Settle Up',
    desc: 'Track balances and simplify group repayments cleanly.',
  },
];

const FEATURE_INTERVAL_MS = 6000;

function usePrefersReducedMotion() {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => setPrefersReducedMotion(mediaQuery.matches);

    updatePreference();
    mediaQuery.addEventListener('change', updatePreference);
    return () => mediaQuery.removeEventListener('change', updatePreference);
  }, []);

  return prefersReducedMotion;
}

function AuthPatternBackdrop({ kind }: { kind: CardPatternKind }) {
  const flipWaves = kind === 'dunes' || kind === 'rings';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden select-none"
    >
      {/* Full-viewport upper celestial sun / orbital rings geometry */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className={`h-full w-full ${flipWaves ? '-scale-x-100' : ''}`}
      >
        {/* Top-right / top-center radiant sun or rings circles */}
        {kind === 'rings' ? (
          <g>
            <circle cx="1180" cy="180" r="380" fill="var(--landing-primary)" fillOpacity="0.06" />
            <circle cx="1180" cy="180" r="280" fill="var(--landing-primary)" fillOpacity="0.08" />
            <circle cx="1180" cy="180" r="180" fill="none" stroke="var(--landing-primary)" strokeOpacity="0.22" strokeWidth="1.5" strokeDasharray="8 10" />
            <circle cx="1180" cy="180" r="110" fill="none" stroke="var(--landing-primary)" strokeOpacity="0.3" strokeWidth="1.5" />
            <circle cx="240" cy="240" r="220" fill="var(--landing-primary)" fillOpacity="0.05" />
          </g>
        ) : (
          <g>
            <circle cx="1180" cy="160" r="340" fill="var(--landing-primary)" fillOpacity="0.075" />
            <circle cx="1180" cy="160" r="245" fill="var(--landing-primary)" fillOpacity="0.11" />
            <circle cx="1180" cy="160" r="155" fill="var(--landing-primary)" fillOpacity="0.15" />
            <circle cx="1180" cy="160" r="78" fill="var(--landing-primary)" fillOpacity="0.2" />
            <circle
              cx="1180"
              cy="160"
              r="292"
              fill="none"
              stroke="var(--landing-primary)"
              strokeOpacity="0.24"
              strokeWidth="1.6"
              strokeDasharray="6 10"
            />
            <circle cx="220" cy="210" r="160" fill="var(--landing-primary)" fillOpacity="0.055" />
          </g>
        )}

        {/* Sweeping full-width layered coastal / dune waves stretching across mid-to-bottom */}
        <path
          d="M0 390 C 260 320, 480 450, 790 365 C 1070 290, 1260 390, 1440 325 L 1440 900 L 0 900 Z"
          fill="var(--landing-primary)"
          fillOpacity="0.08"
        />
        <path
          d="M0 500 C 310 565, 590 420, 910 495 C 1150 550, 1300 445, 1440 480 L 1440 900 L 0 900 Z"
          fill="var(--landing-primary)"
          fillOpacity="0.12"
        />
        <path
          d="M0 610 C 290 545, 570 675, 880 595 C 1120 535, 1290 620, 1440 570 L 1440 900 L 0 900 Z"
          fill="var(--landing-primary)"
          fillOpacity="0.17"
        />
        <path
          d="M0 725 C 340 785, 650 655, 980 730 C 1190 778, 1330 695, 1440 720 L 1440 900 L 0 900 Z"
          fill="var(--landing-primary)"
          fillOpacity="0.24"
        />
        <path
          d="M0 820 C 360 770, 720 865, 1080 800 C 1260 768, 1370 815, 1440 795 L 1440 900 L 0 900 Z"
          fill="var(--landing-primary)"
          fillOpacity="0.32"
        />
      </svg>
    </div>
  );
}

export function AuthSplitShell({
  headlineAccent,
  headlineMain,
  subheadline,
  badgeLabel = 'SIGN IN',
  features = DEFAULT_FEATURES,
  pattern = 'sun',
  children,
}: {
  headlineAccent: string;
  headlineMain: string;
  subheadline: string;
  badgeLabel?: string;
  features?: FeatureItem[];
  pattern?: CardPatternKind;
  formPattern?: CardPatternKind;
  children: React.ReactNode;
}) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [featureIndex, setFeatureIndex] = useState(0);
  const [slideDirection, setSlideDirection] = useState<'next' | 'prev'>('next');
  const [isFeaturePaused, setIsFeaturePaused] = useState(false);

  const activeFeatureIndex = features.length ? featureIndex % features.length : 0;
  const activeFeature = features[activeFeatureIndex];
  const isCarouselAutoPlaying =
    features.length > 1 && !isFeaturePaused && !prefersReducedMotion;

  useEffect(() => {
    if (!isCarouselAutoPlaying) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setSlideDirection('next');
      setFeatureIndex((current) => (current + 1) % features.length);
    }, FEATURE_INTERVAL_MS);

    return () => window.clearTimeout(timeoutId);
  }, [activeFeatureIndex, features.length, isCarouselAutoPlaying]);

  const goToFeature = (nextIndex: number, direction: 'next' | 'prev') => {
    if (!features.length) return;
    setSlideDirection(direction);
    setFeatureIndex((nextIndex + features.length) % features.length);
  };

  const handleCarouselKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (features.length < 2) return;

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goToFeature(activeFeatureIndex + 1, 'next');
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goToFeature(activeFeatureIndex - 1, 'prev');
    }
  };

  return (
    <div className="landing-page landing-auth-shell landing-auth-canvas relative min-h-dvh overflow-x-clip text-ink">
      {/* Rich full-viewport theme-token pattern background */}
      <AuthPatternBackdrop kind={pattern} />

      <main className="relative z-10 mx-auto flex min-h-dvh w-full max-w-5xl items-center justify-center px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {/* Single unified floating frosted glass modal dialog over the patterned canvas */}
        <div className="landing-auth-modal w-full overflow-hidden rounded-[1.75rem] lg:grid lg:grid-cols-[0.96fr_1.04fr] lg:rounded-[2rem]">
          {/* Desktop left editorial frosted column */}
          <section
            aria-label="Wakeru highlights"
            className="hidden border-r border-white/75 p-8 xl:p-9 lg:flex lg:flex-col lg:justify-between"
            style={{
              background:
                'linear-gradient(160deg, color-mix(in oklab, var(--landing-primary) 10%, rgba(255,255,255,0.45)) 0%, rgba(255,255,255,0.32) 100%)',
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <Link href="/" className="inline-flex w-fit items-center gap-2.5">
                <WakeruBrandMark size={40} />
                <span className="font-display text-lg font-extrabold tracking-tight text-ink">
                  Wakeru
                </span>
                <span
                  className="rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-widest"
                  style={{
                    borderColor: 'color-mix(in oklab, var(--landing-primary) 30%, transparent)',
                    backgroundColor: 'color-mix(in oklab, var(--landing-primary) 10%, #ffffff)',
                    color: 'var(--landing-primary)',
                  }}
                >
                  {badgeLabel}
                </span>
              </Link>

              <Link
                href="/"
                className="landing-glass-inner inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-ink/75 transition-colors hover:text-ink"
              >
                <AppIcon name="arrow-left" size={14} />
                <span>Overview</span>
              </Link>
            </div>

            <div className="my-auto py-8 max-w-md">
              <span
                className="landing-glass-inner inline-flex items-center gap-2 rounded-full px-3 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em]"
                style={{ color: 'var(--landing-primary)' }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--landing-primary)' }}
                />
                {headlineAccent}
              </span>
              <h1 className="mt-4 font-display text-[clamp(2rem,3.4vw,2.65rem)] font-bold leading-[1.08] tracking-tight text-ink">
                {headlineMain}
              </h1>
              <p className="mt-3 text-[0.95rem] leading-relaxed text-ink/70">
                {subheadline}
              </p>
            </div>

            {activeFeature ? (
              <div
                className="grid gap-3"
                style={
                  {
                    '--feature-duration': `${FEATURE_INTERVAL_MS}ms`,
                  } as React.CSSProperties
                }
                role="region"
                aria-label="Wakeru features"
                aria-roledescription="carousel"
                onKeyDown={handleCarouselKeyDown}
                onMouseEnter={() => setIsFeaturePaused(true)}
                onMouseLeave={() => setIsFeaturePaused(false)}
                onFocusCapture={() => setIsFeaturePaused(true)}
                onBlurCapture={(event) => {
                  if (
                    !(event.relatedTarget instanceof Node) ||
                    !event.currentTarget.contains(event.relatedTarget)
                  ) {
                    setIsFeaturePaused(false);
                  }
                }}
              >
                <div
                  key={`${activeFeature.title}-${activeFeatureIndex}`}
                  className={`landing-glass-inner flex min-h-[4.75rem] items-center gap-3.5 rounded-2xl px-4 py-3.5 transition-all duration-200 ${
                    slideDirection === 'prev' ? styles.featureSlidePrev : styles.featureSlide
                  }`}
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${activeFeatureIndex + 1} of ${features.length}`}
                >
                  <span
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--landing-primary) 24%, transparent)',
                      backgroundColor: 'color-mix(in oklab, var(--landing-primary) 12%, #ffffff)',
                      color: 'var(--landing-primary)',
                    }}
                  >
                    <AppIcon name={activeFeature.icon} size={18} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-bold tracking-tight text-ink">
                      {activeFeature.title}
                    </span>
                    <span className="mt-0.5 block text-xs leading-snug text-ink/70">
                      {activeFeature.desc}
                    </span>
                  </span>
                </div>

                {features.length > 1 ? (
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1" aria-label="Choose a feature">
                      {features.map((feature, index) => {
                        const isActive = activeFeatureIndex === index;
                        return (
                          <button
                            key={feature.title}
                            type="button"
                            className={`${styles.featureDot} ${isActive ? styles.featureDotActive : ''}`}
                            aria-label={`Show ${feature.title}`}
                            aria-current={isActive ? 'true' : undefined}
                            onClick={() =>
                              goToFeature(index, index < activeFeatureIndex ? 'prev' : 'next')
                            }
                          >
                            <span className={styles.featureDotTrack}>
                              {isActive ? (
                                <span
                                  key={`${activeFeatureIndex}-${String(isCarouselAutoPlaying)}`}
                                  className={styles.featureDotFill}
                                  data-autoplay={isCarouselAutoPlaying}
                                />
                              ) : null}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        className="landing-glass-inner inline-flex h-8 w-8 items-center justify-center rounded-full text-ink/75 transition-colors hover:text-ink cursor-pointer"
                        aria-label="Previous feature"
                        onClick={() => goToFeature(activeFeatureIndex - 1, 'prev')}
                      >
                        <AppIcon name="chevron-left" size={16} />
                      </button>
                      <button
                        type="button"
                        className="landing-glass-inner inline-flex h-8 w-8 items-center justify-center rounded-full text-ink/75 transition-colors hover:text-ink cursor-pointer"
                        aria-label="Next feature"
                        onClick={() => goToFeature(activeFeatureIndex + 1, 'next')}
                      >
                        <AppIcon name="chevron-right" size={16} />
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Modal Form Pane (full modal on mobile; right pane of unified modal on desktop) */}
          <section
            aria-label="Account access"
            className="flex flex-col justify-center p-5 sm:p-8 lg:p-10"
          >
            {/* Compact integrated mobile modal header */}
            <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-200/70 pb-3.5 lg:hidden">
              <Link href="/" className="inline-flex items-center gap-2 min-w-0">
                <WakeruBrandMark size={32} />
                <span className="truncate font-display text-[0.95rem] font-extrabold tracking-tight text-ink">
                  Wakeru
                </span>
                <span
                  className="shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-widest"
                  style={{
                    borderColor: 'color-mix(in oklab, var(--landing-primary) 28%, transparent)',
                    backgroundColor: 'color-mix(in oklab, var(--landing-primary) 10%, #ffffff)',
                    color: 'var(--landing-primary)',
                  }}
                >
                  {badgeLabel}
                </span>
              </Link>

              <Link
                href="/"
                className="landing-glass-inner inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-ink/75 transition-colors hover:text-ink"
              >
                <AppIcon name="arrow-left" size={12} />
                <span>Home</span>
              </Link>
            </div>

            <div className="mx-auto w-full max-w-md">{children}</div>
          </section>
        </div>
      </main>
    </div>
  );
}

export default AuthSplitShell;
