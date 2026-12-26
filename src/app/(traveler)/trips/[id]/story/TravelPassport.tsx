'use client';

import React, { useState } from 'react';
import { useDashboardSeasonalTheme } from '@/hooks/useSeasonalThemes';
import { useThemeStore } from '@/stores/theme.store';
import { shouldApplySeasonalTheme } from '@/components/theming/ThemeBackdrop';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { formatDateRange } from '@/lib/formatters';
import type { getPassportTrip } from './passportModel';
import { passportPageAfter, resolvePassportPreset } from './passportModel';
import styles from './TravelPassport.module.css';

export function TravelPassport({ trip }: { trip: NonNullable<ReturnType<typeof getPassportTrip>> }) {
  const [page, setPage] = useState(0);
  const seasonalEnabled = useThemeStore(s => s.seasonalThemesEnabled);
  const dark = useThemeStore(s => s.isDark);
  const backgroundType = useThemeStore(s => s.backgroundType);
  const backgroundColor = useThemeStore(s => s.backgroundColor);
  const backgroundImage = useThemeStore(s => s.backgroundImage);
  const backgroundVideo = useThemeStore(s => s.backgroundVideo);
  const customWallpaper = (backgroundType === 'color' && Boolean(backgroundColor)) ||
    (backgroundType === 'image' && Boolean(backgroundImage)) ||
    (backgroundType === 'video' && Boolean(backgroundVideo));
  const { data: theme } = useDashboardSeasonalTheme(seasonalEnabled && !customWallpaper);
  const preset = resolvePassportPreset(shouldApplySeasonalTheme({
    surface: 'dashboard', theme, seasonalDisabled: !seasonalEnabled, userWallpaperActive: customWallpaper,
  }), theme?.presetKey);
  const winter = preset === 'christmas';
  const titles = ['Cover', 'Journey', 'Postcard'] as const;
  const turn = (delta: number) => setPage(p => passportPageAfter(p, delta, titles.length));
  return (
    <section className={styles.stage} data-preset={preset} data-dark={dark} aria-label="Private travel passport"
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          turn(event.key === 'ArrowRight' ? 1 : -1);
        }
      }}>
      <div className={styles.stageLabel}>
        <span>Wakeru / Travel Passport</span>
        <span>{trip.completed ? 'Private keepsake' : 'Private trip preview'}</span>
      </div>
      <div className={styles.book} key={page}>
        {page === 0 ? (
          <div className={styles.cover}>
            <div className={styles.coverFrame}>
              <span className={styles.wordmark}>W A K E R U</span>
              <div className={styles.seal} aria-hidden="true"><AppIcon name="compass" size={52} /></div>
              <p className={styles.eyebrow}>{winter ? 'Winter edition' : 'Explorer edition'}</p>
              <h1>Travel Passport</h1>
              <p className={styles.tripTitle}>{trip.title}</p>
              {trip.destination ? <p>{trip.destination}</p> : null}
              {trip.startDate && trip.endDate ? <p>{formatDateRange(trip.startDate, trip.endDate)}</p> : null}
            </div>
          </div>
        ) : (
          <div className={styles.spread}>
            <article className={styles.paper}>
              <span className={styles.eyebrow}>Wakeru / {page === 1 ? '01 — The journey' : '02 — Postcard'}</span>
              <h2>{page === 1 ? 'The route in your journal' : trip.title}</h2>
              <div className={styles.stamp} aria-hidden="true">
                <AppIcon name="compass" size={38} />
                <span>{winter ? 'WINTER' : 'EXPLORER'}</span>
              </div>
              <p>{page === 1 ? 'Recorded trip stops, in itinerary order. This is your plan, not proof of places visited.' : 'A personal travel keepsake, made from your existing trip.'}</p>
              {trip.destination ? <p className={styles.destination}>{trip.destination}</p> : null}
              {trip.startDate && trip.endDate ? <p>{formatDateRange(trip.startDate, trip.endDate)}</p> : null}
            </article>
            <article className={styles.paper}>
              {page === 1 ? (
                <>
                  <h3>Recorded stops</h3>
                  {trip.stops.length ? <ol className={styles.route}>{trip.stops.map((name, i) => <li key={i}><span>{String(i+1).padStart(2, '0')}</span>{name}</li>)}</ol> : <p>No stops have been recorded yet.</p>}
                </>
              ) : (
                <>
                  <div className={styles.postcard} aria-hidden="true"><AppIcon name="compass" size={76} /><span>WAKERU</span></div>
                  <h3>Until the next journey</h3>
                  <p>From the routes we plan to the stories we keep.</p>
                  <p className={styles.eyebrow}>Private preview · not a share or export</p>
                </>
              )}
            </article>
          </div>
        )}
      </div>
      <div className={styles.controls}>
        <Button variant="outline" disabled={page === 0} onClick={() => turn(-1)} leftIcon={<AppIcon name="arrow-left" size={16} />}>Previous</Button>
        <p role="status" aria-live="polite">{titles[page]} · {page + 1} / {titles.length}</p>
        <Button variant="primary" onClick={() => page === titles.length - 1 ? setPage(0) : turn(1)} rightIcon={<AppIcon name="arrow-right" size={16} />}>
          {page === 0 ? 'Open passport' : page === titles.length - 1 ? 'Close' : 'Next'}
        </Button>
      </div>
    </section>
  );
}
