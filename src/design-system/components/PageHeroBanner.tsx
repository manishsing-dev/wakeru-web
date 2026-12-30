'use client';

import React from 'react';
import { BackgroundPattern } from '@/components/background-patterns';
import { HeroHorizonBackdrop } from '@/components/dashboard/DashboardArtwork';
import { Typography } from './Typography';

export interface PageHeroBannerProps {
  /** Small uppercase eyebrow label above the title */
  eyebrow?: string;
  /** Main page heading */
  title: string;
  /** Concise subtitle below the heading */
  subtitle?: string;
  /** Action buttons rendered on the right edge (desktop) / below subtitle (mobile) */
  actions?: React.ReactNode;
  /** Optional className override for the outer container */
  className?: string;
}

/**
 * Shared warm hero banner card used at the top of primary Wakeru pages so
 * headings, subtitles, and action buttons always sit on a high-contrast surface
 * over the horizon artwork and subtle decorative pattern.
 */
export function PageHeroBanner({
  eyebrow,
  title,
  subtitle,
  actions,
  className = '',
}: PageHeroBannerProps) {
  return (
    <section
      className={`workspace-page-hero relative isolate overflow-hidden border ${className}`}
      style={{
        borderRadius: 'var(--token-semantic-radii-card)',
        backgroundColor:
          'color-mix(in oklab, var(--token-semantic-colors-surface-raised) 90%, transparent)',
        borderColor: 'var(--token-semantic-colors-border-subtle)',
        boxShadow: 'var(--token-semantic-shadows-card)',
      }}
    >
      <HeroHorizonBackdrop />
      <BackgroundPattern
        variant="hero"
        density="subtle"
        className="absolute inset-0 z-0"
      />

      <div className="workspace-page-hero-body relative z-10">
        <div className="workspace-page-hero-copy">
          {eyebrow ? (
            <Typography
              variant="caption"
              weight="bold"
              style={{
                color: 'var(--token-semantic-colors-interaction-primary-default)',
              }}
            >
              {eyebrow}
            </Typography>
          ) : null}
          <Typography variant="h1" weight="bold" color="textPrimary" style={{ fontSize: 'var(--workspace-hero-title-size)' }}>
            {title}
          </Typography>
          {subtitle ? (
            <Typography variant="bodySm" color="textSecondary">
              {subtitle}
            </Typography>
          ) : null}
        </div>

        {actions ? (
          <div className="workspace-page-hero-actions">
            {actions}
          </div>
        ) : null}
      </div>
    </section>
  );
}
