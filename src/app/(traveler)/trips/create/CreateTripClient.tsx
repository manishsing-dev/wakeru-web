'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LeafletMap } from '@/components/map/LeafletMap';
import { locationApi } from '@/api/location';
import {
  getQuickBudgets,
  SUPPORTED_CURRENCIES,
} from '@/constants/countries';
import { useDebounce } from '@/hooks/useDebounce';
import { useEntitlements } from '@/hooks/useEntitlements';
import { useFriends } from '@/hooks/useFriends';
import { useCreateTrip, useTripTemplates } from '@/hooks/useTrips';
import { useSearchUsers } from '@/hooks/useUsers';
import { fallbackCoverImages } from '@/constants/coverImages';
import { formatDateRange } from '@/lib/formatters';
import { showToast } from '@/stores/toast.store';
import type { SplitMethod } from '@/types/trip.types';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Avatar, Switch } from '@/design-system/components/Primitives';
import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

type WizardStep = 'template' | 'details' | 'members' | 'review';

interface DestinationLocation {
  latitude: number;
  longitude: number;
  name: string;
  city?: string;
  countryCode?: string;
  currency?: string;
  address?: string;
}

interface SearchPlaceItem {
  name?: string;
  displayName?: string;
  city?: string;
  countryCode?: string;
  currency?: string;
  address?: string;
  lat?: number;
  lng?: number;
  latitude?: number;
  longitude?: number;
}

const STEPS: Array<{ key: WizardStep; label: string; icon: AppIconName }> = [
  { key: 'template', label: 'Template', icon: 'sparkles' },
  { key: 'details', label: 'Details', icon: 'file-text' },
  { key: 'members', label: 'Members', icon: 'users' },
  { key: 'review', label: 'Review', icon: 'check-circle' },
];

const DEFAULT_TEMPLATES = [
  {
    key: 'quick',
    name: 'Weekend & Quick Escape',
    description: '2-4 days with fast equal splits and streamlined budgeting.',
    icon: 'zap' as AppIconName,
    defaultSplitMethod: 'equal' as SplitMethod,
  },
  {
    key: 'domestic',
    name: 'Domestic Roadtrip',
    description: 'Single-currency roadtrips, shared fuel, stays, and meals.',
    icon: 'car' as AppIconName,
    defaultSplitMethod: 'equal' as SplitMethod,
  },
  {
    key: 'international',
    name: 'International Multi-Stop',
    description: 'Live multi-currency FX per stop + consolidated base settlement.',
    icon: 'globe' as AppIconName,
    defaultSplitMethod: 'equal' as SplitMethod,
  },
  {
    key: 'group',
    name: 'Friends & Celebration',
    description: 'Group villas, shares/itemized dinners, and simplified debts.',
    icon: 'users' as AppIconName,
    defaultSplitMethod: 'shares' as SplitMethod,
  },
];

export function CreateTripClient() {
  const router = useRouter();
  const [step, setStep] = useState<WizardStep>('template');

  const [template, setTemplate] = useState<string | undefined>('quick');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [coverImage, setCoverImage] = useState<string>(fallbackCoverImages[0] || '');
  const [startDate, setStartDate] = useState(
    () => new Date().toISOString().split('T')[0],
  );
  const [endDate, setEndDate] = useState(
    () => new Date(Date.now() + 5 * 86_400_000).toISOString().split('T')[0],
  );
  const [baseCurrency, setBaseCurrency] = useState('INR');
  const [totalBudget, setTotalBudget] = useState('');
  const [defaultSplitMethod, setDefaultSplitMethod] =
    useState<SplitMethod>('equal');
  const [allowAnyPayer, setAllowAnyPayer] = useState(true);
  const [memberIds, setMemberIds] = useState<string[]>([]);

  const [destQuery, setDestQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<SearchPlaceItem[]>([]);
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [destination, setDestination] = useState<DestinationLocation | null>(
    null,
  );

  const [memberSearch, setMemberSearch] = useState('');
  const debouncedMemberSearch = useDebounce(memberSearch, 300);

  const { data: serverTemplates = [] } = useTripTemplates();
  const { data: friends = [] } = useFriends();
  const { data: searchedUsers = [] } = useSearchUsers(debouncedMemberSearch, 0);
  const createTripMutation = useCreateTrip();
  const {
    entitlements,
    isLoading: entitlementsLoading,
    isFetching: entitlementsFetching,
    canUseFeature,
    getLimitStatus,
    refetchEntitlements,
  } = useEntitlements();
  const tripsLimit = getLimitStatus('trips');
  const [submitBlockedReason, setSubmitBlockedReason] = useState<string | null>(null);
  const tripCreationPaused =
    !entitlementsLoading && Boolean(entitlements) && !canUseFeature('trip_creation');
  const wizardCreationDisabled = tripCreationPaused || tripsLimit.isReached;

  // WAK-04: Always validate current trip-creation availability on wizard entry
  useEffect(() => {
    void refetchEntitlements();
  }, [refetchEntitlements]);

  const quickBudgets = useMemo(
    () => getQuickBudgets(baseCurrency),
    [baseCurrency],
  );

  const templateCards = useMemo(() => {
    if (Array.isArray(serverTemplates) && serverTemplates.length > 0) {
      return serverTemplates.map((t) => ({
        key: String(t.key || t.id || t.name || 'custom'),
        name: String(t.name || t.title || 'Trip Template'),
        description: String(
          t.description || 'Structured itinerary and expense presets.',
        ),
        icon: 'compass' as AppIconName,
        defaultSplitMethod: 'equal' as SplitMethod,
      }));
    }
    return DEFAULT_TEMPLATES;
  }, [serverTemplates]);

  const handleSearchDestination = async () => {
    const q = destQuery.trim();
    if (!q) return;
    setSearchingPlace(true);
    try {
      const res = await locationApi.searchLocations(q);
      const list = Array.isArray(res.data) ? (res.data as SearchPlaceItem[]) : [];
      setPlaceResults(list);
    } catch {
      setPlaceResults([]);
    } finally {
      setSearchingPlace(false);
    }
  };

  const toggleMember = (uid: string) => {
    setMemberIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const handleNext = () => {
    if (step === 'template') {
      setStep('details');
      return;
    }
    if (step === 'details') {
      if (!title.trim()) {
        showToast.warning('Trip Title Required', 'Give your trip a clear name.');
        return;
      }
      if (new Date(endDate) < new Date(startDate)) {
        showToast.warning('Invalid Dates', 'End date must be after start date.');
        return;
      }
      setStep('members');
      return;
    }
    if (step === 'members') {
      setStep('review');
    }
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      showToast.warning('Trip Title Required', 'Give your trip a clear name.');
      setStep('details');
      return;
    }
    if (tripCreationPaused) {
      const msg =
        'Trip creation is temporarily paused for maintenance or restricted on your plan. Try again later or check Plans & Billing.';
      setSubmitBlockedReason(msg);
      showToast.warning('Trip Creation Paused', msg);
      return;
    }
    if (tripsLimit.isReached) {
      showToast.warning(
        'Plan Limit Reached',
        'Upgrade your Wakeru plan to create additional active trips.',
      );
      router.push('/plans');
      return;
    }

    const numericBudget = totalBudget.trim() ? Number(totalBudget) : undefined;
    const payload: Record<string, unknown> = {
      title: title.trim(),
      description: description.trim() || undefined,
      coverImage: coverImage || undefined,
      startDate,
      endDate,
      baseCurrency,
      totalBudget:
        numericBudget && Number.isFinite(numericBudget) && numericBudget > 0
          ? numericBudget
          : undefined,
      defaultSplitMethod,
      allowAnyPayer,
      memberIds,
      destination: destination?.name || destQuery.trim() || undefined,
      initialStop: destination
        ? {
            name: destination.name,
            ...(destination.countryCode
              ? { country: destination.countryCode.trim().toUpperCase() }
              : {}),
            location: {
              lat: destination.latitude,
              lng: destination.longitude,
              formattedAddress: destination.address || destination.name,
            },
            currency: destination.currency || baseCurrency,
          }
        : undefined,
    };

    try {
      setSubmitBlockedReason(null);
      const created = await createTripMutation.mutateAsync({
        template,
        data: payload,
      });
      const id = created._id || created.id;
      router.replace(id ? `/trips/${id}` : '/trips');
    } catch (err) {
      const status = (err as { status?: number; response?: { status?: number } })?.status
        ?? (err as { response?: { status?: number } })?.response?.status;
      const msg = err instanceof Error ? err.message : 'Unable to create trip.';
      if (status === 403 || status === 503) {
        setSubmitBlockedReason(
          msg || 'Trip creation is currently paused or temporarily unavailable. Your entered details have been kept—try re-checking availability.',
        );
        void refetchEntitlements();
      }
      showToast.fromError(err, 'Unable to Create Trip');
    }
  };

  const stepIndex = STEPS.findIndex((s) => s.key === step);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.back()}
            leftIcon={<AppIcon name="arrow-left" size={18} />}
          >
            Back
          </Button>
          <div>
            <Typography variant="h1" weight="bold" color="textPrimary">
              Plan New Trip
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Step {stepIndex + 1} of {STEPS.length}
            </Typography>
          </div>
        </div>

        <SegmentedTabs<WizardStep>
          tabs={STEPS.map((s) => ({ key: s.key, label: s.label, icon: s.icon }))}
          activeKey={step}
          onChange={setStep}
          size="sm"
        />
      </div>

      {(tripCreationPaused || tripsLimit.isReached || submitBlockedReason) && (
        <div
          role="alert"
          aria-label="Trip creation status"
          className="rounded-2xl border p-4 space-y-1.5"
          style={{
            borderColor: 'var(--token-semantic-colors-feedback-warning-border)',
            backgroundColor: 'var(--token-semantic-colors-feedback-warning-background)',
            color: 'var(--token-semantic-colors-feedback-warning-text)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <p className="text-sm font-bold">
                {tripCreationPaused
                  ? 'Trip Creation Currently Paused'
                  : tripsLimit.isReached
                    ? 'Active Trip Limit Reached'
                    : 'Unable to Create Trip'}
              </p>
              <p className="text-xs leading-relaxed">
                {submitBlockedReason ||
                  (tripCreationPaused
                    ? 'Creating new trips is temporarily paused by maintenance or plan access. Existing trips remain readable.'
                    : `Your current plan allows ${tripsLimit.total ?? 0} active trips. Archive a completed trip or upgrade your plan to create another.`)}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              loading={entitlementsFetching}
              onClick={() => {
                setSubmitBlockedReason(null);
                void refetchEntitlements();
              }}
            >
              Re-check availability
            </Button>
          </div>
        </div>
      )}

      {step === 'template' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {templateCards.map((tpl) => {
              const selected = template === tpl.key;
              return (
                <Card
                  key={tpl.key}
                  variant="outlined"
                  padding="lg"
                  interactive
                  onPress={() => {
                    setTemplate(tpl.key);
                    setDefaultSplitMethod(tpl.defaultSplitMethod);
                  }}
                  className="space-y-2.5"
                  style={
                    selected
                      ? {
                          borderColor:
                            'var(--token-semantic-colors-interaction-primary-default)',
                          backgroundColor:
                            'var(--token-semantic-colors-interaction-primary-soft)',
                        }
                      : undefined
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="inline-flex items-center justify-center rounded-xl p-2"
                      style={{
                        backgroundColor:
                          'var(--token-semantic-colors-surface-elevated)',
                        color:
                          'var(--token-semantic-colors-interaction-primary-default)',
                      }}
                    >
                      <AppIcon name={tpl.icon} size={18} />
                    </div>
                    {selected ? <Badge variant="verified" label="Selected" /> : null}
                  </div>
                  <Typography variant="subtitle" weight="bold" color="textPrimary">
                    {tpl.name}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    {tpl.description}
                  </Typography>
                </Card>
              );
            })}
          </div>

          <div className="flex justify-between gap-3 pt-2">
            <Button
              variant="ghost"
              disabled={wizardCreationDisabled}
              onClick={() => {
                setTemplate(undefined);
                setStep('details');
              }}
            >
              Start Blank
            </Button>
            <Button
              variant="primary"
              size="lg"
              disabled={wizardCreationDisabled}
              onClick={handleNext}
            >
              Continue to Details
            </Button>
          </div>
        </div>
      ) : null}

      {step === 'details' ? (
        <GlassCard padding="lg" className="space-y-5">
          <Input
            label="Trip Title"
            placeholder="e.g., Goa Beach Escape or Kyoto Autumn"
            value={title}
            onChangeText={setTitle}
            required
          />

          <Input
            label="Description (optional)"
            placeholder="Notes, group goal, or accommodation summary"
            value={description}
            onChangeText={setDescription}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Start Date"
              type="date"
              value={startDate}
              onChangeText={setStartDate}
              required
            />
            <Input
              label="End Date"
              type="date"
              value={endDate}
              onChangeText={setEndDate}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="trip-base-currency"
                className="text-sm font-semibold block"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                Base Currency
              </label>
              <select
                id="trip-base-currency"
                value={baseCurrency}
                onChange={(e) => setBaseCurrency(e.target.value)}
                className="w-full rounded-xl border px-3 py-2.5 text-sm"
                style={{
                  backgroundColor: 'var(--token-component-colors-input-background)',
                  borderColor: 'var(--token-component-colors-input-border)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                {SUPPORTED_CURRENCIES.map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {cur.flag ? `${cur.flag} ` : ''}
                    {cur.code} — {cur.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Input
                label={`Total Group Budget (${baseCurrency})`}
                type="number"
                min="0"
                placeholder="Optional"
                value={totalBudget}
                onChangeText={setTotalBudget}
              />
              <div className="flex flex-wrap gap-1.5">
                {quickBudgets.map((qb) => (
                  <Button
                    key={qb.label}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setTotalBudget(
                        String((Number(totalBudget) || 0) + qb.amount),
                      )
                    }
                  >
                    {qb.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Typography variant="caption" weight="semibold" color="textSecondary">
              Destination Pin (optional)
            </Typography>
            <div className="flex gap-2">
              <Input
                placeholder="Search city or destination..."
                value={destQuery}
                onChangeText={setDestQuery}
                leftIcon={<AppIcon name="map-pin" size={16} />}
              />
              <Button
                type="button"
                variant="secondary"
                loading={searchingPlace}
                onClick={() => void handleSearchDestination()}
              >
                Search
              </Button>
            </div>

            {placeResults.length > 0 ? (
              <div
                className="rounded-xl border divide-y"
                style={{ borderColor: 'var(--token-semantic-colors-border-default)' }}
              >
                {placeResults.slice(0, 4).map((p, idx) => {
                  const lat = p.latitude ?? p.lat ?? 0;
                  const lng = p.longitude ?? p.lng ?? 0;
                  const label = p.name || p.displayName || 'Destination';
                  return (
                    <button
                      key={`${label}-${idx}`}
                      type="button"
                      onClick={() => {
                        setDestination({
                          latitude: lat,
                          longitude: lng,
                          name: label,
                          city: p.city,
                          countryCode: p.countryCode,
                          currency: p.currency,
                          address: p.address,
                        });
                        setPlaceResults([]);
                      }}
                      className="w-full text-left px-3 py-2 text-sm cursor-pointer"
                    >
                      <Typography variant="bodySm" weight="semibold" color="textPrimary">
                        {label}
                      </Typography>
                      {p.address ? (
                        <Typography variant="caption" color="textSecondary">
                          {p.address}
                        </Typography>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : null}

            <LeafletMap
              height={220}
              markers={
                destination
                  ? [
                      {
                        id: 'dest',
                        latitude: destination.latitude,
                        longitude: destination.longitude,
                        name: destination.name,
                        emoji: '📍',
                        type: 'stop',
                      },
                    ]
                  : []
              }
              initialRegion={
                destination
                  ? {
                      latitude: destination.latitude,
                      longitude: destination.longitude,
                    }
                  : { latitude: 15.2993, longitude: 74.124 }
              }
              onMapPress={(coord) =>
                setDestination({
                  latitude: coord.latitude,
                  longitude: coord.longitude,
                  name: destQuery.trim() || 'Pinned Destination',
                })
              }
            />
          </div>

          <div className="space-y-2">
            <Typography variant="caption" weight="semibold" color="textSecondary">
              Cover Artwork
            </Typography>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {fallbackCoverImages.slice(0, 6).map((url: string) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setCoverImage(url)}
                  className="overflow-hidden rounded-xl border-2 cursor-pointer"
                  style={{
                    borderColor:
                      coverImage === url
                        ? 'var(--token-semantic-colors-interaction-primary-default)'
                        : 'transparent',
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt="Trip cover option"
                    className="h-14 w-full object-cover"
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <Typography variant="caption" weight="semibold" color="textSecondary">
              Default Split Rule
            </Typography>
            <SegmentedTabs<SplitMethod>
              tabs={[
                { key: 'equal', label: 'Equal' },
                { key: 'percentage', label: 'Percent' },
                { key: 'shares', label: 'Shares' },
                { key: 'exact', label: 'Exact' },
              ]}
              activeKey={defaultSplitMethod}
              onChange={setDefaultSplitMethod}
              size="sm"
            />
          </div>

          <div className="flex items-center justify-between gap-4 pt-1">
            <div>
              <Typography variant="bodySm" weight="semibold" color="textPrimary">
                Allow any member to log paid expenses
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Anyone on the trip can record upfront payments.
              </Typography>
            </div>
            <Switch
              checked={allowAnyPayer}
              onChange={setAllowAnyPayer}
              label="Allow any payer"
            />
          </div>

          <div className="flex justify-between gap-3 pt-2">
            <Button variant="outline" onClick={() => setStep('template')}>
              Back
            </Button>
            <Button variant="primary" size="lg" onClick={handleNext}>
              Add Crew
            </Button>
          </div>
        </GlassCard>
      ) : null}

      {step === 'members' ? (
        <GlassCard padding="lg" className="space-y-5">
          <Input
            label="Search users by name or email"
            placeholder="Search people to invite..."
            value={memberSearch}
            onChangeText={setMemberSearch}
            leftIcon={<AppIcon name="search" size={16} />}
          />

          {searchedUsers.length > 0 ? (
            <div className="space-y-2">
              <Typography variant="caption" weight="bold" color="textTertiary">
                SEARCH RESULTS
              </Typography>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {searchedUsers.map((u) => {
                  const uid = u._id || u.id || '';
                  const selected = memberIds.includes(uid);
                  return (
                    <Card
                      key={uid}
                      variant="outlined"
                      padding="sm"
                      interactive
                      onPress={() => uid && toggleMember(uid)}
                      className="flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          url={u.avatar || u.photoURL}
                          fallback={(u.displayName || u.name || '?').charAt(0)}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                            {u.displayName || u.name}
                          </Typography>
                          <Typography variant="caption" color="textSecondary" truncate>
                            {u.email || ''}
                          </Typography>
                        </div>
                      </div>
                      <Badge
                        variant={selected ? 'success' : 'neutral'}
                        label={selected ? 'Added' : 'Add'}
                      />
                    </Card>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="space-y-2">
            <Typography variant="caption" weight="bold" color="textTertiary">
              YOUR FRIENDS ({friends.length})
            </Typography>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {friends.map((friend) => {
                const uid = friend._id || friend.user?._id || friend.friend?._id || '';
                const selected = memberIds.includes(uid);
                return (
                  <Card
                    key={uid}
                    variant="outlined"
                    padding="sm"
                    interactive
                    onPress={() => uid && toggleMember(uid)}
                    className="flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        url={friend.photoURL || friend.avatar}
                        fallback={(friend.displayName || friend.name || '?').charAt(0)}
                        size="sm"
                      />
                      <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                        {friend.displayName || friend.name}
                      </Typography>
                    </div>
                    <Badge
                      variant={selected ? 'success' : 'neutral'}
                      label={selected ? 'Selected' : 'Invite'}
                    />
                  </Card>
                );
              })}
            </div>
          </div>

          <div className="flex justify-between gap-3 pt-2">
            <Button variant="outline" onClick={() => setStep('details')}>
              Back
            </Button>
            <Button variant="primary" size="lg" onClick={handleNext}>
              Review Trip ({memberIds.length} crew selected)
            </Button>
          </div>
        </GlassCard>
      ) : null}

      {step === 'review' ? (
        <GlassCard padding="lg" className="space-y-5">
          <Typography variant="h3" weight="bold" color="textPrimary">
            Ready to Launch
          </Typography>

          <div
            className="rounded-xl border divide-y"
            style={{ borderColor: 'var(--token-semantic-colors-border-default)' }}
          >
            <div className="flex justify-between p-3.5 text-sm">
              <Typography variant="caption" color="textSecondary">Trip Name</Typography>
              <Typography variant="bodySm" weight="bold" color="textPrimary">{title || 'Untitled Trip'}</Typography>
            </div>
            <div className="flex justify-between p-3.5 text-sm">
              <Typography variant="caption" color="textSecondary">Dates</Typography>
              <Typography variant="bodySm" weight="semibold" color="textPrimary">
                {formatDateRange(startDate, endDate)}
              </Typography>
            </div>
            <div className="flex justify-between p-3.5 text-sm">
              <Typography variant="caption" color="textSecondary">Currency &amp; Split</Typography>
              <Typography variant="bodySm" weight="semibold" color="textPrimary">
                {baseCurrency} · {defaultSplitMethod}
              </Typography>
            </div>
            <div className="flex justify-between p-3.5 text-sm">
              <Typography variant="caption" color="textSecondary">Crew Invited</Typography>
              <Typography variant="bodySm" weight="semibold" color="textPrimary">
                You + {memberIds.length} friend{memberIds.length === 1 ? '' : 's'}
              </Typography>
            </div>
          </div>

          <div className="flex justify-between gap-3 pt-2">
            <Button variant="outline" onClick={() => setStep('members')}>
              Back
            </Button>
            <Button
              variant="primary"
              size="lg"
              disabled={wizardCreationDisabled}
              loading={createTripMutation.isPending}
              onClick={() => void handleSubmit()}
              leftIcon={<AppIcon name="check-circle" size={18} />}
            >
              Create Trip
            </Button>
          </div>
        </GlassCard>
      ) : null}
    </div>
  );
}
