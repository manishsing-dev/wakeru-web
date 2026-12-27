'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTrip, useTripStory } from '@/hooks/useTrips';
import { formatCurrency } from '@/lib/formatters';
import { useRegionStore } from '@/stores/region.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import {
  EmptyState,
  ProgressBar,
  RetryErrorState,
  Skeleton,
} from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Typography } from '@/design-system/components/Typography';
import { useAuth } from '@/features/auth/AuthContext';
import { getPassportTrip } from './passportModel';
import { TravelPassport } from './TravelPassport';

interface StorySlide {
  id: string;
  title: string;
  content: string;
  image?: string;
}

export function TripStoryClient({ tripId }: { tripId: string }) {
  const router = useRouter();
  const regionCurrency = useRegionStore((s) => s.currency) || 'INR';
  const { data: storyData, isLoading, isError, error, refetch } = useTripStory(tripId);
  const { isAuthenticated, isInitialized } = useAuth();
  const { data: trip, isError: tripError, isPlaceholderData: tripPlaceholder } = useTrip(tripId);
  const passportTrip = useMemo(() => getPassportTrip(tripId, tripError || tripPlaceholder ? null : trip), [tripId, trip, tripError, tripPlaceholder]);
  const [mode, setMode] = useState<'passport' | 'slides'>('passport');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [paused, setPaused] = useState(true);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduceMotion(preference.matches);
    update();
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  const slides = useMemo<StorySlide[]>(() => {
    if (!storyData) return [];
    const obj = storyData as {
      title?: string;
      duration?: string;
      coverImage?: string;
      baseCurrency?: string;
      currency?: string;
      stats?: {
        totalSpent?: number;
        totalExpenses?: number;
        countriesVisited?: number;
        citiesVisited?: number;
        distanceTraveled?: number;
        baseCurrency?: string;
      };
      memberHighlights?: Array<{
        displayName?: string;
        role?: string;
        funFact?: string;
        favoriteCategory?: string;
        photoURL?: string;
      }>;
      playlist?: Array<{ song?: string; artist?: string }>;
    };

    const items: StorySlide[] = [
      {
        id: 'intro',
        title: obj.title || 'Your Trip Story',
        content: `Duration: ${obj.duration || 'Multi-day expedition'}`,
        image: obj.coverImage,
      },
    ];

    if (obj.stats) {
      const storyCurrency =
        obj.stats.baseCurrency || obj.baseCurrency || obj.currency || regionCurrency;
      items.push({
        id: 'stats',
        title: 'By the Numbers',
        content: `Total Spent: ${formatCurrency(obj.stats.totalSpent ?? 0, storyCurrency)} • Expenses: ${obj.stats.totalExpenses ?? 0} • Cities: ${obj.stats.citiesVisited ?? 0} • Distance: ${obj.stats.distanceTraveled ?? 0}km`,
      });
    }

    (obj.memberHighlights ?? []).forEach((m, idx) => {
      items.push({
        id: `member-${idx}`,
        title: m.displayName || 'Trip Member',
        content: `${m.role || 'Traveler'} · ${m.funFact || ''} · Favorite: ${m.favoriteCategory || 'Food'}`,
        image: m.photoURL,
      });
    });

    if (obj.playlist && obj.playlist.length > 0) {
      items.push({
        id: 'playlist',
        title: 'Trip Soundtrack',
        content: obj.playlist.map((p) => `${p.song} - ${p.artist}`).join(' • '),
      });
    }

    return items;
  }, [storyData, regionCurrency]);

  useEffect(() => {
    if ((mode !== 'slides' && passportTrip) || paused || reduceMotion || slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % slides.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [mode, passportTrip, paused, reduceMotion, slides.length]);

  const activeSlide = slides[currentIndex % Math.max(1, slides.length)];
  if (!isInitialized) return <Skeleton height={360} />;
  if (!isAuthenticated) return <EmptyState icon="film" title="Sign in to view this story" description="Trip stories are available to authorized travelers." />;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push(`/trips/${tripId}`)}
          leftIcon={<AppIcon name="arrow-left" size={18} />}
        >
          Back to Trip
        </Button>

        {(mode === 'slides' || !passportTrip) && slides.length > 1 && !reduceMotion ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? 'Resume Auto' : 'Pause'}
          </Button>
        ) : null}
      </div>

      {!isLoading && !isError && activeSlide && passportTrip ? (
        <div className="flex flex-wrap items-center gap-2" aria-label="Story view">
          <Button variant={mode === 'passport' ? 'primary' : 'outline'} aria-pressed={mode === 'passport'} onClick={() => setMode('passport')}>Travel Passport</Button>
          <Button variant={mode === 'slides' ? 'primary' : 'outline'} aria-pressed={mode === 'slides'} onClick={() => setMode('slides')}>Original Story</Button>
        </div>
      ) : null}
      {isLoading ? (
        <Skeleton height={360} />
      ) : isError ? (
        <RetryErrorState
          title="Unable to load trip story"
          message={
            error instanceof Error
              ? error.message
              : 'Check your connection and retry.'
          }
          onRetry={() => void refetch()}
        />
      ) : !activeSlide ? (
        <EmptyState
          icon="film"
          title="Story not ready yet"
          description="Log expenses and stops to generate an automated trip story recap."
        />
      ) : mode === 'passport' && passportTrip ? (
        <TravelPassport key={tripId} trip={passportTrip} />
      ) : (
        <GlassCard padding="xl" variant="prominent" className="space-y-6">
          <div className="flex items-center justify-between gap-2">
            <Badge
              variant="verified"
              label={`Slide ${currentIndex + 1} / ${slides.length}`}
            />
            <ProgressBar
              progress={(currentIndex + 1) / Math.max(slides.length, 1)}
            />
          </div>

          {activeSlide.image ? (
            <div className="h-56 w-full overflow-hidden rounded-2xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeSlide.image}
                alt={activeSlide.title}
                className="h-full w-full object-cover"
              />
            </div>
          ) : null}

          <div className="space-y-2">
            <Typography variant="h1" weight="bold" color="textPrimary">
              {activeSlide.title}
            </Typography>
            <Typography variant="body" color="textSecondary">
              {activeSlide.content}
            </Typography>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <Button
              variant="outline"
              size="md"
              disabled={slides.length <= 1}
              onClick={() =>
                setCurrentIndex(
                  (prev) => (prev - 1 + slides.length) % slides.length,
                )
              }
              leftIcon={<AppIcon name="arrow-left" size={16} />}
            >
              Previous
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={slides.length <= 1}
              onClick={() =>
                setCurrentIndex((prev) => (prev + 1) % slides.length)
              }
              rightIcon={<AppIcon name="arrow-right" size={16} />}
            >
              Next Slide
            </Button>
          </div>
        </GlassCard>
      )}
    </div>
  );
}
