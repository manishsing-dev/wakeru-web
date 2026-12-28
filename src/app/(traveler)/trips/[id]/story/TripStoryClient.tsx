'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { EmptyState, ProgressBar, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Typography } from '@/design-system/components/Typography';
import { TravelPassport } from './TravelPassport';
import { usePrivateClassicStory, usePrivatePassportIdentity, usePrivateTripPassport } from './usePrivateTripPassport';

export function TripStoryClient({ tripId }: { tripId: string }) {
  const router = useRouter();
  const identity = usePrivatePassportIdentity(tripId);
  const { auth, active, identityKey } = identity;
  if (!auth.isInitialized) return <Skeleton height={360}/>;
  if (!auth.isAuthenticated) return <EmptyState icon="film" title="Sign in to view this story" description="Trip stories are available to authorized travelers." />;
  return <div className="max-w-6xl mx-auto space-y-4">
    <Button variant="ghost" size="sm" onClick={() => router.push('/trips/' + tripId)} leftIcon={<AppIcon name="arrow-left" size={18}/>}>Back to Trip</Button>
    {active ? <PrivateStory key={identityKey} tripId={tripId} identity={identity}/> : <Skeleton height={360}/>}
  </div>;
}

function PrivateStory({ tripId, identity }: { tripId:string; identity:ReturnType<typeof usePrivatePassportIdentity> }) {
  const [mode,setMode] = useState<'passport'|'slides'>('passport');
  const trip = usePrivateTripPassport(tripId,identity.scope,identity.active);
  const passport = trip.data;
  if (trip.isError) return <RetryErrorState title="Unable to verify trip access" message="Check your connection and retry." onRetry={() => void trip.refetch()}/>;
  if (trip.isLoading || trip.isFetching || !trip.isSuccess) return <Skeleton height={360}/>;
  if (!passport) return <EmptyState icon="film" title="Story unavailable" description="Only a current member of this trip can view its private story." />;
  return <>
    <div className="flex flex-wrap items-center gap-2" aria-label="Story view">
      <Button variant={mode === 'passport' ? 'primary' : 'outline'} aria-pressed={mode === 'passport'} onClick={() => setMode('passport')}>Travel Passport</Button>
      <Button variant={mode === 'slides' ? 'primary' : 'outline'} aria-pressed={mode === 'slides'} onClick={() => setMode('slides')}>Original Story</Button>
    </div>
    {mode === 'passport' ? <TravelPassport trip={passport}/> : <ClassicStory tripId={tripId} identity={identity} title={passport.title}/>}
  </>;
}

function ClassicStory({ tripId, identity, title }: { tripId:string; identity:ReturnType<typeof usePrivatePassportIdentity>; title:string }) {
  const story = usePrivateClassicStory(tripId,identity.scope,identity.active,title);
  const slides = story.data;
  const [currentIndex,setCurrentIndex] = useState(0);
  const [paused,setPaused] = useState(true);
  const [reduceMotion,setReduceMotion] = useState(true);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduceMotion(preference.matches);
    update();
    preference.addEventListener('change',update);
    return () => preference.removeEventListener('change',update);
  }, []);
  const count = slides?.length || 0;
  useEffect(() => {
    if (paused || reduceMotion || count <= 1) return;
    const timer = window.setInterval(() => setCurrentIndex(index => (index + 1) % count), 5000);
    return () => window.clearInterval(timer);
  }, [paused,reduceMotion,count]);
  if (story.isError) return <RetryErrorState title="Unable to load trip story" message="Check your connection and retry." onRetry={() => void story.refetch()}/>;
  if (story.isLoading || story.isFetching || !story.isSuccess || !slides) return <Skeleton height={360}/>;
  const slide = slides[currentIndex % Math.max(count,1)];
  if (!slide) return <EmptyState icon="film" title="Story not ready yet" description="Log expenses and stops to generate a trip recap." />;
  return <GlassCard padding="xl" variant="prominent" className="space-y-6">
    <div className="flex items-center justify-between gap-2">
      <Badge variant="verified" label={'Slide ' + (currentIndex % count + 1) + ' / ' + count}/>
      <ProgressBar progress={(currentIndex % count + 1) / count}/>
    </div>
    {count > 1 && !reduceMotion ? <Button variant="outline" size="sm" onClick={() => setPaused(previous => !previous)}>{paused ? 'Resume Auto' : 'Pause'}</Button> : null}
    <div className="space-y-2">
      <Typography variant="h1" weight="bold" color="textPrimary">{slide.title}</Typography>
      <Typography variant="body" color="textSecondary">{slide.content}</Typography>
    </div>
    <div className="flex items-center justify-between gap-3 pt-2">
      <Button variant="outline" size="md" disabled={count <= 1} onClick={() => setCurrentIndex(previous => (previous - 1 + count) % count)} leftIcon={<AppIcon name="arrow-left" size={16}/>}>Previous</Button>
      <Button variant="primary" size="md" disabled={count <= 1} onClick={() => setCurrentIndex(previous => (previous + 1) % count)} rightIcon={<AppIcon name="arrow-right" size={16}/>}>Next Slide</Button>
    </div>
  </GlassCard>;
}
