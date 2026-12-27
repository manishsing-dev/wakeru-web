'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { locationApi } from '@/api/location';
import { LeafletMap } from '@/components/map/LeafletMap';
import {
  buildStopCountryPayload,
  COUNTRY_CURRENCY_MAP,
  POPULAR_COUNTRY_CODES,
  resolveCountryCode,
  resolveCountryName,
  SUPPORTED_CURRENCIES,
} from '@/constants/countries';
import { useEntitlements } from '@/hooks/useEntitlements';
import { useLocationService, useSupportedCountries } from '@/hooks/useLocationService';
import { useAddStop, useTrip, useUpdateStop } from '@/hooks/useTrips';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { IStop } from '@/types/trip.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { formatCurrency } from '@/lib/formatters';
import { Input } from '@/design-system/components/Input';
import { Typography } from '@/design-system/components/Typography';
import { initialStopRate, parseStopRate, isStopCurrency, STOP_RATE_HELP, STOP_RATE_MIN } from './stopExchangeRate';
import { isStopQuotaReached } from './stopQuota';

interface PlaceSearchResult {
  name?: string;
  displayName?: string;
  address?: string;
  countryCode?: string;
  currency?: string;
  lat?: number;
  lng?: number;
  latitude?: number;
  longitude?: number;
}

const STOP_EMOJIS = ['📍', '🏖️', '🏔️', '🏙️', '🍜', '🏯', '🌋', '🏕️', '🏝️', '🚆'];

const TOKEN_SELECT_STYLE: React.CSSProperties = {
  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
  borderRadius: 'var(--token-semantic-radii-control)',
  backgroundColor: 'var(--token-component-colors-input-background)',
  borderColor: 'var(--token-component-colors-input-border)',
  color: 'var(--token-component-colors-input-text)',
  fontSize: 'var(--token-semantic-typography-body-size)',
  outlineColor: 'var(--token-component-colors-input-focus)',
};

export function StopFormClient({
  tripId,
  mode,
}: {
  tripId: string;
  mode: 'add' | 'edit';
}) {
  const searchParams = useSearchParams();
  const stopId = searchParams.get('stopId') || '';

  const { data: trip, isLoading, isError, refetch } = useTrip(tripId);
  const existingStop: IStop | undefined = useMemo(
    () =>
      mode === 'edit' && stopId
        ? trip?.stops?.find((s) => (s._id || s.id) === stopId)
        : undefined,
    [mode, stopId, trip],
  );

  const formKey = existingStop
    ? `${existingStop._id}-${existingStop.name}-${existingStop.currency}`
    : `${tripId}-${mode}`;

  if (isLoading && !trip) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <Skeleton height={52} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <Skeleton height={420} />
          </div>
          <div className="lg:col-span-5">
            <Skeleton height={420} />
          </div>
        </div>
      </div>
    );
  }

  if (isError || !trip || (trip._id || trip.id) !== tripId || !isStopCurrency(trip.baseCurrency) || (mode === 'edit' && !existingStop)) {
    return <RetryErrorState title="Destination details unavailable" message="The trip currency or destination could not be confirmed. Retry before saving." onRetry={() => void refetch()}/>;
  }

  return (
    <StopFormInner
      key={formKey}
      tripId={tripId}
      mode={mode}
      stopId={stopId}
      baseCurrency={trip.baseCurrency}
      existingStop={existingStop}
      stopsCount={trip?.stops?.length ?? 0}
    />
  );
}

function StopFormInner({
  tripId,
  mode,
  stopId,
  baseCurrency,
  existingStop,
  stopsCount,
}: {
  tripId: string;
  mode: 'add' | 'edit';
  stopId: string;
  baseCurrency: string;
  existingStop?: IStop;
  stopsCount: number;
}) {
  const router = useRouter();
  const currencySelectId = useId();
  const countriesListId = useId();
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const addStop = useAddStop();
  const updateStop = useUpdateStop();
  const { getLimitStatus, entitlements, isLoading: entitlementLoading, isError: entitlementError } = useEntitlements();
  const stopsLimit = getLimitStatus('stopsPerTrip');
  const quotaKnown = Boolean(entitlements) && !entitlementError;
  const quotaReached = isStopQuotaReached(mode, stopsCount, stopsLimit.total, quotaKnown);

  const [name, setName] = useState(existingStop?.name || '');
  const [city, setCity] = useState(existingStop?.city || existingStop?.name || '');
  const [emoji, setEmoji] = useState(existingStop?.emoji || '📍');
  const initialIsoCode =
    resolveCountryCode(existingStop?.countryCode) ||
    resolveCountryCode(existingStop?.country) ||
    '';
  const initialCountryName =
    resolveCountryName(existingStop?.country, initialIsoCode) || '';
  const [country, setCountry] = useState(initialCountryName);
  const [countryCode, setCountryCode] = useState(initialIsoCode);
  const [currency, setCurrency] = useState(existingStop?.currency || baseCurrency);
  const [exchangeRate, setExchangeRate] = useState(
    initialStopRate(existingStop?.currency || baseCurrency, baseCurrency, existingStop?.currentExchangeRate),
  );
  const currencyRef = useRef(currency);
  const countryCodeRef = useRef(initialIsoCode);
  const currencyIntent = useRef(0);
  const [currencyConfirmationNeeded,setCurrencyConfirmationNeeded] = useState(false);
  const [currencyLookupPending,setCurrencyLookupPending] = useState(false);
  const chooseCurrency = (nextCurrency: string) => {
    currencyIntent.current++;
    setCurrencyLookupPending(false);
    setCurrencyConfirmationNeeded(false);
    if (currencyRef.current === nextCurrency) return;
    currencyRef.current = nextCurrency;
    setCurrency(nextCurrency);
    setExchangeRate(initialStopRate(nextCurrency, baseCurrency));
  };
  const setCountrySelection = (code:string) => {
    countryCodeRef.current=code;
    setCountryCode(code);
  };
  const [budget, setBudget] = useState(
    existingStop?.budget ? String(existingStop.budget) : '',
  );
  const [startDate, setStartDate] = useState(
    existingStop?.startDate ? existingStop.startDate.split('T')[0] : '',
  );
  const [endDate, setEndDate] = useState(
    existingStop?.endDate ? existingStop.endDate.split('T')[0] : '',
  );
  const [notes, setNotes] = useState(existingStop?.notes || '');
  const [lat, setLat] = useState<number>(existingStop?.location?.lat ?? 15.2993);
  const [lng, setLng] = useState<number>(existingStop?.location?.lng ?? 74.124);
  const [hasPin, setHasPin] = useState<boolean>(
    Boolean(
      typeof existingStop?.location?.lat === 'number' &&
        typeof existingStop?.location?.lng === 'number',
    ),
  );
  const [address, setAddress] = useState(
    existingStop?.location?.formattedAddress || '',
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<PlaceSearchResult[]>([]);
  const [inspectingPin, setInspectingPin] = useState(false);
  const [nearbyStopsWarning, setNearbyStopsWarning] = useState<string | null>(null);
  const [suggestedPlaceNote, setSuggestedPlaceNote] = useState<string | null>(null);

  const initialSnapshot = useMemo(
    () => ({
      name: existingStop?.name || '',
      city: existingStop?.city || existingStop?.name || '',
      emoji: existingStop?.emoji || '📍',
      country: initialCountryName,
      countryCode: initialIsoCode,
      currency: existingStop?.currency || baseCurrency,
      exchangeRate: initialStopRate(existingStop?.currency || baseCurrency, baseCurrency, existingStop?.currentExchangeRate),
      budget: existingStop?.budget ? String(existingStop.budget) : '',
      startDate: existingStop?.startDate ? existingStop.startDate.split('T')[0] : '',
      endDate: existingStop?.endDate ? existingStop.endDate.split('T')[0] : '',
      notes: existingStop?.notes || '',
      hasPin: Boolean(
        typeof existingStop?.location?.lat === 'number' &&
          typeof existingStop?.location?.lng === 'number',
      ),
      lat: existingStop?.location?.lat ?? 15.2993,
      lng: existingStop?.location?.lng ?? 74.124,
      address: existingStop?.location?.formattedAddress || '',
    }),
    [baseCurrency, existingStop, initialCountryName, initialIsoCode],
  );

  const isDirty =
    name !== initialSnapshot.name ||
    city !== initialSnapshot.city ||
    emoji !== initialSnapshot.emoji ||
    country !== initialSnapshot.country ||
    countryCode !== initialSnapshot.countryCode ||
    currency !== initialSnapshot.currency ||
    exchangeRate !== initialSnapshot.exchangeRate ||
    budget !== initialSnapshot.budget ||
    startDate !== initialSnapshot.startDate ||
    endDate !== initialSnapshot.endDate ||
    notes !== initialSnapshot.notes ||
    hasPin !== initialSnapshot.hasPin ||
    (hasPin && (lat !== initialSnapshot.lat || lng !== initialSnapshot.lng)) ||
    address !== initialSnapshot.address;

  const isBusy = addStop.isPending || updateStop.isPending;

  useEffect(() => {
    if (!isDirty || isBusy) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isBusy, isDirty]);

  const handleRequestLeave = () => {
    if (!isDirty || isBusy) {
      router.back();
      return;
    }
    showConfirmDialog({
      title: 'Discard unsaved destination?',
      message:
        'Your unsaved destination details (name, country, budget, or map pin) will be lost if you go back.',
      cancelLabel: 'Keep editing',
      confirmLabel: 'Discard changes',
      destructive: true,
      onConfirm: () => router.back(),
    });
  };

  const { data: supportedCountries = [] } = useSupportedCountries();
  const { checkNearbyStops, suggestStop, getCurrencyInfo } = useLocationService();
  // Known country presets establish the denomination, never an FX quote. For
  // countries outside the local catalog, only the newest lookup may affect a draft.
  const resolveCountryCurrency = async (code: string) => {
    const known = COUNTRY_CURRENCY_MAP[code]?.currency;
    if (known && SUPPORTED_CURRENCIES.some(item=>item.code===known)) {
      chooseCurrency(known);
      return;
    }
    const intent = ++currencyIntent.current;
    setCurrencyConfirmationNeeded(true);
    setCurrencyLookupPending(true);
    const response = await getCurrencyInfo(code).catch(()=>null);
    if (intent !== currencyIntent.current || countryCodeRef.current !== code) return;
    const resolved = String(response?.currency || response?.code || '').trim().toUpperCase();
    if (SUPPORTED_CURRENCIES.some(item=>item.code===resolved)) chooseCurrency(resolved);
    else setCurrencyLookupPending(false);
  };
  const parsedRate = parseStopRate(currency,baseCurrency,exchangeRate);
  const enteredBudget = budget.trim() ? Number(budget) : null;
  const convertedBudget = !currencyConfirmationNeeded && parsedRate!==null && enteredBudget!==null && Number.isFinite(enteredBudget) && enteredBudget>0 && Number.isFinite(enteredBudget*parsedRate)
    ? enteredBudget*parsedRate : null;

  // Dismiss search results on outside click or Escape
  useEffect(() => {
    if (searchResults.length === 0) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchResults([]);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSearchResults([]);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [searchResults.length]);

  const inspectCoordinates = async (targetLat: number, targetLng: number) => {
    const pinIntent = currencyIntent.current;
    setInspectingPin(true);
    setNearbyStopsWarning(null);
    setSuggestedPlaceNote(null);

    try {
      const [nearby, suggestion] = await Promise.all([
        checkNearbyStops(tripId, targetLat, targetLng).catch(() => null),
        suggestStop(tripId, targetLat, targetLng).catch(() => null),
      ]);

      if (Array.isArray(nearby) && nearby.length > 0) {
        const existingNames = nearby
          .map((n) => String(n.name || n.displayName || '').trim())
          .filter(Boolean)
          .slice(0, 3);
        if (existingNames.length > 0) {
          setNearbyStopsWarning(
            `Existing trip stop nearby: ${existingNames.join(', ')}`,
          );
        }
      }

      if (suggestion && typeof suggestion === 'object') {
        const rec = suggestion as Record<string, unknown>;
        const suggestedCity = String(rec.city || rec.name || rec.suggestedName || '').trim();
        const suggestedCountry = String(rec.country || '').trim();
        const suggestedCode =
          resolveCountryCode(
            String(rec.countryCode || ''),
            supportedCountries,
          ) ||
          resolveCountryCode(suggestedCountry, supportedCountries) ||
          '';
        const suggestedDisplay =
          resolveCountryName(suggestedCountry, suggestedCode, supportedCountries) ||
          '';

        if (suggestedCity || suggestedDisplay) {
          setSuggestedPlaceNote(
            `Suggested destination: ${[suggestedCity, suggestedDisplay].filter(Boolean).join(', ')}`,
          );
        }
        if (suggestedCity) {
          setName((prev) => (prev.trim() ? prev : suggestedCity));
          setCity((prev) => (prev.trim() ? prev : suggestedCity));
        }
        if (suggestedCode && !countryCodeRef.current && pinIntent === currencyIntent.current && pinIntent===0) {
          if (suggestedDisplay) setCountry((prev) => (prev.trim() ? prev : suggestedDisplay));
          setCountrySelection(suggestedCode);
          await resolveCountryCurrency(suggestedCode);
        }
      }
    } finally {
      setInspectingPin(false);
    }
  };

  const handleCountrySelect = async (nextCountryName: string) => {
    setCountry(nextCountryName);
    const matchedCode = resolveCountryCode(nextCountryName, supportedCountries) || '';
    currencyIntent.current++;
    setCurrencyLookupPending(false);
    setCountrySelection(matchedCode);
    if (!matchedCode) return;
    const matchedDisplay = resolveCountryName(nextCountryName, matchedCode, supportedCountries);
    if (
      matchedDisplay &&
      nextCountryName.trim().toUpperCase() === matchedCode
    ) {
      setCountry(matchedDisplay);
    }
    await resolveCountryCurrency(matchedCode);
  };

  const handlePlaceSearch = async () => {
    const q = searchQuery.trim();
    if (!q || searching) return;
    setSearching(true);
    try {
      const res = await locationApi.searchLocations(q);
      const list = Array.isArray(res.data) ? (res.data as PlaceSearchResult[]) : [];
      setSearchResults(list);
      if (list.length === 0) {
        showToast.info('No Places Found', 'Try a broader city or landmark name.');
      }
    } catch {
      setSearchResults([]);
      showToast.warning('Search Unavailable', 'Enter destination details manually, or place a pin if the map is available.');
    } finally {
      setSearching(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;

    if (!name.trim()) {
      showToast.warning('Stop Name Required', 'Enter a destination name.');
      return;
    }

    if (startDate && endDate && endDate < startDate) {
      showToast.warning(
        'Invalid Dates',
        'Departure date cannot be earlier than arrival date.',
      );
      return;
    }

    if (quotaReached) {
      showToast.warning(
        'Stop Limit Reached',
        'This trip has reached its current plan limit. Review your plan or return to the trip.',
      );
      return;
    }

    const { isoCode, error: countryError } = buildStopCountryPayload(
      country,
      countryCode,
      supportedCountries,
    );
    if (countryError) {
      showToast.warning('Invalid Country', countryError);
      return;
    }

    const numericBudget = budget.trim() ? Number(budget) : undefined;
    const numericRate = parseStopRate(currency, baseCurrency, exchangeRate);
    if (currencyConfirmationNeeded || numericRate === null) {
      showToast.warning('Exchange Rate Required', currencyConfirmationNeeded ? 'Confirm the local currency before saving.' : STOP_RATE_HELP);
      return;
    }

    const savedNotes = [!hasPin && address.trim() ? `Manual address: ${address.trim()}` : '', notes.trim()].filter(Boolean).join('\n');
    const payload: Record<string, unknown> = {
      name: name.trim(),
      city: city.trim() || name.trim(),
      emoji,
      country: isoCode || undefined,
      currency,
      currentExchangeRate: numericRate,
      budget:
        numericBudget && Number.isFinite(numericBudget) && numericBudget > 0
          ? numericBudget
          : undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      notes: savedNotes || undefined,
      ...(hasPin
        ? {
            location: {
              lat,
              lng,
              formattedAddress: address.trim() || name.trim(),
            },
          }
        : {}),
    };

    try {
      if (mode === 'edit' && stopId) {
        await updateStop.mutateAsync({ tripId, stopId, data: payload });
      } else {
        await addStop.mutateAsync({ tripId, data: payload });
      }
      router.replace(`/trips/${tripId}`);
    } catch (err) {
      showToast.fromError(
        err,
        mode === 'edit' ? 'Failed to Update Stop' : 'Failed to Add Stop',
      );
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRequestLeave}
            leftIcon={<AppIcon name="arrow-left" size={16} />}
          >
            Back
          </Button>
          <div className="min-w-0">
            <Typography variant="h2" weight="bold" color="textPrimary" truncate>
              {mode === 'edit' ? 'Edit Destination Stop' : 'Add Destination Stop'}
            </Typography>
            <Typography variant="caption" color="textSecondary" truncate>
              Pin a city, hotel hub, or leg with local currency conversion.
            </Typography>
          </div>
        </div>

        {mode === 'add' && quotaKnown && stopsLimit.total !== null ? (
          <Badge variant="neutral" size="sm">
            {stopsCount} / {stopsLimit.total} stops used
          </Badge>
        ) : null}
      </div>

      {mode === 'add' && entitlementLoading && !entitlements ? (
        <Card variant="outlined" padding="md">
          <Typography variant="body" role="status">Checking your destination limit…</Typography>
        </Card>
      ) : quotaReached ? (
        <Card variant="outlined" padding="md" className="space-y-3">
          <Typography variant="subtitle" weight="bold">Destination stop limit reached</Typography>
          <Typography variant="bodySm" color="textSecondary">
            This trip uses {stopsCount} of {stopsLimit.total} stops on your current plan.
            You can return to your trip or review available plans. Nothing has been submitted.
          </Typography>
          {isDirty ? (
            <Typography variant="caption" color="textSecondary">Your unsubmitted details are still here while you remain on this page.</Typography>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={handleRequestLeave}>Back</Button>
            <Button type="button" variant="primary" onClick={() => {
              if (!isDirty) {
                router.push('/plans');
                return;
              }
              showConfirmDialog({
                title: 'Leave unsaved destination?',
                message: 'Your unsubmitted destination details will be lost if you leave to review plans.',
                cancelLabel: 'Stay here',
                confirmLabel: 'Review plans',
                onConfirm: () => router.push('/plans'),
              });
            }}>Review plans</Button>
          </div>
        </Card>
      ) : (
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          {/* Left Column: Destination, Currency & Schedule */}
          <Card variant="outlined" padding="md" className="space-y-5 lg:col-span-7">
            <div className="space-y-2">
              <Typography variant="caption" weight="semibold" color="textSecondary">
                Stop Icon
              </Typography>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Stop icon">
                {STOP_EMOJIS.map((item) => {
                  const selected = emoji === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={selected}
                      aria-label={`Select icon ${item}`}
                      onClick={() => setEmoji(item)}
                      className="inline-flex h-10 w-10 cursor-pointer items-center justify-center border text-lg transition-colors hover:bg-surface-muted"
                      style={{
                        borderRadius: 'var(--token-semantic-radii-control)',
                        borderColor: selected
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-border-default)',
                        backgroundColor: selected
                          ? 'var(--token-semantic-colors-interaction-primary-soft)'
                          : 'var(--token-semantic-colors-surface-raised)',
                      }}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Destination Name"
                placeholder="e.g., Panaji, North Goa"
                value={name}
                onChangeText={setName}
                required
              />
              <Input
                label="City"
                placeholder="e.g., Panaji"
                value={city}
                onChangeText={setCity}
              />
            </div>

            <div className="space-y-2">
              <Typography variant="caption" weight="semibold" color="textSecondary">
                Quick Country Preset
              </Typography>
              <div className="flex flex-wrap gap-1.5">
                {POPULAR_COUNTRY_CODES.slice(0, 10).map((code) => {
                  const c = COUNTRY_CURRENCY_MAP[code];
                  if (!c) return null;
                  const active = country === c.name || countryCode === code;
                  return (
                    <Button
                      key={code}
                      type="button"
                      variant={active ? 'primary' : 'outline'}
                      size="sm"
                      onClick={() => {
                        setCountry(c.name);
                        setCountrySelection(code);
                        chooseCurrency(c.currency);
                      }}
                    >
                      {c.emoji} {c.name}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1">
                <Input
                  label="Country"
                  placeholder="India"
                  list={countriesListId}
                  value={country}
                  onChangeText={(val) => {
                    void handleCountrySelect(val);
                  }}
                />
                <datalist id={countriesListId}>
                  {supportedCountries.map((c, idx) => {
                    const label = String(c.name || c.country || c.code || '');
                    return label ? <option key={`${label}-${idx}`} value={label} /> : null;
                  })}
                </datalist>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor={currencySelectId}
                  className="block font-semibold"
                  style={{
                    fontSize: 'var(--token-semantic-typography-caption-size)',
                    color: 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  Local Currency
                </label>
                <select
                  id={currencySelectId}
                  value={currency}
                  onChange={(e) => chooseCurrency(e.target.value)}
                  className="w-full border px-3 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                  style={TOKEN_SELECT_STYLE}
                >
                  {SUPPORTED_CURRENCIES.map((cur) => (
                    <option key={cur.code} value={cur.code}>
                      {cur.code} ({cur.symbol.trim()})
                    </option>
                  ))}
                </select>
              </div>

              <Input
                label={`1 ${currency} → ${baseCurrency}`}
                type="number"
                step="any"
                min={STOP_RATE_MIN}
                disabled={currency === baseCurrency}
                required={currency !== baseCurrency}
                error={currency !== baseCurrency && parsedRate === null ? STOP_RATE_HELP : undefined}
                value={exchangeRate}
                onChangeText={setExchangeRate}
              />
            </div>
            {currencyConfirmationNeeded && <div role="status" className="space-y-2 text-xs">
              <p>{currencyLookupPending ? 'Checking destination currency…' : 'Destination currency could not be confirmed. Select or confirm the correct local currency manually.'}</p>
              <Button type="button" size="sm" variant="outline" onClick={()=>chooseCurrency(currency)}>Confirm {currency} as local currency</Button>
            </div>}
            {currency !== baseCurrency && <p className="text-xs">Manual local-to-base rate. Enter the rate from your own verified source; this is not a live FX quote.</p>}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Input
                label={`Budget (${currency})`}
                type="number"
                min="0"
                placeholder="Optional"
                value={budget}
                onChangeText={setBudget}
              />
              <Input
                label="Arrival Date"
                type="date"
                value={startDate}
                onChangeText={setStartDate}
              />
              <Input
                label="Departure Date"
                type="date"
                min={startDate || undefined}
                value={endDate}
                onChangeText={setEndDate}
              />
            </div>

            {currency !== baseCurrency && enteredBudget!==null && enteredBudget>0 && (
              <p role="status" className="text-xs font-semibold tabular-nums">{convertedBudget!==null
                ? `Estimated budget equivalent at entered rate: ${baseCurrency} ${formatCurrency(convertedBudget,baseCurrency)}`
                : 'Budget equivalent unavailable until the local currency and positive conversion rate are confirmed.'}</p>
            )}

            <Input
              label="Notes (optional)"
              placeholder="Check-in info, neighbourhood notes, transit reminders..."
              value={notes}
              onChangeText={setNotes}
            />
          </Card>

          {/* Right Column: Interactive Map Pin & Address */}
          <Card variant="outlined" padding="md" className="space-y-4 lg:sticky lg:top-4 lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Typography variant="subtitle" weight="bold" color="textPrimary">
                  Map Pin &amp; Address
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Search a place or click directly on the map. A map pin is optional.
                </Typography>
              </div>
              {hasPin ? (
                <div className="flex items-center gap-1.5">
                  <Badge variant="success" size="sm">
                    {lat.toFixed(3)}, {lng.toFixed(3)}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => {
                      setHasPin(false);
                      setNearbyStopsWarning(null);
                      setSuggestedPlaceNote(null);
                    }}
                    className="cursor-pointer text-xs font-medium hover:underline"
                    style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                  >
                    Clear
                  </button>
                </div>
              ) : null}
            </div>

            <div ref={searchBoxRef} className="relative space-y-2">
              <div
                className="flex gap-2"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handlePlaceSearch();
                  }
                }}
              >
                <div className="min-w-0 flex-1">
                  <Input
                    placeholder="Search city or landmark..."
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    leftIcon={<AppIcon name="search" size={15} />}
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  isLoading={searching}
                  onClick={() => void handlePlaceSearch()}
                >
                  Locate
                </Button>
              </div>

              {searchResults.length > 0 ? (
                <div
                  role="listbox"
                  aria-label="Place search results"
                  className="overflow-hidden border"
                  style={{
                    borderRadius: 'var(--token-semantic-radii-control)',
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                    boxShadow: 'var(--token-semantic-shadows-raised)',
                  }}
                >
                  {searchResults.slice(0, 5).map((item, idx) => {
                    const pLat = item.latitude ?? item.lat ?? 0;
                    const pLng = item.longitude ?? item.lng ?? 0;
                    const label = item.name || item.displayName || 'Location';
                    return (
                      <button
                        key={`${label}-${idx}`}
                        type="button"
                        onClick={() => {
                          setLat(pLat);
                          setLng(pLng);
                          setHasPin(true);
                          setName((prev) => (prev.trim() ? prev : label));
                          setAddress(item.address || label);
                          if (item.currency) chooseCurrency(item.currency);
                          if (item.countryCode) {
                            const normalizedCode = item.countryCode.trim().toUpperCase();
                            setCountrySelection(normalizedCode);
                            setCountry(
                              resolveCountryName(undefined, normalizedCode, supportedCountries) ||
                                normalizedCode,
                            );
                            void resolveCountryCurrency(normalizedCode);
                          }
                          void inspectCoordinates(pLat, pLng);
                          setSearchResults([]);
                        }}
                        className="flex w-full cursor-pointer items-start gap-2 px-3 py-2.5 text-left transition-colors hover:bg-surface-muted"
                        style={
                          idx > 0
                            ? { borderTop: '1px solid var(--token-semantic-colors-border-subtle)' }
                            : undefined
                        }
                      >
                        <AppIcon
                          name="map-pin"
                          size={14}
                          color="var(--token-semantic-colors-interaction-primary-default)"
                          className="mt-0.5 shrink-0"
                        />
                        <div className="min-w-0">
                          <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                            {label}
                          </Typography>
                          {item.address ? (
                            <Typography variant="caption" color="textSecondary" truncate>
                              {item.address}
                            </Typography>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <LeafletMap
              height={260}
              initialRegion={{ latitude: lat, longitude: lng }}
              markers={
                hasPin
                  ? [
                      {
                        id: 'stop-pin',
                        latitude: lat,
                        longitude: lng,
                        name: name || 'Selected Stop',
                        emoji,
                        type: 'stop',
                      },
                    ]
                  : []
              }
              onMapPress={(coord) => {
                setLat(coord.latitude);
                setLng(coord.longitude);
                setHasPin(true);
                void inspectCoordinates(coord.latitude, coord.longitude);
              }}
            />

            {inspectingPin ? (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-2 text-xs font-medium"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                <span>Checking nearby stops and destination details…</span>
              </div>
            ) : null}

            {nearbyStopsWarning ? (
              <div
                role="status"
                className="flex items-start gap-2 border px-3 py-2 text-xs font-medium"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  backgroundColor: 'var(--token-semantic-colors-feedback-warning-background)',
                  borderColor: 'var(--token-semantic-colors-feedback-warning-border)',
                  color: 'var(--token-semantic-colors-feedback-warning-text)',
                }}
              >
                <AppIcon name="alert-triangle" size={14} className="mt-0.5 shrink-0" />
                <span>{nearbyStopsWarning}</span>
              </div>
            ) : null}

            {suggestedPlaceNote ? (
              <div
                role="status"
                className="flex items-start gap-2 border px-3 py-2 text-xs font-medium"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  backgroundColor: 'var(--token-semantic-colors-feedback-info-background)',
                  borderColor: 'var(--token-semantic-colors-feedback-info-border)',
                  color: 'var(--token-semantic-colors-feedback-info-text)',
                }}
              >
                <AppIcon name="info" size={14} className="mt-0.5 shrink-0" />
                <span>{suggestedPlaceNote}</span>
              </div>
            ) : null}

            <Input
              label="Formatted Address"
              placeholder="Enter an address"
              value={address}
              onChangeText={setAddress}
            />
            {!hasPin ? <p className="text-xs" role="status">Without a pin, the address is saved in Notes. No map coordinates are assigned.</p> : null}
          </Card>
        </div>

        {/* Footer Action Bar */}
        <Card variant="outlined" padding="sm">
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              onClick={handleRequestLeave}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isBusy}
              disabled={currencyConfirmationNeeded || parsedRate===null || quotaReached}
              leftIcon={<AppIcon name="check" size={15} />}
              className="w-full sm:w-auto"
            >
              {mode === 'edit' ? 'Save Stop Changes' : 'Add Stop to Trip'}
            </Button>
          </div>
        </Card>
      </form>
      )}
    </div>
  );
}

// 'use client';

// import React, { useMemo, useState } from 'react';
// import { useRouter, useSearchParams } from 'next/navigation';
// import { locationApi } from '@/api/location';
// import { LeafletMap } from '@/components/map/LeafletMap';
// import {
//   COUNTRY_CURRENCY_MAP,
//   POPULAR_COUNTRY_CODES,
//   SUPPORTED_CURRENCIES,
// } from '@/constants/countries';
// import { useEntitlements } from '@/hooks/useEntitlements';
// import { useLocationService, useSupportedCountries } from '@/hooks/useLocationService';
// import { useAddStop, useTrip, useUpdateStop } from '@/hooks/useTrips';
// import { showToast } from '@/stores/toast.store';
// import type { IStop } from '@/types/trip.types';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import { Skeleton } from '@/design-system/components/Feedback';
// import { GlassCard } from '@/design-system/components/GlassCard';
// import { Input } from '@/design-system/components/Input';
// import { Typography } from '@/design-system/components/Typography';


// interface PlaceSearchResult {
//   name?: string;
//   displayName?: string;
//   address?: string;
//   countryCode?: string;
//   currency?: string;
//   lat?: number;
//   lng?: number;
//   latitude?: number;
//   longitude?: number;
// }

// const STOP_EMOJIS = ['📍', '🏖️', '🏔️', '🏙️', '🍜', '🏯', '🌋', '🏕️', '🏝️', '🚆'];

// export function StopFormClient({
//   tripId,
//   mode,
// }: {
//   tripId: string;
//   mode: 'add' | 'edit';
// }) {
//   const searchParams = useSearchParams();
//   const stopId = searchParams.get('stopId') || '';

//   const { data: trip, isLoading } = useTrip(tripId);
//   const existingStop: IStop | undefined = useMemo(
//     () =>
//       mode === 'edit' && stopId
//         ? trip?.stops?.find((s) => (s._id || s.id) === stopId)
//         : undefined,
//     [mode, stopId, trip],
//   );

//   const formKey = existingStop
//     ? `${existingStop._id}-${existingStop.name}-${existingStop.currency}`
//     : `${tripId}-${mode}`;

//   if (isLoading && !trip) {
//     return (
//       <div className="max-w-3xl mx-auto space-y-4">
//         <Skeleton height={48} />
//         <Skeleton height={380} />
//       </div>
//     );
//   }

//   return (
//     <StopFormInner
//       key={formKey}
//       tripId={tripId}
//       mode={mode}
//       stopId={stopId}
//       baseCurrency={trip?.baseCurrency || 'INR'}
//       existingStop={existingStop}
//       stopsCount={trip?.stops?.length ?? 0}
//     />
//   );
// }

// function StopFormInner({
//   tripId,
//   mode,
//   stopId,
//   baseCurrency,
//   existingStop,
//   stopsCount,
// }: {
//   tripId: string;
//   mode: 'add' | 'edit';
//   stopId: string;
//   baseCurrency: string;
//   existingStop?: IStop;
//   stopsCount: number;
// }) {
//   const router = useRouter();
//   const addStop = useAddStop();
//   const updateStop = useUpdateStop();
//   const { getLimitStatus } = useEntitlements();
//   const stopsLimit = getLimitStatus('stopsPerTrip');

//   const [name, setName] = useState(existingStop?.name || '');
//   const [city, setCity] = useState(existingStop?.city || existingStop?.name || '');
//   const [emoji, setEmoji] = useState(existingStop?.emoji || '📍');
//   const [country, setCountry] = useState(existingStop?.country || '');
//   const [countryCode, setCountryCode] = useState(existingStop?.countryCode || '');
//   const [currency, setCurrency] = useState(
//     existingStop?.currency || baseCurrency,
//   );
//   const [exchangeRate, setExchangeRate] = useState(
//     existingStop?.currentExchangeRate
//       ? String(existingStop.currentExchangeRate)
//       : '1',
//   );
//   const [budget, setBudget] = useState(
//     existingStop?.budget ? String(existingStop.budget) : '',
//   );
//   const [startDate, setStartDate] = useState(
//     existingStop?.startDate ? existingStop.startDate.split('T')[0] : '',
//   );
//   const [endDate, setEndDate] = useState(
//     existingStop?.endDate ? existingStop.endDate.split('T')[0] : '',
//   );
//   const [notes, setNotes] = useState(existingStop?.notes || '');
//   const [lat, setLat] = useState<number>(existingStop?.location?.lat ?? 15.2993);
//   const [lng, setLng] = useState<number>(existingStop?.location?.lng ?? 74.124);
//   const [hasPin, setHasPin] = useState<boolean>(
//     Boolean(
//       typeof existingStop?.location?.lat === 'number' &&
//         typeof existingStop?.location?.lng === 'number',
//     ),
//   );
//   const [address, setAddress] = useState(
//     existingStop?.location?.formattedAddress || '',
//   );

//   const [searchQuery, setSearchQuery] = useState('');
//   const [searching, setSearching] = useState(false);
//   const [searchResults, setSearchResults] = useState<PlaceSearchResult[]>([]);
//   const [nearbyStopsWarning, setNearbyStopsWarning] = useState<string | null>(null);
//   const [suggestedPlaceNote, setSuggestedPlaceNote] = useState<string | null>(null);

//   const { data: supportedCountries = [] } = useSupportedCountries();
//   const { checkNearbyStops, suggestStop, getCurrencyInfo } = useLocationService();

//   const inspectCoordinates = async (targetLat: number, targetLng: number) => {
//     setNearbyStopsWarning(null);
//     setSuggestedPlaceNote(null);
//     const [nearby, suggestion] = await Promise.all([
//       checkNearbyStops(tripId, targetLat, targetLng).catch(() => null),
//       suggestStop(tripId, targetLat, targetLng).catch(() => null),
//     ]);
//     if (Array.isArray(nearby) && nearby.length > 0) {
//       const existingNames = nearby
//         .map((n) => String(n.name || n.displayName || '').trim())
//         .filter(Boolean)
//         .slice(0, 3);
//       if (existingNames.length > 0) {
//         setNearbyStopsWarning(
//           `Existing trip stop nearby: ${existingNames.join(', ')}`,
//         );
//       }
//     }
//     if (suggestion && typeof suggestion === 'object') {
//       const rec = suggestion as Record<string, unknown>;
//       const suggestedCity = String(rec.city || rec.name || rec.suggestedName || '').trim();
//       const suggestedCountry = String(rec.country || '').trim();
//       const suggestedCode = String(rec.countryCode || '').trim().toUpperCase();
//       if (suggestedCity || suggestedCountry) {
//         setSuggestedPlaceNote(
//           `Suggested destination: ${[suggestedCity, suggestedCountry].filter(Boolean).join(', ')}`,
//         );
//       }
//       if (!name.trim() && suggestedCity) setName(suggestedCity);
//       if (!city.trim() && suggestedCity) setCity(suggestedCity);
//       if (!country.trim() && suggestedCountry) setCountry(suggestedCountry);
//       if (suggestedCode) {
//         setCountryCode(suggestedCode);
//         const curInfo = await getCurrencyInfo(suggestedCode).catch(() => null);
//         const resolvedCurrency = String(
//           (curInfo as Record<string, unknown> | null)?.currency ||
//             (curInfo as Record<string, unknown> | null)?.code ||
//             '',
//         ).trim();
//         if (resolvedCurrency) setCurrency(resolvedCurrency);
//       }
//     }
//   };

//   const handleCountrySelect = async (nextCountryName: string) => {
//     setCountry(nextCountryName);
//     const matched = supportedCountries.find(
//       (c) =>
//         String(c.name || '').toLowerCase() === nextCountryName.trim().toLowerCase() ||
//         String(c.code || '').toLowerCase() === nextCountryName.trim().toLowerCase(),
//     );
//     const matchedCode = String(matched?.code || matched?.iso2 || '').trim().toUpperCase();
//     if (!matchedCode) return;
//     setCountryCode(matchedCode);
//     const info = await getCurrencyInfo(matchedCode).catch(() => null);
//     const resolvedCur = String(
//       (info as Record<string, unknown> | null)?.currency ||
//         (info as Record<string, unknown> | null)?.code ||
//         '',
//     ).trim();
//     if (resolvedCur) {
//       setCurrency(resolvedCur);
//     }
//   };

//   const handlePlaceSearch = async () => {
//     const q = searchQuery.trim();
//     if (!q) return;
//     setSearching(true);
//     try {
//       const res = await locationApi.searchLocations(q);
//       setSearchResults(
//         Array.isArray(res.data) ? (res.data as PlaceSearchResult[]) : [],
//       );
//     } catch {
//       setSearchResults([]);
//     } finally {
//       setSearching(false);
//     }
//   };

//   const handleSubmit = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!name.trim()) {
//       showToast.warning('Stop Name Required', 'Enter a destination name.');
//       return;
//     }

//     if (
//       mode === 'add' &&
//       stopsLimit.total !== null &&
//       stopsCount >= stopsLimit.total
//     ) {
//       showToast.warning(
//         'Stop Limit Reached',
//         'Upgrade your plan to add more stops to this trip.',
//       );
//       router.push('/plans');
//       return;
//     }

//     const numericBudget = budget.trim() ? Number(budget) : undefined;
//     const numericRate = exchangeRate.trim() ? Number(exchangeRate) : 1;

//     const payload: Record<string, unknown> = {
//       name: name.trim(),
//       city: city.trim() || name.trim(),
//       emoji,
//       country: country.trim() || undefined,
//       countryCode: countryCode.trim().toUpperCase() || undefined,
//       currency,
//       currentExchangeRate:
//         Number.isFinite(numericRate) && numericRate > 0 ? numericRate : 1,
//       budget:
//         numericBudget && Number.isFinite(numericBudget) && numericBudget > 0
//           ? numericBudget
//           : undefined,
//       startDate: startDate || undefined,
//       endDate: endDate || undefined,
//       notes: notes.trim() || undefined,
//       ...(hasPin
//         ? {
//             location: {
//               lat,
//               lng,
//               formattedAddress: address.trim() || name.trim(),
//             },
//           }
//         : {}),
//     };

//     try {
//       if (mode === 'edit' && stopId) {
//         await updateStop.mutateAsync({ tripId, stopId, data: payload });
//       } else {
//         await addStop.mutateAsync({ tripId, data: payload });
//       }
//       router.replace(`/trips/${tripId}`);
//     } catch (err) {
//       showToast.fromError(
//         err,
//         mode === 'edit' ? 'Failed to Update Stop' : 'Failed to Add Stop',
//       );
//     }
//   };

//   const isBusy = addStop.isPending || updateStop.isPending;

//   return (
//     <div className="max-w-3xl mx-auto space-y-6">
//       <div className="flex items-center gap-3">
//         <Button
//           variant="ghost"
//           size="sm"
//           onClick={() => router.back()}
//           leftIcon={<AppIcon name="arrow-left" size={18} />}
//         >
//           Back
//         </Button>
//         <div>
//           <Typography variant="h1" weight="bold" color="textPrimary">
//             {mode === 'edit' ? 'Edit Destination Stop' : 'Add Destination Stop'}
//           </Typography>
//           <Typography variant="bodySm" color="textSecondary">
//             Pin a city, hotel hub, or leg with local currency conversion.
//           </Typography>
//         </div>
//       </div>

//       <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
//         <GlassCard padding="lg" className="space-y-5">
//           <div className="space-y-2">
//             <Typography variant="caption" weight="semibold" color="textSecondary">
//               Stop Icon
//             </Typography>
//             <div className="flex flex-wrap gap-2">
//               {STOP_EMOJIS.map((item) => (
//                 <button
//                   key={item}
//                   type="button"
//                   onClick={() => setEmoji(item)}
//                   className="rounded-xl border px-3 py-1.5 text-lg cursor-pointer"
//                   style={{
//                     borderColor:
//                       emoji === item
//                         ? 'var(--token-semantic-colors-interaction-primary-default)'
//                         : 'var(--token-semantic-colors-border-default)',
//                     backgroundColor:
//                       emoji === item
//                         ? 'var(--token-semantic-colors-interaction-primary-soft)'
//                         : 'var(--token-semantic-colors-surface-elevated)',
//                   }}
//                 >
//                   {item}
//                 </button>
//               ))}
//             </div>
//           </div>

//           <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
//             <Input
//               label="Destination Name"
//               placeholder="e.g., Panaji, North Goa"
//               value={name}
//               onChangeText={setName}
//               required
//             />
//             <Input
//               label="City"
//               placeholder="e.g., Panaji"
//               value={city}
//               onChangeText={setCity}
//             />
//           </div>

//           <div className="space-y-2">
//             <Typography variant="caption" weight="semibold" color="textSecondary">
//               Quick Country Preset
//             </Typography>
//             <div className="flex flex-wrap gap-1.5">
//               {POPULAR_COUNTRY_CODES.slice(0, 10).map((code) => {
//                 const c = COUNTRY_CURRENCY_MAP[code];
//                 if (!c) return null;
//                 return (
//                   <Button
//                     key={code}
//                     type="button"
//                     variant={country === c.name ? 'primary' : 'outline'}
//                     size="sm"
//                     onClick={() => {
//                       setCountry(c.name);
//                       setCountryCode(code);
//                       setCurrency(c.currency);
//                     }}
//                   >
//                     {c.emoji} {c.name}
//                   </Button>
//                 );
//               })}
//             </div>
//           </div>

//           <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
//             <div className="space-y-1">
//               <Input
//                 label="Country"
//                 placeholder="India"
//                 list="stop-supported-countries"
//                 value={country}
//                 onChangeText={(val) => {
//                   void handleCountrySelect(val);
//                 }}
//               />
//               <datalist id="stop-supported-countries">
//                 {supportedCountries.map((c, idx) => {
//                   const label = String(c.name || c.country || c.code || '');
//                   return label ? <option key={`${label}-${idx}`} value={label} /> : null;
//                 })}
//               </datalist>
//             </div>

//             <div className="space-y-1.5">
//               <label
//                 htmlFor="stop-currency"
//                 className="text-sm font-semibold block"
//                 style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//               >
//                 Local Currency
//               </label>
//               <select
//                 id="stop-currency"
//                 value={currency}
//                 onChange={(e) => setCurrency(e.target.value)}
//                 className="w-full rounded-xl border px-3 py-2.5 text-sm"
//                 style={{
//                   backgroundColor: 'var(--token-component-colors-input-background)',
//                   borderColor: 'var(--token-component-colors-input-border)',
//                   color: 'var(--token-semantic-colors-text-primary)',
//                 }}
//               >
//                 {SUPPORTED_CURRENCIES.map((cur) => (
//                   <option key={cur.code} value={cur.code}>
//                     {cur.code} ({cur.symbol.trim()})
//                   </option>
//                 ))}
//               </select>
//             </div>

//             <Input
//               label={`1 ${currency} -> ${baseCurrency}`}
//               type="number"
//               step="0.0001"
//               value={exchangeRate}
//               onChangeText={setExchangeRate}
//             />
//           </div>

//           <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
//             <Input
//               label={`Budget (${currency})`}
//               type="number"
//               min="0"
//               placeholder="Optional"
//               value={budget}
//               onChangeText={setBudget}
//             />
//             <Input
//               label="Arrival Date"
//               type="date"
//               value={startDate}
//               onChangeText={setStartDate}
//             />
//             <Input
//               label="Departure Date"
//               type="date"
//               value={endDate}
//               onChangeText={setEndDate}
//             />
//           </div>

//           <Input
//             label="Notes (optional)"
//             placeholder="Check-in info, neighbourhood notes, transit reminders..."
//             value={notes}
//             onChangeText={setNotes}
//           />
//         </GlassCard>

//         <GlassCard padding="lg" className="space-y-4">
//           <Typography variant="subtitle" weight="bold" color="textPrimary">
//             Map Pin &amp; Address
//           </Typography>
//           <div className="flex gap-2">
//             <Input
//               placeholder="Search place or click directly on the map..."
//               value={searchQuery}
//               onChangeText={setSearchQuery}
//               leftIcon={<AppIcon name="search" size={16} />}
//             />
//             <Button
//               type="button"
//               variant="secondary"
//               loading={searching}
//               onClick={() => void handlePlaceSearch()}
//             >
//               Locate
//             </Button>
//           </div>

//           {searchResults.length > 0 ? (
//             <Card variant="outlined" padding="sm" className="divide-y">
//               {searchResults.slice(0, 5).map((item, idx) => {
//                 const pLat = item.latitude ?? item.lat ?? 0;
//                 const pLng = item.longitude ?? item.lng ?? 0;
//                 const label = item.name || item.displayName || 'Location';
//                 return (
//                   <button
//                     key={`${label}-${idx}`}
//                     type="button"
//                     onClick={() => {
//                       setLat(pLat);
//                       setLng(pLng);
//                       setHasPin(true);
//                       if (!name.trim()) setName(label);
//                       setAddress(item.address || label);
//                       if (item.currency) setCurrency(item.currency);
//                       if (item.countryCode) {
//                         setCountryCode(item.countryCode);
//                         void getCurrencyInfo(item.countryCode).then((curInfo) => {
//                           const resolvedCur = String(
//                             (curInfo as Record<string, unknown> | null)?.currency ||
//                               (curInfo as Record<string, unknown> | null)?.code ||
//                               '',
//                           ).trim();
//                           if (resolvedCur) setCurrency(resolvedCur);
//                         }).catch(() => {});
//                       }
//                       void inspectCoordinates(pLat, pLng);
//                       setSearchResults([]);
//                     }}
//                     className="w-full text-left py-2 px-2 cursor-pointer"
//                   >
//                     <Typography variant="bodySm" weight="semibold" color="textPrimary">
//                       {label}
//                     </Typography>
//                     {item.address ? (
//                       <Typography variant="caption" color="textSecondary">
//                         {item.address}
//                       </Typography>
//                     ) : null}
//                   </button>
//                 );
//               })}
//             </Card>
//           ) : null}

//           <LeafletMap
//             height={260}
//             initialRegion={{ latitude: lat, longitude: lng }}
//             markers={
//               hasPin
//                 ? [
//                     {
//                       id: 'stop-pin',
//                       latitude: lat,
//                       longitude: lng,
//                       name: name || 'Selected Stop',
//                       emoji,
//                       type: 'stop',
//                     },
//                   ]
//                 : []
//             }
//             onMapPress={(coord) => {
//               setLat(coord.latitude);
//               setLng(coord.longitude);
//               setHasPin(true);
//               void inspectCoordinates(coord.latitude, coord.longitude);
//             }}
//           />

//           {nearbyStopsWarning ? (
//             <div
//               className="rounded-xl border px-3 py-2 text-xs font-medium"
//               style={{
//                 backgroundColor: 'var(--token-semantic-colors-feedback-warning-background)',
//                 borderColor: 'var(--token-semantic-colors-feedback-warning-border)',
//                 color: 'var(--token-semantic-colors-feedback-warning-text)',
//               }}
//             >
//               {nearbyStopsWarning}
//             </div>
//           ) : null}

//           {suggestedPlaceNote ? (
//             <div
//               className="rounded-xl border px-3 py-2 text-xs font-medium"
//               style={{
//                 backgroundColor: 'var(--token-semantic-colors-feedback-info-background)',
//                 borderColor: 'var(--token-semantic-colors-feedback-info-border)',
//                 color: 'var(--token-semantic-colors-feedback-info-text)',
//               }}
//             >
//               {suggestedPlaceNote}
//             </div>
//           ) : null}

//           <Input
//             label="Formatted Address"
//             placeholder="Pinned map address"
//             value={address}
//             onChangeText={setAddress}
//           />
//         </GlassCard>

//         <div className="flex justify-end gap-3">
//           <Button type="button" variant="outline" onClick={() => router.back()}>
//             Cancel
//           </Button>
//           <Button type="submit" variant="primary" size="lg" loading={isBusy}>
//             {mode === 'edit' ? 'Save Stop Changes' : 'Add Stop to Trip'}
//           </Button>
//         </div>
//       </form>
//     </div>
//   );
// }
