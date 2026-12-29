'use client';

import React, { useId, useEffect, useState, type CSSProperties } from 'react';
import { BACKGROUND_IMAGE_MAP } from '@/constants/backgroundImages';
import type {
  PublicSeasonalThemeDTO,
  SeasonalAccentPreset,
  SeasonalThemeSurface,
} from '@/api/seasonalThemes';
import { BackgroundPattern } from '@/components/background-patterns';
import { HeroHorizonBackdrop } from '@/components/dashboard/DashboardArtwork';
import { SeasonalExperience, hasSeasonalExperienceScene } from './SeasonalExperience';

export interface ThemeBackdropProps {
  surface: Exclude<SeasonalThemeSurface, 'both'>;
  theme?: PublicSeasonalThemeDTO | null;
  /** On dashboard: explicit user wallpaper wins over any seasonal backdrop. */
  userWallpaperActive?: boolean;
  /** On dashboard: user opted out of seasonal decorations cleanly. */
  seasonalDisabled?: boolean;
  /** Token fade surface under dashboard greeting banner. */
  fadeTo?: 'background' | 'raised';
  /** Optional explicit light/dark hint (used in Admin preview toggle). */
  isDarkSurface?: boolean;
  /** Default image fallback on public landing hero when no seasonal theme is active. */
  defaultLandingImageSrc?: string;
  /** Optional responsive WebP source; original img remains the format fallback. */
  defaultLandingWebpSrcSet?: string;
  /** Optional AVIF source with WebP and original image fallbacks. */
  defaultLandingAvifSrcSet?: string;
  defaultLandingImageSizes?: string;
  className?: string;
}

const ACCENT_PALETTE: Record<
  SeasonalAccentPreset,
  { primary: string; secondary: string; gold: string; snow: string }
> = {
  christmas: {
    primary: '#166534',
    secondary: '#be123c',
    gold: '#d97706',
    snow: '#ffffff',
  },
  'festive-emerald': {
    primary: '#047857',
    secondary: '#065f46',
    gold: '#eab308',
    snow: '#f0fdf4',
  },
  'winter-gold': {
    primary: '#b45309',
    secondary: '#0f766e',
    gold: '#f59e0b',
    snow: '#fffbeb',
  },
  'minimal-frost': {
    primary: '#0f766e',
    secondary: '#334155',
    gold: '#94a3b8',
    snow: '#f8fafc',
  },
};

export function shouldApplySeasonalTheme(params: {
  surface: 'landing' | 'dashboard';
  theme?: PublicSeasonalThemeDTO | null;
  userWallpaperActive?: boolean;
  seasonalDisabled?: boolean;
  nowMs?: number;
}): boolean {
  const { surface, theme, userWallpaperActive, seasonalDisabled, nowMs = Date.now() } = params;
  if (!theme) return false;
  if (theme.presetKey === 'default' && !hasSeasonalExperienceScene(theme.decorations?.scene)) return false;
  const start = theme.startsAt ? Date.parse(theme.startsAt) : null;
  const end = theme.endsAt ? Date.parse(theme.endsAt) : null;
  if ((start !== null && (!Number.isFinite(start) || start > nowMs)) ||
      (end !== null && (!Number.isFinite(end) || end <= nowMs))) return false;
  if (surface === 'dashboard' && (userWallpaperActive || seasonalDisabled)) return false;
  if (theme.targetSurface !== 'both' && theme.targetSurface !== surface) return false;
  return true;
}

export function resolveSeasonalWallpaperSrc(
  theme?: Pick<PublicSeasonalThemeDTO, 'wallpaperKey' | 'wallpaperUrl'> | null,
): string | null {
  if (!theme) return null;
  if (theme.wallpaperKey && BACKGROUND_IMAGE_MAP[theme.wallpaperKey]) {
    return BACKGROUND_IMAGE_MAP[theme.wallpaperKey];
  }
  const url = theme.wallpaperUrl?.trim();
  if (!url) return null;
  if (/^(https:\/\/|http:\/\/|\/uploads\/seasonal-themes\/)/i.test(url)) {
    return url;
  }
  return null;
}

function ChristmasAccentsSvg({
  uid,
  surface,
  palette,
  treeEnabled,
  treeScale,
  ornamentCircles,
  ornamentCount,
  snowDots,
}: {
  uid: string;
  surface: 'landing' | 'dashboard';
  palette: { primary: string; secondary: string; gold: string; snow: string };
  treeEnabled: boolean;
  treeScale: 'sm' | 'md';
  ornamentCircles: boolean;
  ornamentCount: number;
  snowDots: boolean;
}) {
  const isLanding = surface === 'landing';
  const baseOpacity = isLanding ? 0.92 : 0.62;
  const ornaments = [
    { cx: 515, cy: 52, r: isLanding ? 28 : 20, color: palette.secondary, ring: true },
    { cx: 585, cy: 102, r: isLanding ? 20 : 15, color: palette.gold, ring: true },
    { cx: 455, cy: 118, r: isLanding ? 15 : 11, color: palette.primary, ring: false },
    { cx: 545, cy: 158, r: isLanding ? 11 : 8, color: palette.secondary, ring: false },
    { cx: 495, cy: 185, r: isLanding ? 9 : 7, color: palette.gold, ring: false },
  ].slice(0, Math.min(5, Math.max(0, ornamentCount)));

  const treeTransform =
    surface === 'landing'
      ? treeScale === 'md'
        ? 'translate(420 166) scale(0.65)'
        : 'translate(425 177) scale(0.48)'
      : 'translate(530 84) scale(0.68)';

  return (
    <svg
      focusable="false"
      aria-hidden="true"
      viewBox="0 0 640 240"
      preserveAspectRatio={isLanding ? 'xMaxYMax slice' : 'xMaxYMid slice'}
      className={`pointer-events-none absolute inset-0 h-full w-full select-none ${
        isLanding ? 'max-sm:opacity-50' : ''
      }`}
      style={isLanding ? undefined : { opacity: baseOpacity }}
    >
      <defs>
        <radialGradient id={`xmas-glow-${uid}`} cx="86%" cy="22%" r="45%">
          <stop offset="0%" stopColor={palette.gold} stopOpacity={isLanding ? '0.24' : '0.14'} />
          <stop offset="55%" stopColor={palette.primary} stopOpacity={isLanding ? '0.14' : '0.08'} />
          <stop offset="100%" stopColor={palette.primary} stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="640" height="240" fill={`url(#xmas-glow-${uid})`} />

      {/* Festive ornament circles & delicate dashed orbit */}
      {ornamentCircles ? (
        <g>
          <circle
            cx="540"
            cy="110"
            r={isLanding ? 112 : 84}
            fill="none"
            stroke={palette.gold}
            strokeOpacity={isLanding ? 0.15 : 0.13}
            strokeWidth="1.25"
            strokeDasharray="5 7"
          />
          <circle
            cx="540"
            cy="110"
            r={isLanding ? 76 : 56}
            fill="none"
            stroke={palette.primary}
            strokeOpacity={isLanding ? 0.16 : 0.12}
            strokeWidth="1"
          />
          {ornaments.map((o, idx) => (
            <g key={idx}>
              <line
                x1={o.cx}
                y1={0}
                x2={o.cx}
                y2={o.cy - o.r}
                stroke={palette.gold}
                strokeOpacity={isLanding ? 0.35 : 0.2}
                strokeWidth="1"
              />
              <circle
                cx={o.cx}
                cy={o.cy}
                r={o.r}
                fill={o.color}
                fillOpacity={isLanding ? 0.17 : 0.12}
                stroke={o.color}
                strokeOpacity={isLanding ? 0.24 : 0.22}
                strokeWidth="1.5"
              />
              {o.ring ? (
                <circle
                  cx={o.cx}
                  cy={o.cy}
                  r={Math.max(4, o.r * 0.48)}
                  fill={o.color}
                  fillOpacity={isLanding ? 0.26 : 0.18}
                />
              ) : null}
            </g>
          ))}
        </g>
      ) : null}

      {/* Minimal frosted snow dots */}
      {snowDots ? (
        <g fill={palette.snow} fillOpacity={isLanding ? 0.65 : 0.38}>
          <circle cx="380" cy="40" r="2.2" />
          <circle cx="425" cy="78" r="1.8" />
          <circle cx="472" cy="30" r="2.5" />
          <circle cx="605" cy="46" r="2" />
          <circle cx="618" cy="148" r="1.8" />
          <circle cx="412" cy="170" r="2.1" />
        </g>
      ) : null}

      {/* Small evergreen Christmas tree with star topper */}
      {treeEnabled ? (
        <>
        <defs><g id={`xmas-tree-${uid}`}>
          {/* Tree soft backdrop halo */}
          <circle cx="28" cy="56" r="46" fill={palette.primary} fillOpacity="0.1" />
          {/* Trunk */}
          <rect x="24" y="78" width="8" height="14" rx="2" fill="#78350f" fillOpacity="0.78" />
          {/* Layered pine tiers */}
          <polygon points="28,12 10,40 46,40" fill={palette.primary} fillOpacity="0.88" />
          <polygon points="28,28 5,60 51,60" fill={palette.primary} fillOpacity="0.82" />
          <polygon points="28,44 0,80 56,80" fill={palette.primary} fillOpacity="0.78" />
          {/* Star topper */}
          <polygon
            points="28,2 30.8,8.5 37.8,9 32.4,13.6 34.1,20.4 28,16.7 21.9,20.4 23.6,13.6 18.2,9 25.2,8.5"
            transform="translate(8 -1) scale(0.72)"
            fill={palette.gold}
            fillOpacity="0.95"
          />
          {/* Minimal tree baubles */}
          <circle cx="23" cy="34" r="2.5" fill={palette.secondary} />
          <circle cx="35" cy="49" r="2.6" fill={palette.gold} />
          <circle cx="19" cy="66" r="2.7" fill={palette.secondary} />
          <circle cx="36" cy="70" r="2.5" fill={palette.gold} />
        </g></defs>
        <use href={`#xmas-tree-${uid}`} transform={treeTransform} opacity={isLanding ? 0.52 : 0.64} className={isLanding ? 'hidden sm:block' : undefined} />
        {isLanding && <use href={`#xmas-tree-${uid}`} transform={treeScale === 'md' ? 'translate(603 140) scale(0.27)' : 'translate(606 143) scale(0.2)'} opacity="0.85" className="sm:hidden" />}
        </>
      ) : null}
    </svg>
  );
}

export function ThemeBackdrop({
  surface,
  theme,
  userWallpaperActive = false,
  seasonalDisabled = false,
  fadeTo = 'raised',
  isDarkSurface,
  defaultLandingImageSrc = '/image.png',
  defaultLandingWebpSrcSet,
  defaultLandingAvifSrcSet,
  defaultLandingImageSizes,
  className = '',
}: ThemeBackdropProps) {
  const uid = useId().replace(/:/g, '');

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    // Update exactly at the next schedule boundary, including long-open dashboards.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      if (timer) clearTimeout(timer);
      const now = Date.now();
      setNowMs(now);
      const next = [theme?.startsAt, theme?.endsAt].map(value => value ? Date.parse(value) : NaN)
        .filter(time => Number.isFinite(time) && time > now).sort((a, b) => a - b)[0];
      if (next !== undefined) timer = setTimeout(update, Math.min(next - now, 2_147_483_647));
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => { if (timer) clearTimeout(timer); document.removeEventListener('visibilitychange', update); };
  }, [theme?.startsAt, theme?.endsAt]);
  const seasonalActive = shouldApplySeasonalTheme({ surface, theme, userWallpaperActive, seasonalDisabled, nowMs });

  // Default fallback renders the exact pre-existing surface treatment
  if (!seasonalActive || !theme) {
    if (surface === 'landing') {
      return (
        <div
          aria-hidden="true"
          data-seasonal-theme="default"
          className={`pointer-events-none absolute -inset-y-10 inset-x-0 overflow-hidden will-change-transform ${className}`}
        >
          <picture className="block h-full w-full">
            {defaultLandingAvifSrcSet && (
              <source type="image/avif" srcSet={defaultLandingAvifSrcSet} sizes={defaultLandingImageSizes} />
            )}
            {defaultLandingWebpSrcSet && (
              <source type="image/webp" srcSet={defaultLandingWebpSrcSet} sizes={defaultLandingImageSizes} />
            )}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={defaultLandingImageSrc}
              alt=""
              aria-hidden="true"
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="h-full w-full object-cover object-center lg:object-right opacity-95"
            />
          </picture>
          <div
            className="hidden lg:block absolute inset-0"
            style={{
              background:
                'linear-gradient(102deg, #ffffff 0%, color-mix(in oklab, var(--landing-primary) 7%, #ffffff) 26%, rgba(255,255,255,0.82) 45%, rgba(248,250,252,0.44) 64%, rgba(248,250,252,0.16) 82%, transparent 100%)',
            }}
          />
          <div
            className="lg:hidden absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(255,255,255,0.92) 0%, color-mix(in oklab, var(--landing-primary) 8%, rgba(255,255,255,0.85)) 60%, rgba(248,250,252,0.72) 100%)',
            }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-28"
            style={{
              background: 'linear-gradient(to top, rgba(248,250,252,0.9) 0%, transparent 100%)',
            }}
          />
        </div>
      );
    }

    return (
      <div
        aria-hidden="true"
        data-seasonal-theme="default"
        className={`pointer-events-none absolute inset-0 z-0 overflow-hidden ${className}`}
      >
        <HeroHorizonBackdrop fadeTo={fadeTo} />
        <BackgroundPattern variant="hero" density="minimal" className="absolute inset-0 z-0" />
      </div>
    );
  }

  const palette = ACCENT_PALETTE[theme.accentPreset] || ACCENT_PALETTE.christmas;
  const wallpaperSrc = resolveSeasonalWallpaperSrc(theme);
  const fadeToken =
    fadeTo === 'raised'
      ? 'var(--token-semantic-colors-surface-raised)'
      : 'var(--token-semantic-colors-surface-background)';

  const scrimOverlayStyle: CSSProperties =
    surface === 'landing'
      ? {
          background: `linear-gradient(105deg, rgba(255,255,255,0.96) 0%, color-mix(in oklab, ${palette.primary} 8%, rgba(255,255,255,0.92)) 40%, rgba(248,250,252,0.72) 72%, rgba(248,250,252,0.45) 100%)`,
        }
      : {
          background: isDarkSurface
            ? `linear-gradient(100deg, #0b1117 0%, rgba(11,17,23,0.97) 48%, color-mix(in oklab, ${palette.primary} 10%, rgba(11,17,23,0.90)) 100%)`
            : `linear-gradient(100deg, ${fadeToken} 0%, color-mix(in oklab, ${fadeToken} 94%, transparent) 52%, color-mix(in oklab, ${palette.primary} 10%, transparent) 100%)`,
        };

  return (
    <div
      aria-hidden="true"
      data-seasonal-theme={theme.presetKey}
      data-seasonal-surface={surface}
      className={`pointer-events-none absolute inset-0 z-0 overflow-hidden select-none motion-reduce:transition-none ${className}`}
    >
      {/* Optional seasonal wallpaper layer */}
      {wallpaperSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={wallpaperSrc}
          alt=""
          aria-hidden="true"
          loading="eager"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover object-center motion-reduce:transition-none"
          style={{
            opacity: surface === 'landing' ? 0.34 : 0.24,
            filter: theme.wallpaperMeta?.blur
              ? `blur(${Math.min(12, Math.round(theme.wallpaperMeta.blur / 8))}px)`
              : undefined,
          }}
        />
      ) : null}

      {/* High-contrast directional scrim preserving text legibility on mobile & desktop */}
      <div className="absolute inset-0" style={scrimOverlayStyle} />

      {/* Festive atmospheric radial wash */}
      <div
        className="absolute inset-0"
        style={{
          background: [
            `radial-gradient(ellipse 62% 85% at 88% 22%, color-mix(in oklab, ${palette.primary} ${surface === 'landing' ? '22%' : '14%'}, transparent) 0%, transparent 70%)`,
            `radial-gradient(ellipse 46% 68% at 14% 88%, color-mix(in oklab, ${palette.secondary} ${surface === 'landing' ? '14%' : '8%'}, transparent) 0%, transparent 70%)`,
          ].join(', '),
        }}
      />

      {/* Reuse shared SVG BackgroundPattern circle constellations */}
      {theme.circlePattern?.enabled ? (
        <div className="absolute inset-0" style={{ opacity: Math.max(0, Math.min(1, theme.circlePattern.opacity ?? 0.72)) }}>
        <BackgroundPattern
          variant="hero"
          patternStyle="geometric-orbit"
          density={surface === 'dashboard' ? 'minimal' : theme.circlePattern.density}
          forceVisible
          className="absolute inset-0 z-0"
        />
        </div>
      ) : null}

      {/* Shared Christmas / seasonal ornament circles + evergreen tree */}
      <ChristmasAccentsSvg
        uid={uid}
        surface={surface}
        palette={palette}
        treeEnabled={theme.decorations?.treeEnabled ?? true}
        treeScale={theme.decorations?.treeScale ?? 'md'}
        ornamentCircles={theme.circlePattern?.ornamentCircles ?? true}
        ornamentCount={theme.decorations?.ornamentCount ?? 5}
        snowDots={theme.decorations?.snowDots ?? true}
      />
      <SeasonalExperience scene={theme.decorations?.scene} palette={palette} surface={surface} />
    </div>
  );
}
