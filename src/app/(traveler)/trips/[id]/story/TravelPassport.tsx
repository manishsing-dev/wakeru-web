'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useDashboardSeasonalTheme } from '@/hooks/useSeasonalThemes';
import { useThemeStore } from '@/stores/theme.store';
import { shouldApplySeasonalTheme } from '@/components/theming/ThemeBackdrop';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { formatDateRange } from '@/lib/formatters';
import type { getPassportTrip } from './passportModel';
import { movePassportPosition, passportPageAfter, passportSwipeDirection, passportTitles, resolvePassportPreset, type PassportTurnPosition } from './passportModel';
import styles from './TravelPassport.module.css';

export function TravelPassport({ trip }: { trip: NonNullable<ReturnType<typeof getPassportTrip>> }) {
  const [position, setPosition] = useState<PassportTurnPosition>({ page: 0, direction: 1, fromPage: null, serial: 0 });
  const { page, direction, fromPage, serial } = position;
  const object = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!preference) return;
    const finishMotion = () => {
      if (preference.matches) setPosition(current => current.fromPage === null ? current : { ...current, fromPage: null });
    };
    finishMotion();
    preference.addEventListener?.('change', finishMotion);
    return () => preference.removeEventListener?.('change', finishMotion);
  }, []);
  const hoverBounds = useRef<DOMRect | null>(null);
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null);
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
  const dates = trip.plannedDays && trip.startDate && trip.endDate ? formatDateRange(trip.startDate, trip.endDate, { timezone: 'UTC' }) : '';
  const transitionTo = (previous: PassportTurnPosition, target: number) => {
    const next = movePassportPosition(previous, target);
    return next !== previous && typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? { ...next, fromPage: null } : next;
  };
  const turn = (delta: number) => setPosition(previous => transitionTo(previous, passportPageAfter(previous.page, delta, passportTitles.length)));
  const jump = (target: number) => setPosition(previous => transitionTo(previous, target));
  const resetGesture = () => { gesture.current = null; object.current?.style.setProperty('--swipe-tilt', '0deg'); };
  const turning = fromPage !== null;
  const turningCover = fromPage === 0 || fromPage === passportTitles.length - 1;
  const cover = page === 0 || page === passportTitles.length - 1;
  const edition = winter ? 'Winter edition' : 'Explorer edition';

  return (
    <section className={styles.stage} data-preset={preset} data-dark={dark} aria-label="Private travel passport" tabIndex={0}
      onKeyDown={event => {
        if (event.repeat || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          turn(event.key === 'ArrowRight' ? 1 : -1);
        }
      }}>
      <header className={styles.stageLabel}>
        <div><span className={styles.eyebrow}>THE WAKERU JOURNAL</span><p>{trip.title}</p></div>
        <span className={styles.privateLabel}><span aria-hidden="true">●</span> {trip.completed ? 'Private keepsake' : 'Private trip preview'}</span>
      </header>
      <div className={styles.gallery}>
        <aside className={styles.editorial}>
          <span className={styles.sectionNo}>VOL. 01 / {edition}</span>
          <h2 key={page} data-turning={turning}>{page === 0 ? 'Every journey leaves a story.' : page === 5 ? 'The journey continues.' : passportTitles[page]}</h2>
          <div className={styles.editorialRule} />
          <p>{page === 0 ? 'A journal of places, plans and moments, collected from your trip.' : 'Your own travel record, kept privately in Wakeru.'}</p>
          <span className={styles.sectionNo}>CHAPTER {String(page + 1).padStart(2, '0')} / 06</span>
        </aside>
        <div ref={object} className={styles.object}
          onPointerEnter={event => {
            if (event.pointerType === 'mouse') hoverBounds.current = event.currentTarget.getBoundingClientRect();
          }} onPointerLeave={() => {
            hoverBounds.current = null;
            object.current?.style.setProperty('--hover-x', '0deg');
            object.current?.style.setProperty('--hover-y', '0deg');
          }} onPointerDown={event => {
          if (event.pointerType === 'mouse') return;
          if (!event.isPrimary || gesture.current) { resetGesture(); return; }
          gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        }} onPointerMove={event => {
          if (event.pointerType === 'mouse' && hoverBounds.current) {
            const rect = hoverBounds.current;
            if (rect.width && rect.height) {
              const clamp = (value: number) => Math.max(-3, Math.min(3, value));
              object.current?.style.setProperty('--hover-x', `${clamp((0.5 - (event.clientY - rect.top) / rect.height) * 6)}deg`);
              object.current?.style.setProperty('--hover-y', `${clamp(((event.clientX - rect.left) / rect.width - 0.5) * 6)}deg`);
            }
            return;
          }
          const start = gesture.current;
          if (!start || start.id !== event.pointerId) return;
          const dx = event.clientX - start.x, dy = event.clientY - start.y;
          const tilt = Math.abs(dx) > Math.abs(dy) * 1.4 ? Math.max(-8, Math.min(8, dx / 12)) : 0;
          object.current?.style.setProperty('--swipe-tilt', `${tilt}deg`);
        }} onPointerCancel={resetGesture} onPointerUp={event => {
          const start = gesture.current;
          resetGesture();
          if (!start || start.id !== event.pointerId) return;
          const delta = passportSwipeDirection(event.clientX - start.x, event.clientY - start.y);
          if (delta) turn(delta);
        }}>
          <div className={styles.bookScene}>
          <div className={styles.book} key={page} data-turning={turning} data-direction={direction < 0 ? 'back' : 'forward'}>
            {cover ? <div className={styles.cover}>
              <div className={styles.coverFrame}>
                <span className={styles.wordmark}>W A K E R U</span>
                <div className={styles.seal} aria-hidden="true"><AppIcon name="compass" size={62}/><span>EXPLORATION / JOURNAL</span></div>
                <p className={styles.eyebrow}>{edition}</p>
                <h1>{page === 0 ? 'Travel Passport' : 'Until next time.'}</h1>
                <div className={styles.foilRule}/>
                <p className={styles.tripTitle}>{trip.title}</p>
                {trip.destination && <p>{trip.destination}</p>}
                {dates && <p className={styles.date}>{dates}</p>}
                <span className={styles.coverBottom}>A PRIVATE RECORD BY WAKERU</span>
              </div>
            </div> : <div className={styles.spread}>
              <article className={styles.paper}>
                <span className={styles.eyebrow}>WAKERU FIELD JOURNAL / {String(page).padStart(2, '0')}</span>
                <div className={styles.paperTitle}>
                  <h2>{page === 1 ? 'A place to begin' : page === 2 ? 'The recorded route' : page === 3 ? 'By the numbers' : 'A postcard to remember'}</h2>
                  <p>{page === 1 ? trip.destination || 'Destination not recorded' : page === 2 ? 'Your itinerary, in its recorded order.' : page === 3 ? 'Details drawn from the trip record.' : trip.title}</p>
                </div>
                <div className={styles.stamp} aria-hidden="true"><AppIcon name="compass" size={46}/><span>{winter ? 'WINTER' : 'EXPLORER'}</span></div>
                {dates && <span className={styles.date}>{dates}</span>}
                <span className={styles.folio}>{String(page * 2 - 1).padStart(2, '0')} / WAKERU</span>
              </article>
              <article className={styles.paper}>
                {page === 1 ? <><span className={styles.eyebrow}>01 / DEPARTURE RECORD</span><h3>{trip.title}</h3><p>{trip.completed ? 'Completed trip' : 'Trip in planning or progress'}</p><dl className={styles.details}><dt>Destination</dt><dd>{trip.destination || 'Not recorded'}</dd><dt>Travel dates</dt><dd>{dates || 'Not recorded'}</dd></dl></>
                  : page === 2 ? <><span className={styles.eyebrow}>02 / ITINERARY</span><h3>Recorded stops</h3>{trip.stops.length ? <ol className={styles.route}>{trip.stops.map((name, i) => <li key={i}><span>{String(i+1).padStart(2, '0')}</span>{name}</li>)}</ol> : <p>No named stops have been recorded yet.</p>}<p className={styles.note}>A recorded travel plan, not proof of places visited.</p></>
                  : page === 3 ? <><span className={styles.eyebrow}>03 / TRIP RECORD</span><div className={styles.metric}><strong>{trip.plannedDays ?? '—'}</strong><span>Planned calendar days</span></div><div className={styles.metric}><strong>{trip.recordedStopCount ?? '—'}</strong><span>Named itinerary stops</span></div><p className={styles.note}>No estimated distances, invented attendance or financial totals.</p></>
                  : <><span className={styles.eyebrow}>04 / POSTCARD</span><div className={styles.postcard} aria-hidden="true"><AppIcon name="compass" size={66}/><span>WAKERU / JOURNAL</span></div><h3>From the routes we plan to the stories we keep.</h3><p className={styles.note}>Private preview. Nothing is posted or exported.</p></>}
                <span className={styles.folio}>{String(page * 2).padStart(2, '0')} / JOURNAL</span>
              </article>
            </div>}
          </div>
          {turning && <div key={serial} className={styles.turnLeaf} data-testid="passport-page-turn"
            data-direction={direction < 0 ? 'back' : 'forward'} data-material={turningCover ? 'cover' : 'paper'} aria-hidden="true"
            onAnimationEnd={event => {
              if (event.target !== event.currentTarget) return;
              setPosition(current => current.serial === serial ? { ...current, fromPage: null } : current);
            }}>
            <span className={styles.leafFront} /><span className={styles.leafBack} />
          </div>}
          </div>
        </div>
      </div>
      <nav className={styles.controls} aria-label="Passport pages">
        <Button variant="outline" style={{ color: 'var(--stage-ink)', backgroundColor: '#162c25', borderColor: 'var(--foil)', outlineColor: 'var(--foil)' }} disabled={page === 0} onClick={() => turn(-1)} leftIcon={<AppIcon name="arrow-left" size={16} />}>Previous</Button>
        <div className={styles.progress}><p role="status" aria-live="polite">{passportTitles[page]} · {page + 1} / {passportTitles.length}</p><div className={styles.dots} aria-label="Jump to chapter">{passportTitles.map((title, i) => <button type="button" key={title} className={styles.chapterButton} aria-label={`Go to ${title}`} aria-current={i === page ? 'page' : undefined} onClick={() => jump(i)}><span data-current={i === page}/></button>)}</div></div>
        <Button variant="primary" style={{ color: '#172c24', backgroundColor: 'var(--foil)', borderColor: 'var(--foil)', outlineColor: 'var(--foil)' }} onClick={() => page === passportTitles.length - 1 ? jump(0) : turn(1)} rightIcon={<AppIcon name="arrow-right" size={16} />}>
          {page === 0 ? 'Open passport' : page === passportTitles.length - 1 ? 'Reopen' : 'Next'}
        </Button>
      </nav>
      <p className={styles.hint}>Use the arrow keys, swipe sideways, or turn a page with the buttons.</p>
    </section>
  );
}
