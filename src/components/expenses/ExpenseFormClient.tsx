'use client';

import { editableExpenseNote, expenseNotePayload, isProtectedExpenseNote } from '@/lib/expenseNoteDisplay';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useRouter } from 'next/navigation';
import { locationApi, type LocationSearchItem } from '@/api/location';
import { useAuth } from '@/features/auth/AuthContext';
import { useRegionStore } from '@/stores/region.store';
import {
  useExpense,
} from '@/hooks/useExpenses';
import { useMyTrips, useTrip } from '@/hooks/useTrips';
import { useSettlement } from '@/hooks/useSettlements';
import { expenseClaimNotice } from './expenseClaimNotice';
import {RecentExpensePicker} from './RecentExpensePicker';
import {reviewedRecentSplit} from './recentExpenseSuggestions';
import { QUICK_EXPENSE_PRESETS, quickExpensePreset } from './quickExpensePreset';
import { formatExpenseStopOptions } from '@/app/(traveler)/trips/[id]/tripDestinationUtils';
import { formatCurrency, getInitials } from '@/lib/formatters';
import { useExpenseSave } from './useExpenseSave';
import { useExpenseSplitDraft } from './useExpenseSplitDraft';
import { previewExpenseSplits } from './previewExpenseSplits';
import { isStopCurrency, savedStopRate } from '@/components/trips/stopExchangeRate';
import { getActiveQueryScope } from '@/lib/queryScope';
import { reviewedDestinationRate, reviewedRateLabel, sameReviewedDestinationRate, type ReviewedDestinationRate } from './expenseRateReview';
import { exactExpenseV1 } from '@/lib/exactExpenseV1';
import { getCurrencyConfig, splitEqual, toMajorUnits, toMinorUnits } from '@/lib/money';
import { showToast } from '@/stores/toast.store';
import type { ExpenseCategory, IExpense } from '@/types/expense.types';
import type { ITrip, ITripMember } from '@/types/trip.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';
import {
  arePercentageInputsValid,
  parsePercentageInput,
  areShareWeightsValid,
  parseShareWeight,
  stepShareWeight,
  totalShareWeights,
  MAX_SHARE_WEIGHT,
  SHARE_WEIGHT_HELP,
  buildExpenseSplitPayload,
  isPercentageSplitBalanced,
  validateExpenseFormState,
  type ExpenseFormBlocker,
} from './expenseFormValidation';

type SplitMethod = 'equal' | 'percentage' | 'exact' | 'shares' | 'personal';
type IconName = React.ComponentProps<typeof AppIcon>['name'];

interface TripStopItem {
  _id: string;
  name?: string;
  title?: string;
  city?: string;
  country?: string;
  location?: { formattedAddress?: string; lat?: number; lng?: number };
  order?: number;
  currency?: string;
  currentExchangeRate?: number;
}

type EditableExpense = IExpense & { tags?: string[] };

export interface ExpenseFormClientProps {
  mode: 'add' | 'edit';
  initialTripId?: string;
  expenseId?: string;
  presetTitle?: string;
  presetAmount?: string;
  presetBookingCurrency?: string;
  presetCategory?: string;
  presetNotes?: string;
  presetStopId?: string;
}

const STEP_LABELS = ['Details', 'Split', 'Review'] as const;

const EXPENSE_CATEGORIES: Array<{ key: ExpenseCategory; label: string; icon: IconName }> = [
  { key: 'food', label: 'Food', icon: 'utensils' },
  { key: 'transport', label: 'Transport', icon: 'car' },
  { key: 'stay', label: 'Stay', icon: 'home' },
  { key: 'activity', label: 'Activity', icon: 'compass' },
  { key: 'shopping', label: 'Shopping', icon: 'shopping-bag' },
  { key: 'health', label: 'Health', icon: 'heart' },
  { key: 'other', label: 'Other', icon: 'tag' },
];

const QUICK_TAGS = ['booking', 'shared', 'essentials', 'transport', 'dining', 'urgent'];

const SPLIT_METHODS: Array<{ key: SplitMethod; label: string; description: string }> = [
  { key: 'equal', label: 'Equal', description: 'Split evenly among selected members' },
  { key: 'percentage', label: 'Percent %', description: 'Assign percentage shares totaling 100%' },
  { key: 'exact', label: 'Exact', description: 'Specify exact local amounts per person' },
  { key: 'shares', label: 'Shares', description: 'Weight split by share units (0.5x, 1x, 2x, etc.)' },
  { key: 'personal', label: 'Personal', description: 'Paid & kept solely by the payer' },
];

const TOKEN_SELECT_STYLE: React.CSSProperties = {
  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
  borderRadius: 'var(--token-semantic-radii-control)',
  borderColor: 'var(--token-component-colors-input-border)',
  backgroundColor: 'var(--token-component-colors-input-background)',
  color: 'var(--token-component-colors-input-text)',
  fontSize: 'var(--token-semantic-typography-body-size)',
};

const NUMERIC_STYLE: React.CSSProperties = {
  fontFamily: 'var(--token-semantic-typography-numeric-family)',
  fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
};

function getLocationLabel(location: LocationSearchItem): string {
  return (
    location.displayName ||
    location.name ||
    [location.city, location.state, location.country].filter(Boolean).join(', ') ||
    'Selected place'
  );
}

function formatDateInputValue(dateLike?: string | Date): string {
  const date = dateLike ? new Date(dateLike) : new Date();
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return date.toISOString().slice(0, 10);
}

function normalizeCategory(value?: string): ExpenseCategory {
  const lower = (value || '').toLowerCase();
  if (lower === 'groceries') return 'food';
  if (lower === 'entertainment') return 'activity';
  const matched = EXPENSE_CATEGORIES.find((cat) => cat.key === lower);
  return matched ? matched.key : 'other';
}

function getMemberName(member: ITripMember): string {
  return member.displayName || member.userId;
}

interface InnerFormProps {
  mode: 'add' | 'edit';
  trip: ITrip | null;
  availableTrips: ITrip[];
  selectedTripId: string;
  onSelectTrip: (tripId: string) => void;
  onRefreshTrip: () => Promise<ITrip | null>;
  expenseToEdit?: EditableExpense;
  presetTitle?: string;
  presetAmount?: string;
  presetBookingCurrency?: string;
  presetCategory?: string;
  presetNotes?: string;
  presetStopId?: string;
}

function ExpenseFormInner({
  mode,
  trip,
  availableTrips,
  selectedTripId,
  onSelectTrip,
  onRefreshTrip,
  expenseToEdit,
  presetTitle,
  presetAmount,
  presetBookingCurrency,
  presetCategory,
  presetNotes,
  presetStopId,
}: InnerFormProps) {
  const router = useRouter();
  const { user } = useAuth();
  const prefersReducedMotion = useReducedMotion();
  const stopSelectId = useId();
  const paidBySelectId = useId();
  const locationBoxRef = useRef<HTMLDivElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const autoGpsRequestedRef = useRef(false);
  const [touchedAmount, setTouchedAmount] = useState(false);
  const [touchedTitle, setTouchedTitle] = useState(false);
  const { save, isSubmitting, saveError, paymentClaimConflict, rateConflict, completeRateReview, clearSaveError } = useExpenseSave(
    user?._id, selectedTripId, mode === 'edit' ? expenseToEdit : undefined,
  );
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [reviewedRate, setReviewedRate] = useState<ReviewedDestinationRate | null>(null);
  const [refreshingRate, setRefreshingRate] = useState(false);
  const [rateRefreshError, setRateRefreshError] = useState('');
  const editingExpenseId = mode === 'edit' ? (expenseToEdit?._id || expenseToEdit?.id) : undefined;
  const expenseSettlement = useSettlement(selectedTripId, {
    enabled: Boolean(editingExpenseId && selectedTripId),
    refetchInterval: editingExpenseId ? 8000 : false,
  });
  const awaitingClaimNotice = expenseClaimNotice(
    expenseSettlement.data?.settlement?.transactions,
    editingExpenseId,
  );
  const [gpsPermissionState, setGpsPermissionState] = useState<
    'granted' | 'prompt' | 'denied' | 'unsupported' | 'unknown'
  >(() =>
    typeof navigator !== 'undefined' && !navigator.geolocation
      ? 'unsupported'
      : 'unknown',
  );
  const [showMoreOptions, setShowMoreOptions] = useState<boolean>(() =>
    Boolean(expenseToEdit?.notes || (expenseToEdit as EditableExpense | undefined)?.tags?.length),
  );

  const activeMembers = useMemo<ITripMember[]>(
    () => (trip?.members || []).filter((m) => m.isActive !== false),
    [trip],
  );

  const stops = useMemo<TripStopItem[]>(() => {
    const raw = (trip?.stops || []) as TripStopItem[];
    return raw;
  }, [trip]);

  const [currentStep, setCurrentStep] = useState<number>(0);
  const [showTripModal, setShowTripModal] = useState(false);

  const [title, setTitle] = useState<string>(
    () => expenseToEdit?.title ?? presetTitle ?? '',
  );
  const [category, setCategory] = useState<ExpenseCategory>(() =>
    normalizeCategory(expenseToEdit?.category ?? presetCategory),
  );
  const [amountDraft, setAmountDraft] = useState<string>(() => {
    if (expenseToEdit?.amountLocal !== undefined) {
      return String(expenseToEdit.amountLocal);
    }
    return presetAmount ?? '';
  });
  const [bookingPrefillUntouched,setBookingPrefillUntouched] = useState(Boolean(mode==='add' && presetBookingCurrency));
  const setAmountLocal=(value:string)=>{setBookingPrefillUntouched(false);setAmountDraft(value);};
  const [stopId, setStopId] = useState<string>(() => {
    if (expenseToEdit?.stopId) return expenseToEdit.stopId;
    if (presetStopId && stops.some((s) => s._id === presetStopId)) {
      return presetStopId;
    }
    return stops[0]?._id ?? '';
  });
  const [paidBy, setPaidBy] = useState<string>(() => {
    if (expenseToEdit?.paidBy) return expenseToEdit.paidBy;
    if (user?._id && activeMembers.some((m) => m.userId === user._id)) {
      return user._id;
    }
    return activeMembers[0]?.userId ?? user?._id ?? '';
  });
  const [dateStr, setDateStr] = useState<string>(() =>
    formatDateInputValue(expenseToEdit?.date),
  );
  const protectedNote = mode === 'edit' && isProtectedExpenseNote(expenseToEdit?.notes);
  const [notesTouched, setNotesTouched] = useState(false);
  const [notes, setNotes] = useState<string>(
    () => mode === 'edit' ? editableExpenseNote(expenseToEdit?.notes) : (presetNotes ?? ''),
  );
  const [tags, setTags] = useState<string[]>(() => {
    if (expenseToEdit?.tags?.length) return expenseToEdit.tags;
    if (presetTitle) return ['booking', 'vendor'];
    return [];
  });
  const [tagDraft, setTagDraft] = useState('');
  const [latitude, setLatitude] = useState<string>(() => {
    const lat = expenseToEdit?.location?.latitude ?? expenseToEdit?.location?.lat;
    return lat !== undefined ? String(lat) : '';
  });
  const [longitude, setLongitude] = useState<string>(() => {
    const lng = expenseToEdit?.location?.longitude ?? expenseToEdit?.location?.lng;
    return lng !== undefined ? String(lng) : '';
  });
  const [showCoordinates, setShowCoordinates] = useState(
    () =>
      expenseToEdit?.location?.latitude !== undefined ||
      expenseToEdit?.location?.lat !== undefined ||
      expenseToEdit?.location?.longitude !== undefined ||
      expenseToEdit?.location?.lng !== undefined,
  );
  const [isLocating, setIsLocating] = useState(false);
  const [locationName, setLocationName] = useState<string>(
    () => expenseToEdit?.location?.name ?? expenseToEdit?.location?.placeName ?? '',
  );
  const [locationMeta, setLocationMeta] = useState<{
    address?: string;
    placeName?: string;
    city?: string;
    country?: string;
    source?: 'gps' | 'manual' | 'unavailable';
  }>(() => ({
    address: expenseToEdit?.location?.address,
    placeName: expenseToEdit?.location?.placeName,
    city: expenseToEdit?.location?.city,
    country: expenseToEdit?.location?.country,
    source: expenseToEdit?.location?.source,
  }));
  const [locationSuggestions, setLocationSuggestions] = useState<LocationSearchItem[]>([]);
  const [isSearchingLocations, setIsSearchingLocations] = useState(false);
  const [locationSearchError, setLocationSearchError] = useState(false);
  const [hasSearchedLocations, setHasSearchedLocations] = useState(false);

  const {
    splitMethod, setSplitMethod, equalMemberIds, setEqualMemberIdsState,
    percentageByMember, setPercentageByMember, exactByMember, setExactByMember,
    sharesByMember, setSharesByMember,
  } = useExpenseSplitDraft(activeMembers, expenseToEdit);

  // Safe derived fallbacks when stops or members hydrate after mount
  const effectiveStopId = useMemo(() => {
    // The expense PATCH cannot change its saved destination. A historical edit
    // must never preview a different stop's rate or silently pick the first stop.
    if (mode === 'edit') return expenseToEdit?.stopId ?? '';
    // Preserve the reviewed/requested destination during rate recovery, even if
    // a refresh removes it. A replacement must be explicitly chosen.
    if (rateConflict || reviewedRate) return stopId || rateConflict?.stopId || reviewedRate?.stopId || '';
    if (stops.some((s) => s._id === stopId)) return stopId;
    if (presetStopId && stops.some((s) => s._id === presetStopId)) return presetStopId;
    return stops[0]?._id ?? '';
  }, [stops, stopId, presetStopId, mode, expenseToEdit?.stopId, rateConflict, reviewedRate]);

  const effectivePaidBy = useMemo(() => {
    if (activeMembers.some((m) => m.userId === paidBy)) return paidBy;
    if (user?._id && activeMembers.some((m) => m.userId === user._id)) return user._id;
    return activeMembers[0]?.userId ?? paidBy ?? user?._id ?? '';
  }, [activeMembers, paidBy, user]);

  // Dismiss location suggestions on outside click or Escape
  const isLocationDropdownOpen =
    locationSuggestions.length > 0 ||
    isSearchingLocations ||
    locationSearchError ||
    hasSearchedLocations;

  useEffect(() => {
    if (!isLocationDropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (locationBoxRef.current && !locationBoxRef.current.contains(e.target as Node)) {
        setLocationSuggestions([]);
        setLocationSearchError(false);
        setHasSearchedLocations(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLocationSuggestions([]);
        setLocationSearchError(false);
        setHasSearchedLocations(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isLocationDropdownOpen]);

  useEffect(() => {
    const query = locationName.trim();
    if (
      query.length < 3 ||
      latitude.trim().length > 0 ||
      longitude.trim().length > 0
    ) {
      return;
    }

    const controller = new AbortController();
    let requestTimeoutId: number | undefined;
    const timeoutId = window.setTimeout(() => {
      setIsSearchingLocations(true);
      setLocationSearchError(false);
      requestTimeoutId = window.setTimeout(() => {
        setIsSearchingLocations(false);
        setLocationSearchError(true);
        setHasSearchedLocations(true);
        controller.abort();
      }, 6_000);
      void locationApi
        .searchLocations(query, controller.signal)
        .then((response) => {
          if (controller.signal.aborted) return;
          setLocationSuggestions(
            (response.data || []).filter(
              (location) =>
                Number.isFinite(location.lat) && Number.isFinite(location.lng),
            ),
          );
          setHasSearchedLocations(true);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setLocationSuggestions([]);
          setLocationSearchError(true);
          setHasSearchedLocations(true);
        })
        .finally(() => {
          if (requestTimeoutId !== undefined) {
            window.clearTimeout(requestTimeoutId);
          }
          if (!controller.signal.aborted) setIsSearchingLocations(false);
        });
    }, 350);

    return () => {
      window.clearTimeout(timeoutId);
      if (requestTimeoutId !== undefined) {
        window.clearTimeout(requestTimeoutId);
      }
      controller.abort();
    };
  }, [locationName, latitude, longitude]);

  const stopOptions = useMemo(
    () => formatExpenseStopOptions(stops, trip?.title, trip?.baseCurrency || 'INR'),
    [stops, trip?.title, trip?.baseCurrency],
  );
  const selectedStop = stops.find((s) => s._id === effectiveStopId);
  const selectedStopOption = stopOptions.find((o) => o.id === selectedStop?._id);
  const editingSameStop = mode === 'edit' && Boolean(expenseToEdit);
  const originalLocalCurrency = expenseToEdit?.localCurrency || expenseToEdit?.currency;
  const currency = (editingSameStop ? originalLocalCurrency : selectedStop?.currency) || trip?.baseCurrency || 'INR';
  const baseCurrency = (editingSameStop ? expenseToEdit?.baseCurrency : undefined) || trip?.baseCurrency || 'INR';
  const currentRateReview = mode === 'add'
    ? reviewedDestinationRate(effectiveStopId,selectedStop,trip?.baseCurrency)
    : null;
  // A saved expense uses its original local-to-base rate; the stop's current
  // rate only applies to new expenses. Never substitute 1 for unknown FX.
  const selectedRate = editingSameStop
    ? savedStopRate(originalLocalCurrency,expenseToEdit?.baseCurrency,expenseToEdit?.exchangeRateUsed ?? expenseToEdit?.exchangeRate)
    : currentRateReview?.proof.exchangeRate ?? null;
  const exchangeRate = selectedRate ?? Number.NaN;
  const newExpenseRateUnavailable = mode === 'add' && currentRateReview===null;
  const rateReviewRequired = mode === 'add' && (!!rateConflict || (!!reviewedRate && !sameReviewedDestinationRate(reviewedRate,currentRateReview)));
  const amountCurrencyLabel = isStopCurrency(editingSameStop ? originalLocalCurrency : selectedStop?.currency) ? currency : 'currency unavailable';

  const refreshDestinationRate = async () => {
    if(refreshingRate||isSubmitting||!rateReviewRequired)return;
    const ownerScope=getActiveQueryScope(), targetStopId=effectiveStopId;
    setRefreshingRate(true);
    setRateRefreshError('');
    try {
      const refreshed=await onRefreshTrip();
      const currentScope=getActiveQueryScope();
      if(ownerScope.userId==='anon'||currentScope.userId!==ownerScope.userId||currentScope.region!==ownerScope.region)return;
      const fresh=refreshed && (refreshed._id===selectedTripId||refreshed.id===selectedTripId) ? refreshed : null;
      const freshStop=fresh?.stops?.find(stop=>stop._id===targetStopId);
      const next=reviewedDestinationRate(targetStopId,freshStop,fresh?.baseCurrency);
      if(!next){
        setRateRefreshError('Could not verify a current rate for this destination. Check destination details or select another stop, then refresh again.');
        return;
      }
      setReviewedRate(next);
      completeRateReview();
    } catch {
      setRateRefreshError('Destination rate could not be refreshed. Your draft is still here; try again.');
    } finally {
      setRefreshingRate(false);
    }
  };

  const bookingPrefillMismatch = bookingPrefillUntouched && presetBookingCurrency !== selectedStop?.currency;
  const amountLocal = bookingPrefillMismatch ? '' : amountDraft;
  const parsedAmount = Number.parseFloat(amountLocal) || 0;
  const originalBase = expenseToEdit?.amountBase ?? expenseToEdit?.convertedAmountBase;
  const baseAmountPreview = editingSameStop && isStopCurrency(expenseToEdit?.baseCurrency) && parsedAmount === (expenseToEdit?.amountLocal ?? expenseToEdit?.amount) && typeof originalBase==='number' && Number.isFinite(originalBase)
    ? originalBase : selectedRate!==null && Number.isFinite(parsedAmount*selectedRate) ? parsedAmount*selectedRate : null;

  const isAmountValid = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const isTitleValid = title.trim().length > 0;
  const amountError =
    (touchedAmount || submitAttempted) && !isAmountValid
      ? 'Enter an amount greater than 0.'
      : undefined;
  const titleError =
    (touchedTitle || submitAttempted) && !isTitleValid
      ? 'Enter a short name for this expense.'
      : undefined;

  const hasCoordinates =
    Number.isFinite(Number.parseFloat(latitude)) &&
    Number.isFinite(Number.parseFloat(longitude));

  const currentUserMember = activeMembers.find((m) => m.userId === user?._id);
  const currentUserRole = currentUserMember?.role;
  const payerName =
    activeMembers.find((m) => m.userId === effectivePaidBy)?.displayName || 'Payer';

  const previewSplits = useMemo(() => previewExpenseSplits({
    parsedAmount, currency, baseCurrency, exchangeRate, splitMethod,
    activeMembers, effectivePaidBy, equalMemberIds, percentageByMember,
    exactByMember, sharesByMember,
  }), [
    parsedAmount, currency, baseCurrency, exchangeRate, splitMethod,
    activeMembers, effectivePaidBy, equalMemberIds, percentageByMember,
    exactByMember, sharesByMember,
  ]);

  const previewAmountByUserId = useMemo(() => {
    const map: Record<string, number> = {};
    previewSplits.forEach((row) => {
      map[row.userId] = row.amountLocal;
    });
    return map;
  }, [previewSplits]);

  // Live allocation diagnostics for Step 1
  const totalPercent = useMemo(
    () =>
      activeMembers.reduce(
        (sum, m) => sum + (parsePercentageInput(percentageByMember[m.userId] ?? '') ?? 0),
        0,
      ),
    [activeMembers, percentageByMember],
  );
  const remainingPercent = 100 - totalPercent;
  const percentageInputsValid = arePercentageInputsValid(activeMembers, percentageByMember);
  const percentIsValid = percentageInputsValid && isPercentageSplitBalanced(totalPercent);

  const totalExact = useMemo(
    () =>
      activeMembers.reduce(
        (sum, m) => sum + (Number.parseFloat(exactByMember[m.userId] || '0') || 0),
        0,
      ),
    [activeMembers, exactByMember],
  );
  const remainingExact = parsedAmount - totalExact;
  const exactDecimals = getCurrencyConfig(currency).decimals;
  const exactIsValid = exactExpenseV1({
    currency,
    amountLocal: parsedAmount,
    members: activeMembers.map(({ userId }) => ({
      userId, amountLocal: Number(exactByMember[userId] || '0'),
    })),
  }, exactDecimals) !== null;

  const totalShares = useMemo(
    () => totalShareWeights(activeMembers, sharesByMember),
    [activeMembers, sharesByMember],
  );

  const sharesAreValid = areShareWeightsValid(activeMembers, sharesByMember);

  const canContinueStep1 =
    (splitMethod !== 'equal' || equalMemberIds.length > 0) &&
    (splitMethod !== 'percentage' || percentIsValid) &&
    (splitMethod !== 'exact' || exactIsValid) &&
    (splitMethod !== 'shares' || (sharesAreValid && totalShares > 0));

  const saveBlockers = useMemo(
    () =>
      validateExpenseFormState({
        selectedTripId,
        parsedAmount,
        title,
        stopsCount: stops.length,
        effectiveStopId,
        fxRateUnavailable: newExpenseRateUnavailable,
        splitMethod,
        equalMemberIds,
        totalPercent,
        percentageInputsValid,
        totalExact,
        exactIsValid,
        exactDecimals,
        totalShares,
        sharesAreValid,
      }),
    [
      selectedTripId,
      parsedAmount,
      title,
      stops.length,
      effectiveStopId,
      newExpenseRateUnavailable,
      splitMethod,
      equalMemberIds,
      totalPercent,
      percentageInputsValid,
      totalExact,
      exactIsValid,
      exactDecimals,
      totalShares,
      sharesAreValid,
    ],
  );
  const primarySaveBlocker = saveBlockers[0] ?? null;

  const focusBlockerField = useCallback((blocker: ExpenseFormBlocker) => {
    setCurrentStep(blocker.step);
    setTimeout(() => {
      if (blocker.field === 'amount') {
        amountInputRef.current?.focus();
      } else if (blocker.field === 'title') {
        titleInputRef.current?.focus();
      } else if (blocker.field === 'stop') {
        document.getElementById(stopSelectId)?.focus();
      }
    }, 60);
  }, [stopSelectId]);

  const fetchCurrentLocation = useCallback(
    (options?: { silent?: boolean }) => {
      const silent = Boolean(options?.silent);
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsPermissionState('unsupported');
        if (!silent) {
          showToast.warning(
            'Location Unavailable',
            'Your browser does not support current location.',
          );
        }
        return;
      }

      setIsLocating(true);
      setLocationSuggestions([]);
      setIsSearchingLocations(false);
      setLocationSearchError(false);
      setHasSearchedLocations(false);
      navigator.geolocation.getCurrentPosition(
        async ({ coords }) => {
          setGpsPermissionState('granted');
          const { latitude: lat, longitude: lng } = coords;
          setLatitude(String(lat));
          setLongitude(String(lng));

          try {
            const response = await locationApi.getLocationInfo(lat, lng);
            const nestedData = response.data?.data;
            const locationDetails =
              nestedData && typeof nestedData === 'object' && !Array.isArray(nestedData)
                ? (nestedData as Record<string, unknown>)
                : response.data;
            const resolvedName = [
              locationDetails?.displayName,
              locationDetails?.name,
              locationDetails?.city,
              locationDetails?.address,
            ].find((value): value is string => typeof value === 'string' && value.trim().length > 0);

            if (resolvedName) setLocationName(resolvedName);
            setLocationMeta({
              address:
                typeof locationDetails?.address === 'string'
                  ? locationDetails.address
                  : undefined,
              placeName:
                (typeof locationDetails?.displayName === 'string' && locationDetails.displayName) ||
                (typeof locationDetails?.name === 'string' && locationDetails.name) ||
                resolvedName,
              city: typeof locationDetails?.city === 'string' ? locationDetails.city : undefined,
              country:
                typeof locationDetails?.country === 'string' ? locationDetails.country : undefined,
              source: 'gps',
            });
            if (!silent) {
              if (response.success) {
                showToast.success(
                  'Location Added',
                  resolvedName
                    ? 'Your place and coordinates are ready.'
                    : 'Your coordinates are ready.',
                );
              } else {
                showToast.warning(
                  'Coordinates Added',
                  'Your coordinates are ready, but we could not resolve a place name.',
                );
              }
            }
          } catch {
            setLocationMeta((prev) => ({ ...prev, source: 'gps' }));
            if (!silent) {
              showToast.warning(
                'Coordinates Added',
                'Your coordinates are ready, but we could not resolve a place name.',
              );
            }
          } finally {
            setIsLocating(false);
          }
        },
        (error) => {
          setIsLocating(false);
          if (error.code === error.PERMISSION_DENIED) {
            setGpsPermissionState('denied');
          }
          if (!silent) {
            const message =
              error.code === error.PERMISSION_DENIED
                ? 'Allow location access in your browser to use this feature.'
                : error.code === error.POSITION_UNAVAILABLE
                  ? 'Your device could not determine its current location.'
                  : 'Finding your location took too long. Please try again.';
            showToast.warning('Could Not Get Location', message);
          }
        },
        { enableHighAccuracy: true, maximumAge: 60_000, timeout: 10_000 },
      );
    },
    [],
  );

  // Auto-fetch GPS when location permission is already granted or flips to granted in Add mode
  useEffect(() => {
    if (mode !== 'add' || currentUserRole === 'viewer') return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return;
    }

    let cancelled = false;
    let permStatus: PermissionStatus | null = null;

    const triggerAutoGps = () => {
      if (cancelled || autoGpsRequestedRef.current) return;
      if (latitude.trim() || longitude.trim() || locationName.trim()) return;
      autoGpsRequestedRef.current = true;
      fetchCurrentLocation({ silent: true });
    };

    const handlePermissionChange = () => {
      if (cancelled || !permStatus) return;
      setGpsPermissionState(permStatus.state);
      if (permStatus.state === 'granted') {
        triggerAutoGps();
      }
    };

    if ('permissions' in navigator && typeof navigator.permissions?.query === 'function') {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((status) => {
          if (cancelled) return;
          permStatus = status;
          setGpsPermissionState(status.state);
          if (status.state === 'granted') {
            triggerAutoGps();
          }
          status.addEventListener?.('change', handlePermissionChange);
        })
        .catch(() => {
          if (!cancelled) setGpsPermissionState('prompt');
        });
    } else {
      const id = setTimeout(() => {
        if (!cancelled) setGpsPermissionState('prompt');
      }, 0);
      return () => {
        cancelled = true;
        clearTimeout(id);
      };
    }

    return () => {
      cancelled = true;
      permStatus?.removeEventListener?.('change', handlePermissionChange);
    };
  }, [mode, currentUserRole, fetchCurrentLocation, latitude, longitude, locationName]);

  if (currentUserRole === 'viewer') {
    return (
      <Card variant="outlined" padding="lg">
        <EmptyState
          icon="shield"
          title="View-Only Access"
          description="You do not have permission to add or edit expenses on this trip."
          actionLabel="Go Back"
          onAction={() => router.back()}
        />
      </Card>
    );
  }

  const isSettledProtected = Boolean(
    expenseToEdit &&
      (expenseToEdit.isSettled ||
        expenseToEdit.splits?.some(
          (split) => split.isPaid && split.userId !== expenseToEdit.paidBy,
        )),
  );

  if (isSettledProtected) {
    return (
      <Card variant="outlined" padding="lg">
        <EmptyState
          icon="shield"
          title="Protected by Confirmed Settlement"
          description="Settled expenses are locked to preserve reconciled balances. Submit a correction adjustment request from the expense details page instead."
          actionLabel="Back to Expense"
          onAction={() =>
            router.push(
              expenseToEdit ? `/expenses/${expenseToEdit._id}` : '/expenses',
            )
          }
        />
      </Card>
    );
  }

  const handleDistributePercentagesEvenly = () => {
    if (activeMembers.length === 0) return;
    const basePct = Math.floor((10_000 / activeMembers.length)) / 100;
    const remainder = Number((100 - basePct * activeMembers.length).toFixed(2));
    const next: Record<string, string> = {};
    activeMembers.forEach((m, idx) => {
      const val = idx === 0 ? Number((basePct + remainder).toFixed(2)) : basePct;
      next[m.userId] = String(val);
    });
    setPercentageByMember(next);
  };

  const handleDistributeExactEvenly = () => {
    if (activeMembers.length === 0 || parsedAmount <= 0) return;
    const totalMinor = toMinorUnits(parsedAmount, currency);
    const distributed = splitEqual(
      totalMinor,
      activeMembers.map((m) => ({ userId: m.userId, displayName: getMemberName(m) })),
    );
    const next: Record<string, string> = {};
    distributed.forEach((row) => {
      next[row.userId] = String(toMajorUnits(row.amountMinor, currency));
    });
    setExactByMember(next);
  };

  const handleFillRemainingExact = (userId: string) => {
    const currentVal = Number.parseFloat(exactByMember[userId] || '0') || 0;
    const nextVal = Math.max(0, Number((currentVal + remainingExact).toFixed(exactDecimals)));
    setExactByMember((prev) => ({ ...prev, [userId]: String(nextVal) }));
  };

  const handleResetShares = () => {
    const next: Record<string, string> = {};
    activeMembers.forEach((m) => {
      next[m.userId] = '1';
    });
    setSharesByMember(next);
  };

  const handleStepShares = (userId: string, delta: -1 | 1) => {
    const next = stepShareWeight(sharesByMember[userId] ?? '1', delta);
    if (next !== null) setSharesByMember((prev) => ({ ...prev, [userId]: next }));
  };

  const handleToggleTag = (tag: string) => {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  };

  const handleAddCustomTag = () => {
    const cleaned = tagDraft.trim().toLowerCase().replace(/^#+/, '');
    if (!cleaned) return;
    if (!tags.includes(cleaned)) {
      setTags((prev) => [...prev, cleaned]);
    }
    setTagDraft('');
  };

  const handleClearLocation = () => {
    setLocationName('');
    setLatitude('');
    setLongitude('');
    setLocationMeta({});
    setLocationSuggestions([]);
    setLocationSearchError(false);
    setHasSearchedLocations(false);
  };

  const handleUseCurrentLocation = () => {
    fetchCurrentLocation({ silent: false });
  };

  const handleToggleEqualMember = (userId: string) => {
    setEqualMemberIdsState((prev) => {
      const current = prev ?? activeMembers.map((m) => m.userId);
      return current.includes(userId)
        ? current.filter((id) => id !== userId)
        : [...current, userId];
    });
  };

  const handleNext = () => {
    if (newExpenseRateUnavailable) { showToast.warning('Exchange rate unavailable', 'Set a valid local-to-base rate for this destination before logging an expense.'); return; }
    if (currentStep === 0) {
      setSubmitAttempted(true);
      if (!selectedTripId) {
        showToast.warning(
          'Select a Trip First',
          'Choose a trip or create a new one before logging an expense.',
        );
        return;
      }
      if (!amountLocal || parsedAmount <= 0) {
        showToast.warning('Invalid Amount', 'Please enter a valid expense amount.');
        amountInputRef.current?.focus();
        return;
      }
      if (!title.trim()) {
        showToast.warning('Missing Name', 'Please enter what this expense was for.');
        titleInputRef.current?.focus();
        return;
      }
      if (stops.length === 0) {
        showToast.warning(
          'No Stops Found',
          'This trip has no stops. Please add a stop from the trip dashboard first.',
        );
        return;
      }
      if (!effectiveStopId) {
        showToast.warning('No Stop Selected', 'Please select a location/stop.');
        return;
      }
    } else if (currentStep === 1) {
      if (splitMethod === 'equal' && equalMemberIds.length === 0) {
        showToast.warning(
          'Select Members',
          'Please select at least one member to split this expense with.',
        );
        return;
      }
      if (splitMethod === 'percentage' && !percentIsValid) {
        showToast.warning(
          'Invalid Percentage',
          !percentageInputsValid ? 'Enter a percentage from 0 to 100 for each member.' : `Percentages must add up to 100%. (Current total: ${totalPercent.toFixed(2)}%)`,
        );
        return;
      }
      if (splitMethod === 'exact' && !exactIsValid) {
        showToast.warning(
          'Amount Mismatch',
          `Use up to ${exactDecimals} decimal places and split exactly ${parsedAmount.toFixed(exactDecimals)} ${currency}.`,
        );
        return;
      }
      if (splitMethod === 'shares' && (!sharesAreValid || totalShares <= 0)) {
        showToast.warning('Invalid Shares', sharesAreValid ? 'Assign a positive share to at least one member before continuing.' : SHARE_WEIGHT_HELP);
        return;
      }
    }

    setCurrentStep((prev) => Math.min(2, prev + 1));
  };

  const handleSubmit = () => {
    if (isSubmitting || refreshingRate) return;
    if (rateReviewRequired) {
      showToast.warning('Review destination rate','Refresh the current destination rate and review the expense before saving again.');
      return;
    }
    clearSaveError();
    setSubmitAttempted(true);
    if (!selectedTripId) {
      showToast.warning(
        'Select a Trip First',
        'Choose a trip or create one before saving this expense.',
      );
      return;
    }

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      showToast.warning('Invalid Amount', 'Please enter a valid expense amount greater than 0.');
      if (currentStep !== 0) setCurrentStep(0);
      setTimeout(() => amountInputRef.current?.focus(), 0);
      return;
    }
    if (!title.trim()) {
      showToast.warning('Missing Name', 'Please enter what this expense was for.');
      if (currentStep !== 0) setCurrentStep(0);
      setTimeout(() => titleInputRef.current?.focus(), 0);
      return;
    }
    if (newExpenseRateUnavailable) {
      showToast.warning('Exchange rate unavailable','Set a valid local-to-base rate for this destination before logging an expense.');
      return;
    }
    if (!canContinueStep1) {
      showToast.warning(
        'Check Split Totals',
        'Finish assigning member splits so the total matches the expense amount.',
      );
      if (currentStep !== 1) setCurrentStep(1);
      return;
    }

    const splitPayload = buildExpenseSplitPayload({
      splitMethod,
      equalMemberIds,
      activeMembers,
      percentageByMember,
      exactByMember,
      sharesByMember,
    });

    const parsedLat = Number.parseFloat(latitude);
    const parsedLng = Number.parseFloat(longitude);
    const hasLocation = Number.isFinite(parsedLat) && Number.isFinite(parsedLng);

    const locationPayload = hasLocation
      ? {
          latitude: parsedLat,
          longitude: parsedLng,
          ...(locationName.trim() ? { name: locationName.trim() } : {}),
          ...(locationMeta.address ? { address: locationMeta.address } : {}),
          ...(locationMeta.placeName || locationName.trim()
            ? { placeName: locationMeta.placeName || locationName.trim() }
            : {}),
          ...(locationMeta.city ? { city: locationMeta.city } : {}),
          ...(locationMeta.country ? { country: locationMeta.country } : {}),
          source: locationMeta.source || 'manual',
        }
      : undefined;

    if (mode==='add' && !currentRateReview) return;
    if (mode==='add') setStopId(effectiveStopId);
    save(effectiveStopId, {
      ...(mode==='add' && currentRateReview ? {expectedStopRate:currentRateReview.proof} : {}),
      title: title.trim(),
      category,
      amountLocal: parsedAmount,
      paidBy: effectivePaidBy,
      date: new Date(`${dateStr}T12:00:00.000Z`).toISOString(),
      ...expenseNotePayload(notes, mode === 'edit', expenseToEdit?.notes, notesTouched),
      ...(tags.length > 0 ? { tags } : {}),
      ...(locationPayload ? { location: locationPayload } : {}),
      split: splitPayload,
    });
  };

  return (
    <form
      method="POST"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        handleSubmit();
      }}
      className="mx-auto w-full max-w-6xl space-y-3"
    >
      {/* Top Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => router.back()}
            leftIcon={<AppIcon name="chevron-left" size={16} />}
          >
            Back
          </Button>
          <div className="min-w-0">
            <Typography variant="h2" weight="bold" color="textPrimary" truncate>
              {mode === 'edit' ? 'Edit Expense' : 'Add Expense'}
            </Typography>
            <Typography variant="caption" color="textSecondary" truncate>
              Add details, configure the split, and review before saving to the ledger.
            </Typography>
          </div>
        </div>

        {mode === 'add' ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              router.push(
                selectedTripId
                  ? `/receipts/upload?tripId=${encodeURIComponent(selectedTripId)}`
                  : '/receipts/upload',
              )
            }
            leftIcon={<AppIcon name="camera" size={15} />}
          >
            Scan Receipt
          </Button>
        ) : null}
      </header>

      {/* Stepper Card */}
      <Card variant="outlined" padding="sm">
        <div className="mb-2.5 flex items-center justify-between gap-3">
          <Typography variant="overline" weight="bold" color="textTertiary">
            STEP {currentStep + 1} OF {STEP_LABELS.length}
          </Typography>
          <div className="flex items-center gap-2">
            {parsedAmount > 0 ? (
              <Badge variant="neutral" size="sm">
                {formatCurrency(parsedAmount, currency)}
              </Badge>
            ) : null}
            <Typography variant="caption" weight="bold" color="textPrimary">
              {STEP_LABELS[currentStep]}
            </Typography>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3" aria-label="Expense progress">
          {STEP_LABELS.map((label, idx) => {
            const isActive = idx === currentStep;
            const isDone = idx < currentStep;
            return (
              <React.Fragment key={label}>
                <button
                  type="button"
                  disabled={idx > currentStep}
                  aria-current={isActive ? 'step' : undefined}
                  aria-label={`${label}${isDone ? ', completed' : isActive ? ', current step' : ''}`}
                  onClick={() => {
                    if (idx < currentStep) setCurrentStep(idx);
                  }}
                  className="flex min-w-0 shrink-0 items-center gap-2 text-left enabled:cursor-pointer disabled:cursor-default"
                >
                  <motion.span
                    layout
                    className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold"
                    style={{
                      backgroundColor: isDone
                        ? 'var(--token-semantic-colors-feedback-success)'
                        : isActive
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-surface-sunken)',
                      color:
                        isDone || isActive
                          ? 'var(--token-semantic-colors-interaction-on-primary)'
                          : 'var(--token-semantic-colors-text-secondary)',
                      border:
                        isDone || isActive
                          ? 'none'
                          : '1px solid var(--token-semantic-colors-border-default)',
                    }}
                    transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                  >
                    {isDone ? <AppIcon name="check" size={14} /> : idx + 1}
                  </motion.span>
                  <Typography
                    variant="caption"
                    weight={isActive ? 'bold' : 'medium'}
                    color={isActive ? 'textPrimary' : 'textSecondary'}
                    className="hidden sm:block"
                  >
                    {label}
                  </Typography>
                </button>
                {idx < STEP_LABELS.length - 1 ? (
                  <div
                    className="relative h-1 min-w-2 flex-1 overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
                  >
                    <motion.div
                      className="absolute inset-y-0 left-0 rounded-full"
                      style={{ backgroundColor: 'var(--token-semantic-colors-feedback-success)' }}
                      initial={false}
                      animate={{ width: isDone ? '100%' : '0%' }}
                      transition={{ duration: prefersReducedMotion ? 0 : 0.24 }}
                    />
                  </div>
                ) : null}
              </React.Fragment>
            );
          })}
        </div>
      </Card>

      {awaitingClaimNotice ? (
        <div
          role="status"
          className="rounded-xl border px-3 py-3 text-sm space-y-1"
          style={{
            borderColor: 'var(--token-semantic-colors-feedback-warning-border)',
            backgroundColor: 'var(--token-semantic-colors-feedback-warning-background)',
            color: 'var(--token-semantic-colors-feedback-warning-text)',
          }}
        >
          <p className="font-semibold">
            {awaitingClaimNotice === 'linked'
              ? 'An awaiting payment claim references this expense'
              : 'This trip has an awaiting payment claim'}
          </p>
          <p>
            The split preview shows your edited allocation, not a confirmed change to a reported payment.
            Review the existing claim before saving. The server determines whether the edit can be accepted.
          </p>
          {awaitingClaimNotice === 'trip' ? (
            <p>The loaded settlement data does not establish a direct link to this expense.</p>
          ) : null}
          {expenseSettlement.isError || expenseSettlement.isFetching || expenseSettlement.data?.settlement?.isStale ? (
            <p>Based on the last loaded settlement snapshot; current status may have changed.</p>
          ) : null}
          <a href={`/settlements/${encodeURIComponent(selectedTripId)}`} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
            Review settlement in a new tab
          </a>
        </div>
      ) : editingExpenseId && (expenseSettlement.isLoading || expenseSettlement.isError || !Array.isArray(expenseSettlement.data?.settlement?.transactions)) ? (
        <Typography variant="caption" color="textSecondary" role="status">
          {expenseSettlement.isLoading ? 'Checking existing settlement claims…' : 'Settlement status unavailable; no claim status is confirmed by this preview.'}
        </Typography>
      ) : null}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={currentStep}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: 'easeOut' }}
        >
          {/* STEP 1: DETAILS & QUICK SPLIT */}
          {currentStep === 0 ? (
            <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-12">
              {/* Primary Compact Card */}
              <div className="min-w-0 space-y-3 lg:col-span-8">
                {/* Highlighted Required Essentials Card */}
                <Card
                  variant="outlined"
                  padding="md"
                  className="space-y-4 border-l-4"
                  style={{
                    borderColor:
                      amountError || titleError
                        ? 'var(--token-semantic-colors-feedback-danger)'
                        : isAmountValid && isTitleValid
                          ? "var(--token-semantic-colors-border-default) var(--token-semantic-colors-border-default) var(--token-semantic-colors-border-default) var(--token-semantic-colors-feedback-success)"
                          : "var(--token-semantic-colors-border-default) var(--token-semantic-colors-border-default) var(--token-semantic-colors-border-default) var(--token-semantic-colors-interaction-primary-default)",
                    }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Typography variant="subtitle" weight="bold" color="textPrimary">
                        Required details
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        Fill amount and name first to log in seconds.
                      </Typography>
                    </div>
                    <Badge
                      variant={
                        amountError || titleError
                          ? 'danger'
                          : isAmountValid && isTitleValid
                            ? 'success'
                            : 'info'
                      }
                      size="sm"
                    >
                      {isAmountValid && isTitleValid
                        ? 'Required complete'
                        : 'Required: Amount & Name'}
                    </Badge>
                  </div>

                  {/* Amount & Name Side-by-Side (Required First) */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                    <div className="space-y-1 sm:col-span-5">
                      <Input
                        ref={amountInputRef}
                        name="amountLocal"
                        label={`Amount (${amountCurrencyLabel})`}
                        type="number"
                        inputMode="decimal"
                        step={String(10 ** -exactDecimals)}
                        min="0"
                        placeholder={(0).toFixed(exactDecimals)}
                        value={amountLocal}
                        onChangeText={setAmountLocal}
                        onBlur={() => setTouchedAmount(true)}
                        error={amountError}
                        success={isAmountValid}
                        enterKeyHint="next"
                        required
                        className="text-xl font-extrabold tabular-nums"
                      />
                      {currency !== baseCurrency && isAmountValid ? (
                        <Typography variant="caption" color="textSecondary" className="tabular-nums">
                          {baseAmountPreview!==null ? `≈ ${formatCurrency(baseAmountPreview,baseCurrency)} (${baseCurrency})` : 'Base equivalent unavailable'}
                        </Typography>
                      ) : null}
                      {newExpenseRateUnavailable && <p role="status" className="text-xs font-semibold">Destination exchange rate unavailable. Set a valid rate in the stop details before saving.</p>}
                      {bookingPrefillUntouched && (!presetAmount || bookingPrefillMismatch) && <p role="status" className="text-xs font-semibold">{presetBookingCurrency==='unknown' ? 'Booking currency unavailable. Confirm the actual expense denomination and enter the amount.' : `Booking currency: ${presetBookingCurrency}. Choose a matching destination or enter the actual expense amount in the selected currency; no conversion was assumed.`}</p>}
                    </div>

                    <div className="sm:col-span-7">
                      <Input
                        ref={titleInputRef}
                        name="title"
                        label="Expense name"
                        placeholder="e.g. Dinner at Fisherman's Wharf"
                        value={title}
                        onChangeText={setTitle}
                        onBlur={() => setTouchedTitle(true)}
                        error={titleError}
                        success={isTitleValid}
                        enterKeyHint="done"
                        required
                      />
                    </div>
                  </div>

                  {mode === 'add' && !title.trim() && !presetTitle && !presetAmount && !presetBookingCurrency && !presetCategory && !presetNotes && (
                    <div className="space-y-1.5">
                      <Typography variant="caption" weight="semibold" color="textSecondary">
                        Quick expense · name and category only
                      </Typography>
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick expense templates">
                        {QUICK_EXPENSE_PRESETS.map((preset) => (
                          <Button
                            key={preset.id}
                            variant="outline"
                            size="sm"
                            type="button"
                            onClick={() => {
                              const draft = quickExpensePreset(preset.id, title, Boolean(presetTitle || presetAmount || presetBookingCurrency || presetCategory || presetNotes));
                              if (!draft) return;
                              setTitle(draft.title);
                              setCategory(draft.category);
                              amountInputRef.current?.focus();
                            }}
                          >
                            {preset.title}
                          </Button>
                        ))}
                      </div>
                      {trip?._id===selectedTripId&&user?._id&&<RecentExpensePicker tripId={selectedTripId} userId={user._id} paidBy={paidBy} members={activeMembers} onUse={(suggestion,useSplit)=>{
                        if(title.trim()||presetTitle||presetAmount||presetBookingCurrency||presetCategory||presetNotes)return;
                        const split=useSplit?reviewedRecentSplit(suggestion,activeMembers.map(member=>member.userId),paidBy,user._id):null;
                        if(useSplit&&!split)return;
                        setTitle(suggestion.title);setCategory(suggestion.category);
                        if(split){setSplitMethod(split.method);if(split.method==='equal')setEqualMemberIdsState(split.memberIds);}
                        amountInputRef.current?.focus();
                      }}/>}
                    </div>
                  )}

                  {/* Compact Category Strip */}
                  <div className="space-y-1.5">
                    <Typography variant="caption" weight="semibold" color="textSecondary">
                      Category
                    </Typography>
                    <div
                      className="flex flex-wrap gap-1.5"
                      role="group"
                      aria-label="Expense category"
                    >
                      {EXPENSE_CATEGORIES.map((cat) => {
                        const selected = category === cat.key;
                        return (
                          <button
                            key={cat.key}
                            type="button"
                            onClick={() => setCategory(cat.key)}
                            aria-pressed={selected}
                            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 border px-2.5 py-1.5 text-xs font-semibold transition-colors hover:bg-surface-muted"
                            style={{
                              borderRadius: 'var(--token-semantic-radii-pill)',
                              borderColor: selected
                                ? 'var(--token-semantic-colors-interaction-primary-default)'
                                : 'var(--token-semantic-colors-border-default)',
                              backgroundColor: selected
                                ? 'var(--token-semantic-colors-interaction-primary-soft)'
                                : 'var(--token-semantic-colors-surface-raised)',
                              color: selected
                                ? 'var(--token-semantic-colors-interaction-primary-default)'
                                : 'var(--token-semantic-colors-text-secondary)',
                            }}
                          >
                            <AppIcon
                              name={cat.icon}
                              size={14}
                              color={
                                selected
                                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                                  : 'var(--token-semantic-colors-text-secondary)'
                              }
                            />
                            <span>{cat.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Stop & Paid By */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label
                        htmlFor={paidBySelectId}
                        className="block font-semibold"
                        style={{
                          fontSize: 'var(--token-semantic-typography-caption-size)',
                          color: 'var(--token-semantic-colors-text-secondary)',
                        }}
                      >
                        Paid by
                      </label>
                      <select
                        id={paidBySelectId}
                        name="paidBy"
                        value={effectivePaidBy}
                        onChange={(e) => setPaidBy(e.target.value)}
                        required
                        className="w-full border px-3 py-2"
                        style={TOKEN_SELECT_STYLE}
                      >
                        {activeMembers.map((member) => (
                          <option key={member.userId} value={member.userId}>
                            {member.displayName}
                            {member.userId === user?._id ? ' (You)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor={stopSelectId}
                        className="block font-semibold"
                        style={{
                          fontSize: 'var(--token-semantic-typography-caption-size)',
                          color: 'var(--token-semantic-colors-text-secondary)',
                        }}
                      >
                        Stop & currency
                      </label>
                      <select
                        id={stopSelectId}
                        name="stopId"
                        value={effectiveStopId}
                        onChange={(e) => setStopId(e.target.value)}
                        disabled={mode==='edit'}
                        required
                        className="w-full border px-3 py-2"
                        style={TOKEN_SELECT_STYLE}
                      >
                        {effectiveStopId && !stopOptions.some(option=>option.id===effectiveStopId) ? (
                          <option value={effectiveStopId} disabled>Original or selected destination unavailable</option>
                        ) : null}
                        {stopOptions.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      {mode==='edit' ? <p className="text-xs text-secondary">This expense keeps its original destination, currency and exchange rate.</p> : null}
                    </div>
                  </div>

                  {/* Quick Inline Split Bar */}
                  <div
                    className="space-y-2 border-t pt-3"
                    style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Typography variant="caption" weight="semibold" color="textSecondary">
                        Quick split
                      </Typography>
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Split method">
                        {SPLIT_METHODS.map((item) => {
                          const selected = splitMethod === item.key;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => {
                                setSplitMethod(item.key);
                                if (
                                  item.key === 'percentage' ||
                                  item.key === 'exact' ||
                                  item.key === 'shares'
                                ) {
                                  if (isAmountValid && isTitleValid) setCurrentStep(1);
                                }
                              }}
                              className="cursor-pointer border px-2.5 py-1 text-xs font-semibold transition-colors hover:bg-surface-muted"
                              style={{
                                borderRadius: 'var(--token-semantic-radii-pill)',
                                borderColor: selected
                                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                                  : 'var(--token-semantic-colors-border-default)',
                                backgroundColor: selected
                                  ? 'var(--token-semantic-colors-interaction-primary-soft)'
                                  : 'var(--token-semantic-colors-surface-raised)',
                                color: selected
                                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                                  : 'var(--token-semantic-colors-text-secondary)',
                              }}
                            >
                              {item.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {splitMethod === 'equal' && activeMembers.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {activeMembers.map((member) => {
                          const checked = equalMemberIds.includes(member.userId);
                          return (
                            <button
                              key={member.userId}
                              type="button"
                              aria-pressed={checked}
                              onClick={() => handleToggleEqualMember(member.userId)}
                              className="inline-flex cursor-pointer items-center gap-1 border px-2.5 py-1 text-xs font-medium transition-colors"
                              style={{
                                borderRadius: 'var(--token-semantic-radii-pill)',
                                borderColor: checked
                                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                                  : 'var(--token-semantic-colors-border-subtle)',
                                backgroundColor: checked
                                  ? 'var(--token-semantic-colors-interaction-primary-soft)'
                                  : 'var(--token-semantic-colors-surface-sunken)',
                                color: checked
                                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                                  : 'var(--token-semantic-colors-text-tertiary)',
                              }}
                            >
                              {checked ? <AppIcon name="check" size={12} /> : null}
                              <span>{member.displayName}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}

                    {splitMethod === 'percentage' || splitMethod === 'exact' || splitMethod === 'shares' ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Typography variant="caption" color="textSecondary">
                          {canContinueStep1
                            ? `Custom ${splitMethod} split balanced.`
                            : `Finish ${splitMethod} shares before saving.`}
                        </Typography>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleNext}
                          rightIcon={<AppIcon name="chevron-right" size={14} />}
                        >
                          Edit {splitMethod} shares
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </Card>

                {/* Collapsible Secondary Fields (Content-First Noise Reduction) */}
                <details
                  open={showMoreOptions}
                  onToggle={(event) => setShowMoreOptions(event.currentTarget.open)}
                  className="border p-3"
                  style={{
                    borderRadius: 'var(--token-semantic-radii-card)',
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                  }}
                >
                  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                    <span style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                      Optional details · Date, location, notes &amp; tags
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="neutral" size="sm">
                        {dateStr}
                      </Badge>
                      {locationName || hasCoordinates ? (
                        <Badge variant="success" size="sm">
                          📍 {locationName || 'GPS attached'}
                        </Badge>
                      ) : null}
                      {tags.length > 0 ? (
                        <Badge variant="info" size="sm">
                          {tags.length} {tags.length === 1 ? 'tag' : 'tags'}
                        </Badge>
                      ) : null}
                    </span>
                  </summary>

                  <div className="mt-4 space-y-4">
                    {/* Date & Location */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Input
                        name="date"
                        label="Date"
                        type="date"
                        value={dateStr}
                        onChangeText={setDateStr}
                      />

                      <div ref={locationBoxRef} className="relative space-y-1.5">
                        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
                          <Input
                            name="locationName"
                            label="Location (Optional)"
                            placeholder="e.g. Old Quarter, Hanoi"
                            value={locationName}
                            onChangeText={(value) => {
                              setLocationName(value);
                              setLatitude('');
                              setLongitude('');
                              setLocationMeta({ source: 'manual' });
                              setLocationSuggestions([]);
                              setIsSearchingLocations(false);
                              setLocationSearchError(false);
                              setHasSearchedLocations(false);
                            }}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            title="Use current location"
                            aria-label="Use current location"
                            isLoading={isLocating}
                            onClick={handleUseCurrentLocation}
                            leftIcon={<AppIcon name="map-pin" size={14} />}
                            className="shrink-0"
                          >
                            GPS
                          </Button>
                        </div>

                        {hasCoordinates || locationName ? (
                          <div className="flex items-center justify-between gap-2">
                            {hasCoordinates ? (
                              <Badge variant="success" size="sm">
                                Coordinates attached
                              </Badge>
                            ) : (
                              <span />
                            )}
                            <button
                              type="button"
                              onClick={handleClearLocation}
                              className="cursor-pointer text-xs font-medium hover:underline"
                              style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                            >
                              Clear location
                            </button>
                          </div>
                        ) : null}

                        {isLocationDropdownOpen ? (
                          <div
                            role="listbox"
                            aria-label="Location suggestions"
                            className="absolute inset-x-0 top-full mt-1 overflow-hidden border"
                            style={{
                              zIndex: 'var(--token-semantic-z-index-dropdown)',
                              borderRadius: 'var(--token-semantic-radii-control)',
                              borderColor: 'var(--token-semantic-colors-border-default)',
                              backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                              boxShadow: 'var(--token-semantic-shadows-raised)',
                            }}
                          >
                            {isSearchingLocations ? (
                              <p
                                className="px-3 py-2 text-xs"
                                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                              >
                                Searching places…
                              </p>
                            ) : null}

                            {locationSuggestions.map((location, index) => {
                              const locationLabel = getLocationLabel(location);
                              const placeDetails = [
                                location.city,
                                location.state,
                                location.country,
                              ]
                                .filter(Boolean)
                                .join(', ');

                              return (
                                <button
                                  key={`${locationLabel}-${location.lat}-${location.lng}-${index}`}
                                  type="button"
                                  onClick={() => {
                                    setLocationName(locationLabel);
                                    setLatitude(String(location.lat));
                                    setLongitude(String(location.lng));
                                    setLocationMeta({
                                      address: placeDetails || locationLabel,
                                      placeName: locationLabel,
                                      city: location.city,
                                      country: location.country,
                                      source: 'manual',
                                    });
                                    setShowCoordinates(true);
                                    setLocationSuggestions([]);
                                    setLocationSearchError(false);
                                    setHasSearchedLocations(false);
                                  }}
                                  className="flex w-full cursor-pointer items-start gap-2 border-b px-3 py-2.5 text-left text-sm transition-colors last:border-b-0 hover:bg-surface-muted"
                                  style={{
                                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                                    color: 'var(--token-semantic-colors-text-primary)',
                                  }}
                                >
                                  <AppIcon
                                    name="map-pin"
                                    size={15}
                                    color="var(--token-semantic-colors-interaction-primary-default)"
                                  />
                                  <span className="min-w-0">
                                    <span className="block truncate font-medium">
                                      {locationLabel}
                                    </span>
                                    {placeDetails && placeDetails !== locationLabel ? (
                                      <span
                                        className="block truncate text-xs"
                                        style={{
                                          color: 'var(--token-semantic-colors-text-secondary)',
                                        }}
                                      >
                                        {placeDetails}
                                      </span>
                                    ) : null}
                                  </span>
                                </button>
                              );
                            })}

                            {locationSearchError ? (
                              <p
                                role="status"
                                className="px-3 py-2 text-xs"
                                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                              >
                                Place search is unavailable. You can still use GPS or enter coordinates.
                              </p>
                            ) : null}

                            {hasSearchedLocations &&
                            !isSearchingLocations &&
                            !locationSearchError &&
                            locationSuggestions.length === 0 ? (
                              <p
                                role="status"
                                className="px-3 py-2 text-xs"
                                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                              >
                                No matching places found.
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {/* Collapsible Coordinates */}
                    <details
                      open={showCoordinates}
                      onToggle={(event) => setShowCoordinates(event.currentTarget.open)}
                      className="border p-3"
                      style={{
                        borderRadius: 'var(--token-semantic-radii-control)',
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      <summary
                        className="cursor-pointer text-xs font-semibold"
                        style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                      >
                        Precise map coordinates (Optional)
                      </summary>
                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Input
                          name="latitude"
                          label="Latitude"
                          type="number"
                          step="any"
                          placeholder="e.g. 21.0285"
                          value={latitude}
                          onChangeText={(value) => {
                            setLatitude(value);
                            setLocationMeta((prev) => ({ ...prev, source: 'manual' }));
                            setLocationSuggestions([]);
                            setIsSearchingLocations(false);
                            setLocationSearchError(false);
                            setHasSearchedLocations(false);
                          }}
                        />
                        <Input
                          name="longitude"
                          label="Longitude"
                          type="number"
                          step="any"
                          placeholder="e.g. 105.8542"
                          value={longitude}
                          onChangeText={(value) => {
                            setLongitude(value);
                            setLocationMeta((prev) => ({ ...prev, source: 'manual' }));
                            setLocationSuggestions([]);
                            setIsSearchingLocations(false);
                            setLocationSearchError(false);
                            setHasSearchedLocations(false);
                          }}
                        />
                      </div>
                    </details>

                    <Input
                      name="notes"
                      label="Notes (Optional)"
                      placeholder="Receipt number, table note, or context..."
                      value={protectedNote ? '' : notes}
                      disabled={protectedNote}
                      onChangeText={(value)=>{setNotesTouched(true);setNotes(value);}}
                    />
                    {protectedNote ? <p role="status" className="text-xs">This note is protected and will be left unchanged.</p> : null}

                    {/* Tags */}
                    <div className="space-y-2">
                      <Typography variant="caption" weight="semibold" color="textSecondary">
                        Tags
                      </Typography>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_TAGS.map((tag) => {
                          const active = tags.includes(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              aria-pressed={active}
                              onClick={() => handleToggleTag(tag)}
                              className="cursor-pointer border px-3 py-1 text-xs font-medium transition-colors hover:bg-surface-muted"
                              style={{
                                borderRadius: 'var(--token-semantic-radii-pill)',
                                borderColor: active
                                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                                  : 'var(--token-semantic-colors-border-default)',
                                backgroundColor: active
                                  ? 'var(--token-semantic-colors-interaction-primary-soft)'
                                  : 'var(--token-semantic-colors-surface-raised)',
                                color: active
                                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                                  : 'var(--token-semantic-colors-text-secondary)',
                              }}
                            >
                              #{tag}
                            </button>
                          );
                        })}
                        {tags
                          .filter((tag) => !QUICK_TAGS.includes(tag))
                          .map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => handleToggleTag(tag)}
                              className="cursor-pointer border px-3 py-1 text-xs font-medium"
                              style={{
                                borderRadius: 'var(--token-semantic-radii-pill)',
                                borderColor:
                                  'var(--token-semantic-colors-interaction-primary-default)',
                                backgroundColor:
                                  'var(--token-semantic-colors-interaction-primary-soft)',
                                color: 'var(--token-semantic-colors-interaction-primary-default)',
                              }}
                            >
                              #{tag} ×
                            </button>
                          ))}
                      </div>
                      <div
                        className="flex flex-col gap-2 sm:flex-row sm:items-center"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomTag();
                          }
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <Input
                            placeholder="Add custom tag and press Enter..."
                            value={tagDraft}
                            onChangeText={setTagDraft}
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleAddCustomTag}
                          className="self-start sm:self-auto"
                        >
                          Add Tag
                        </Button>
                      </div>
                    </div>
                  </div>
                </details>
              </div>

              {/* Right Sticky Rail: Auto-GPS + Trip Context + Live Split */}
              <aside className="space-y-3 lg:sticky lg:top-4 lg:col-span-4">
                <Card variant="outlined" padding="md" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center"
                        style={{
                          borderRadius: 'var(--token-semantic-radii-control)',
                          backgroundColor:
                            'var(--token-semantic-colors-interaction-primary-soft)',
                          color: 'var(--token-semantic-colors-interaction-primary-default)',
                        }}
                      >
                        <AppIcon name="briefcase" size={16} />
                      </span>
                      <div className="min-w-0">
                        <Typography variant="caption" color="textTertiary">
                          Trip ledger
                        </Typography>
                        <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
                          {trip?.title || 'Select a trip'}
                        </Typography>
                      </div>
                    </div>

                    {mode === 'add' && availableTrips.length > 1 ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowTripModal(true)}
                        rightIcon={<AppIcon name="chevron-down" size={14} />}
                      >
                        Change
                      </Button>
                    ) : null}
                  </div>

                  {/* Auto GPS Location Bar */}
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 border px-2.5 py-2"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <AppIcon
                        name="map-pin"
                        size={14}
                        color={
                          hasCoordinates
                            ? 'var(--token-semantic-colors-feedback-success)'
                            : 'var(--token-semantic-colors-text-secondary)'
                        }
                      />
                      <span
                        className="truncate text-xs font-medium"
                        style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                      >
                        {isLocating
                          ? 'Detecting GPS location…'
                          : locationName
                            ? locationName
                            : hasCoordinates
                              ? `GPS attached (${Number.parseFloat(latitude).toFixed(3)}, ${Number.parseFloat(longitude).toFixed(3)})`
                              : gpsPermissionState === 'denied'
                                ? 'Location blocked in browser'
                                : 'Auto-tag GPS location'}
                      </span>
                    </div>

                    {hasCoordinates || locationName ? (
                      <button
                        type="button"
                        onClick={handleClearLocation}
                        className="cursor-pointer text-xs font-semibold hover:underline"
                        style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                      >
                        Clear
                      </button>
                    ) : gpsPermissionState !== 'unsupported' && gpsPermissionState !== 'denied' ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        isLoading={isLocating}
                        onClick={handleUseCurrentLocation}
                      >
                        {gpsPermissionState === 'granted' ? 'Refresh GPS' : 'Allow GPS'}
                      </Button>
                    ) : null}
                  </div>

                  {/* Live Split Preview Summary */}
                  {previewSplits.length > 0 ? (
                    <div
                      className="space-y-1.5 border-t pt-2.5"
                      style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Typography variant="caption" weight="semibold" color="textSecondary">
                          Split preview ({splitMethod})
                        </Typography>
                        <Typography
                          variant="caption"
                          weight="bold"
                          color="textPrimary"
                          className="tabular-nums"
                        >
                          {formatCurrency(parsedAmount, currency)}
                        </Typography>
                      </div>
                      <div className="space-y-1">
                        {previewSplits.slice(0, 4).map((row) => (
                          <div
                            key={row.userId}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <span
                              className="truncate"
                              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                            >
                              {row.displayName}
                              {row.userId === effectivePaidBy ? ' (Paid)' : ''}
                            </span>
                            <span
                              className="shrink-0 font-semibold tabular-nums"
                              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                            >
                              {formatCurrency(row.amountLocal, currency)}
                            </span>
                          </div>
                        ))}
                        {previewSplits.length > 4 ? (
                          <Typography variant="caption" color="textTertiary">
                            +{previewSplits.length - 4} more people
                          </Typography>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </Card>
              </aside>
            </div>
          ) : null}

          {/* STEP 2: SPLIT CONFIGURATION */}
          {currentStep === 1 ? (
            <div className="space-y-4">
              <Card variant="outlined" padding="md" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Typography variant="subtitle" weight="bold" color="textPrimary">
                      Choose how to split
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {SPLIT_METHODS.find((m) => m.key === splitMethod)?.description}
                    </Typography>
                  </div>
                  <Badge variant="neutral" size="sm">
                    Total: {formatCurrency(parsedAmount, currency)}
                  </Badge>
                </div>

                <div
                  className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
                  role="group"
                  aria-label="Split method"
                >
                  {SPLIT_METHODS.map((item) => {
                    const selected = splitMethod === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setSplitMethod(item.key)}
                        aria-pressed={selected}
                        className="flex min-h-11 cursor-pointer items-center justify-center gap-2 border px-3 py-2 text-center text-xs font-semibold transition-colors hover:bg-surface-muted"
                        style={{
                          borderRadius: 'var(--token-semantic-radii-control)',
                          borderColor: selected
                            ? 'var(--token-semantic-colors-interaction-primary-default)'
                            : 'var(--token-semantic-colors-border-default)',
                          backgroundColor: selected
                            ? 'var(--token-semantic-colors-interaction-primary-soft)'
                            : 'var(--token-semantic-colors-surface-raised)',
                          color: selected
                            ? 'var(--token-semantic-colors-interaction-primary-default)'
                            : 'var(--token-semantic-colors-text-secondary)',
                        }}
                      >
                        <span>{item.label}</span>
                        {selected ? <AppIcon name="check" size={14} /> : null}
                      </button>
                    );
                  })}
                </div>
              </Card>

              <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-12">
                {/* Allocation Controls */}
                <Card variant="outlined" padding="md" className="min-w-0 space-y-3 lg:col-span-7">
                  {splitMethod === 'personal' ? (
                    <div
                      className="flex items-start gap-3 border p-4"
                      style={{
                        borderRadius: 'var(--token-semantic-radii-control)',
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      <AppIcon
                        name="wallet"
                        size={18}
                        color="var(--token-semantic-colors-interaction-primary-default)"
                      />
                      <div className="space-y-1">
                        <Typography variant="bodySm" weight="semibold" color="textPrimary">
                          Personal expense ({formatCurrency(parsedAmount, currency)})
                        </Typography>
                        <Typography variant="caption" color="textSecondary">
                          Recorded solely under <strong>{payerName}</strong>. No balances will be
                          created with other trip members.
                        </Typography>
                      </div>
                    </div>
                  ) : null}

                  {splitMethod === 'equal' ? (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Typography variant="caption" weight="semibold" color="textSecondary">
                          Select Members ({equalMemberIds.length}/{activeMembers.length})
                        </Typography>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setEqualMemberIdsState(
                              equalMemberIds.length === activeMembers.length
                                ? []
                                : activeMembers.map((m) => m.userId),
                            )
                          }
                        >
                          {equalMemberIds.length === activeMembers.length
                            ? 'Deselect All'
                            : 'Select All'}
                        </Button>
                      </div>

                      {activeMembers.map((member) => {
                        const checked = equalMemberIds.includes(member.userId);
                        const shareAmt = checked ? previewAmountByUserId[member.userId] ?? 0 : 0;
                        return (
                          <button
                            key={member.userId}
                            type="button"
                            aria-pressed={checked}
                            onClick={() => handleToggleEqualMember(member.userId)}
                            className="flex w-full cursor-pointer items-center justify-between gap-3 border p-3 text-left transition-colors hover:bg-surface-muted"
                            style={{
                              borderRadius: 'var(--token-semantic-radii-control)',
                              borderColor: checked
                                ? 'var(--token-semantic-colors-interaction-primary-default)'
                                : 'var(--token-semantic-colors-border-subtle)',
                              backgroundColor: checked
                                ? 'var(--token-semantic-colors-interaction-primary-soft)'
                                : 'var(--token-semantic-colors-surface-raised)',
                            }}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                                style={{
                                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                                  color: 'var(--token-semantic-colors-text-primary)',
                                }}
                              >
                                {getInitials(member.displayName)}
                              </span>
                              <div className="min-w-0">
                                <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                                  {member.displayName}
                                </Typography>
                                {member.userId === effectivePaidBy ? (
                                  <Typography variant="caption" color="textTertiary">
                                    Payer
                                  </Typography>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-3">
                              {checked && parsedAmount > 0 ? (
                                <span
                                  className="text-xs font-bold tabular-nums"
                                  style={{
                                    ...NUMERIC_STYLE,
                                    color: 'var(--token-semantic-colors-text-primary)',
                                  }}
                                >
                                  {formatCurrency(shareAmt, currency)}
                                </span>
                              ) : null}
                              <span
                                className="flex h-6 w-6 items-center justify-center rounded-full"
                                style={{
                                  backgroundColor: checked
                                    ? 'var(--token-semantic-colors-interaction-primary-default)'
                                    : 'var(--token-semantic-colors-surface-sunken)',
                                  color: checked
                                    ? 'var(--token-semantic-colors-interaction-on-primary)'
                                    : 'var(--token-semantic-colors-text-tertiary)',
                                }}
                              >
                                <AppIcon name="check" size={14} />
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}

                  {splitMethod === 'percentage' ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Typography variant="caption" weight="semibold" color="textSecondary">
                            Percentages (Target: 100%)
                          </Typography>
                          <Badge
                            variant={
                              percentIsValid
                                ? 'success'
                                : !percentageInputsValid || remainingPercent < 0
                                  ? 'danger'
                                  : 'warning'
                            }
                            size="sm"
                          >
                            {percentIsValid
                              ? '100% Balanced'
                              : !percentageInputsValid ? 'Invalid percentage' : remainingPercent > 0
                                ? `${remainingPercent.toFixed(2)}% left`
                                : `Over by ${Math.abs(remainingPercent).toFixed(2)}%`}
                          </Badge>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleDistributePercentagesEvenly}
                        >
                          Split evenly
                        </Button>
                      </div>

                      {!percentIsValid && parsedAmount > 0 ? (
                        <div
                          className="rounded-xl border px-3 py-2 text-xs font-medium"
                          style={{
                            borderColor: 'var(--token-semantic-colors-feedback-warning-border)',
                            backgroundColor: 'var(--token-semantic-colors-feedback-warning-background)',
                            color: 'var(--token-semantic-colors-feedback-warning-text)',
                          }}
                        >
                          {!percentageInputsValid
                            ? 'Enter a percentage from 0 to 100 for each member.'
                            : remainingPercent > 0
                            ? `${formatCurrency((parsedAmount * remainingPercent) / 100, currency)} unallocated (${remainingPercent.toFixed(2)}% remaining). Percentages must total 100% before continuing.`
                            : `Allocated total exceeds ${formatCurrency(parsedAmount, currency)} by ${formatCurrency((parsedAmount * Math.abs(remainingPercent)) / 100, currency)} (${Math.abs(remainingPercent).toFixed(2)}% over). Percentages must total 100%.`}
                        </div>
                      ) : null}

                      {activeMembers.map((member) => (
                        <div
                          key={member.userId}
                          className="flex items-center justify-between gap-3 border p-3"
                          style={{
                            borderRadius: 'var(--token-semantic-radii-control)',
                            borderColor: 'var(--token-semantic-colors-border-subtle)',
                            backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                          }}
                        >
                          <div className="min-w-0">
                            <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                              {member.displayName}
                            </Typography>
                            <Typography variant="caption" color="textTertiary" className="tabular-nums">
                              {percentageInputsValid ? formatCurrency(previewAmountByUserId[member.userId] ?? 0, currency) : '—'}
                            </Typography>
                          </div>
                          <div className="w-28 shrink-0">
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              max="100"
                              value={percentageByMember[member.userId] ?? '0'}
                              aria-label={`Percentage for ${member.displayName}`}
                              error={parsePercentageInput(percentageByMember[member.userId] ?? '') === null ? 'Use 0–100' : undefined}
                              onChangeText={(val) =>
                                setPercentageByMember((prev) => ({
                                  ...prev,
                                  [member.userId]: val,
                                }))
                              }
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {splitMethod === 'exact' ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Typography variant="caption" weight="semibold" color="textSecondary">
                            Exact Amounts ({currency})
                          </Typography>
                          <Badge
                            variant={
                              exactIsValid
                                ? 'success'
                                : remainingExact < 0
                                  ? 'danger'
                                  : 'warning'
                            }
                            size="sm"
                          >
                            {exactIsValid
                              ? 'Balanced'
                              : Math.abs(remainingExact) < 0.5 / 10 ** exactDecimals
                                ? 'Check precision'
                                : remainingExact > 0
                                ? `${formatCurrency(remainingExact, currency)} left`
                                : `Over by ${formatCurrency(Math.abs(remainingExact), currency)}`}
                          </Badge>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleDistributeExactEvenly}
                        >
                          Split evenly
                        </Button>
                      </div>

                      {!exactIsValid && parsedAmount > 0 ? (
                        <p role="status">
                          Enter nonnegative shares with up to {exactDecimals} decimal places
                          that total {parsedAmount.toFixed(exactDecimals)} {currency}.
                        </p>
                      ) : null}

                      {activeMembers.map((member) => (
                        <div
                          key={member.userId}
                          className="flex items-center justify-between gap-3 border p-3"
                          style={{
                            borderRadius: 'var(--token-semantic-radii-control)',
                            borderColor: 'var(--token-semantic-colors-border-subtle)',
                            backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                          }}
                        >
                          <div className="min-w-0">
                            <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                              {member.displayName}
                            </Typography>
                            {remainingExact >= 0.5 / 10 ** exactDecimals ? (
                              <button
                                type="button"
                                onClick={() => handleFillRemainingExact(member.userId)}
                                className="cursor-pointer text-xs font-semibold hover:underline"
                                style={{ color: 'var(--token-semantic-colors-text-link)' }}
                              >
                                + Assign remaining ({formatCurrency(remainingExact, currency)})
                              </button>
                            ) : null}
                          </div>
                          <div className="w-32 shrink-0">
                            <Input
                              type="number"
                              step={String(10 ** -exactDecimals)}
                              min="0"
                              value={exactByMember[member.userId] ?? '0'}
                              onChangeText={(val) =>
                                setExactByMember((prev) => ({
                                  ...prev,
                                  [member.userId]: val,
                                }))
                              }
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {splitMethod === 'shares' ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Typography variant="caption" weight="semibold" color="textSecondary">
                            Share Units Per Member
                          </Typography>
                          <Badge variant={sharesAreValid && totalShares > 0 ? 'info' : 'warning'} size="sm">
                            {sharesAreValid ? `${totalShares} total ${totalShares === 1 ? 'share' : 'shares'}` : 'Invalid share units'}
                          </Badge>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleResetShares}
                        >
                          Reset to 1x
                        </Button>
                      </div>

                      <Typography variant="caption" color="textSecondary">
                        {SHARE_WEIGHT_HELP}
                      </Typography>
                      {activeMembers.map((member) => {
                        const rawWeight = sharesByMember[member.userId] ?? '1';
                        const unitCount = parseShareWeight(rawWeight);
                        return (
                          <div
                            key={member.userId}
                            className="flex items-center justify-between gap-3 border p-3"
                            style={{
                              borderRadius: 'var(--token-semantic-radii-control)',
                              borderColor: 'var(--token-semantic-colors-border-subtle)',
                              backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                            }}
                          >
                            <div className="min-w-0">
                              <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                                {member.displayName}
                              </Typography>
                              <Typography variant="caption" color="textTertiary" className="tabular-nums">
                                {sharesAreValid && totalShares > 0 ? formatCurrency(previewAmountByUserId[member.userId] ?? 0, currency) : '—'}
                              </Typography>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                aria-label={`Decrease shares for ${member.displayName}`}
                                disabled={unitCount === null || unitCount <= 0}
                                onClick={() => handleStepShares(member.userId, -1)}
                                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center border font-bold transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
                                style={{
                                  borderRadius: 'var(--token-semantic-radii-control)',
                                  borderColor: 'var(--token-semantic-colors-border-default)',
                                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                                  color: 'var(--token-semantic-colors-text-primary)',
                                }}
                              >
                                −
                              </button>
                              <div className="w-28 sm:w-32">
                                <Input
                                  type="number"
                                  step="0.001"
                                  min="0"
                                  max={MAX_SHARE_WEIGHT}
                                  value={rawWeight}
                                  aria-label={`Share units for ${member.displayName}`}
                                  error={unitCount === null ? 'Use up to 3 decimals within the allowed range' : undefined}
                                  onChangeText={(val) =>
                                    setSharesByMember((prev) => ({
                                      ...prev,
                                      [member.userId]: val,
                                    }))
                                  }
                                  className="text-center tabular-nums"
                                />
                              </div>
                              <button
                                type="button"
                                aria-label={`Increase shares for ${member.displayName}`}
                                disabled={stepShareWeight(rawWeight, 1) === null}
                                onClick={() => handleStepShares(member.userId, 1)}
                                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center border font-bold transition-colors hover:bg-surface-muted"
                                style={{
                                  borderRadius: 'var(--token-semantic-radii-control)',
                                  borderColor: 'var(--token-semantic-colors-border-default)',
                                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                                  color: 'var(--token-semantic-colors-text-primary)',
                                }}
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </Card>

                {/* Live Split Preview */}
                <Card
                  variant="outlined"
                  padding="md"
                  className="min-w-0 space-y-3 lg:sticky lg:top-4 lg:col-span-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <Typography variant="subtitle" weight="bold" color="textPrimary">
                        Split preview
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        {previewSplits.length}{' '}
                        {previewSplits.length === 1 ? 'person' : 'people'} · {splitMethod}
                      </Typography>
                    </div>
                    <Badge variant="neutral" size="sm">
                      {formatCurrency(parsedAmount, currency)}
                    </Badge>
                  </div>

                  {previewSplits.length === 0 ? (
                    <Typography variant="caption" color="textTertiary">
                      Select at least one member to preview individual shares.
                    </Typography>
                  ) : (
                    <div className="space-y-2.5">
                      {previewSplits.map((row) => {
                        const sharePct =
                          parsedAmount > 0
                            ? Math.max(0, Math.min(100, (row.amountLocal / parsedAmount) * 100))
                            : 0;
                        const isPayer = row.userId === effectivePaidBy;
                        return (
                          <div
                            key={row.userId}
                            className="space-y-1.5 border-b pb-2.5 last:border-b-0 last:pb-0"
                            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                          >
                            <div className="flex min-w-0 items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                                  {row.displayName}
                                </Typography>
                                {isPayer ? (
                                  <Badge variant="info" size="sm">
                                    Paid
                                  </Badge>
                                ) : null}
                              </div>
                              <div className="shrink-0 text-right tabular-nums" style={NUMERIC_STYLE}>
                                <Typography variant="bodySm" weight="bold" color="textPrimary">
                                  {formatCurrency(row.amountLocal, currency)}
                                </Typography>
                                {currency !== baseCurrency ? (
                                  <Typography variant="caption" color="textTertiary">
                                    ≈ {formatCurrency(row.amountBase, baseCurrency)}
                                  </Typography>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <div
                                className="h-1.5 flex-1 overflow-hidden rounded-full"
                                style={{
                                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                                }}
                              >
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{
                                    width: `${sharePct}%`,
                                    backgroundColor:
                                      'var(--token-semantic-colors-interaction-primary-default)',
                                  }}
                                />
                              </div>
                              <span
                                className="shrink-0 text-[11px] font-medium tabular-nums"
                                style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                              >
                                {row.shares !== undefined
                                  ? `${row.shares}x`
                                  : `${Math.round(sharePct)}%`}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              </div>
            </div>
          ) : null}

          {/* STEP 3: REVIEW & SAVE */}
          {currentStep === 2 ? (
            <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-12">
              <Card variant="outlined" padding="lg" className="min-w-0 space-y-4 lg:col-span-7">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="info" size="sm">
                        {category.toUpperCase()}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(0)}
                        className="cursor-pointer text-xs font-semibold hover:underline"
                        style={{ color: 'var(--token-semantic-colors-text-link)' }}
                      >
                        Edit details
                      </button>
                    </div>
                    <Typography variant="h2" weight="bold" color="textPrimary" className="break-words">
                      {title}
                    </Typography>
                  </div>

                  <div className="shrink-0 text-right tabular-nums" style={NUMERIC_STYLE}>
                    <Typography variant="h2" weight="bold" color="textPrimary">
                      {formatCurrency(parsedAmount, currency)}
                    </Typography>
                    {currency !== baseCurrency ? (
                      <Typography variant="caption" color="textSecondary">
                        {baseAmountPreview!==null ? `≈ ${formatCurrency(baseAmountPreview,baseCurrency)}` : 'Base equivalent unavailable'}
                      </Typography>
                    ) : null}
                  </div>
                </div>

                <div
                  className="grid grid-cols-1 gap-2.5 border-t pt-4 sm:grid-cols-3"
                  style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                >
                  {[
                    {
                      label: 'TRIP & STOP',
                      value: `${trip?.title || 'Trip'} · ${selectedStopOption?.displayName || 'General'}`,
                    },
                    { label: 'PAID BY', value: payerName },
                    { label: 'DATE', value: dateStr },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="min-w-0 border px-3 py-2"
                      style={{
                        borderRadius: 'var(--token-semantic-radii-control)',
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      <Typography variant="overline" color="textTertiary">
                        {item.label}
                      </Typography>
                      <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                        {item.value}
                      </Typography>
                    </div>
                  ))}
                </div>

                {locationName ? (
                  <div
                    className="flex items-center gap-1.5 text-sm"
                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                  >
                    <AppIcon
                      name="map-pin"
                      size={14}
                      color="var(--token-semantic-colors-interaction-primary-default)"
                    />
                    <span>{locationName}</span>
                  </div>
                ) : null}

                {notes ? (
                  <div
                    className="border p-3"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    }}
                  >
                    <Typography variant="caption" color="textTertiary" className="block mb-0.5">
                      Notes
                    </Typography>
                    <Typography variant="bodySm" color="textSecondary">
                      {notes}
                    </Typography>
                  </div>
                ) : null}

                {tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((t) => (
                      <Badge key={t} variant="info" size="sm">
                        #{t}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </Card>

              <Card variant="outlined" padding="md" className="min-w-0 space-y-3 lg:col-span-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Typography variant="subtitle" weight="bold" color="textPrimary">
                      Split summary
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {splitMethod} split · {previewSplits.length}{' '}
                      {previewSplits.length === 1 ? 'person' : 'people'}
                    </Typography>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCurrentStep(1)}
                    className="cursor-pointer text-xs font-semibold hover:underline"
                    style={{ color: 'var(--token-semantic-colors-text-link)' }}
                  >
                    Edit split
                  </button>
                </div>

                <div className="space-y-1">
                  {previewSplits.map((row) => (
                    <div
                      key={row.userId}
                      className="flex min-w-0 items-center justify-between gap-3 border-b py-2.5 last:border-b-0"
                      style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Typography variant="bodySm" weight="medium" color="textPrimary" truncate>
                          {row.displayName}
                        </Typography>
                        {row.userId === effectivePaidBy ? (
                          <Badge variant="success" size="sm">
                            Paid
                          </Badge>
                        ) : null}
                      </div>
                      <Typography
                        variant="bodySm"
                        weight="bold"
                        color="textPrimary"
                        className="shrink-0 tabular-nums"
                      >
                        {formatCurrency(row.amountLocal, currency)}
                      </Typography>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          ) : null}
        </motion.div>
      </AnimatePresence>

      {/* Solid Footer Action Bar */}
      <Card variant="outlined" padding="sm">
        {rateReviewRequired ? (
          <div role="alert" className="space-y-2 rounded-lg border border-red-400 p-3 text-sm text-red-800 dark:text-red-200">
            <p><strong>Destination rate review required.</strong> The rate or currency changed or could not be verified. Your draft is still here. Refresh and review the local/base amount before saving again.</p>
            {rateConflict ? <p>Previously reviewed: {reviewedRateLabel(rateConflict)}</p> : null}
            {rateRefreshError ? <p>{rateRefreshError}</p> : null}
            <Button type="button" variant="outline" size="sm" isLoading={refreshingRate} disabled={refreshingRate||isSubmitting} onClick={()=>void refreshDestinationRate()}>Refresh destination rate</Button>
          </div>
        ) : reviewedRate ? (
          <p role="status" className="mb-2 rounded-lg border p-3 text-sm">Rate refreshed: {reviewedRateLabel(reviewedRate)}. Review the currency and base equivalent, then Save again. Nothing was resubmitted automatically.</p>
        ) : null}
        {saveError && !rateConflict && (
          <div role="alert" className="rounded-lg border border-red-400 p-3 text-sm text-red-800 dark:text-red-200">
            {paymentClaimConflict ? (
              <>
                <strong>Allocation change not saved.</strong> {saveError} Your draft is still here.
                {' '}<a className="underline font-semibold" href={`/settlements/${encodeURIComponent(selectedTripId)}`} target="_blank" rel="noopener noreferrer">Review the settlement in a new tab</a> before submitting another change.
                {' '}This message does not confirm a change to any payment claim.
              </>
            ) : (
              <>
                <strong>Save unconfirmed.</strong> {saveError} Your draft is still here.
                {' '}Check the <a className="underline" href={`/trips/${selectedTripId}/expenses`} target="_blank" rel="noopener noreferrer">trip expenses</a> before retrying{mode === 'add' ? ' to avoid a duplicate.' : '.'}
              </>
            )}
          </div>
        )}
        {(currentStep === 2 || submitAttempted) && primarySaveBlocker ? (
          <div
            role="status"
            aria-live="polite"
            className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium"
            style={{
              borderColor: 'var(--token-semantic-colors-feedback-warning-border)',
              backgroundColor: 'var(--token-semantic-colors-feedback-warning-background)',
              color: 'var(--token-semantic-colors-feedback-warning-text)',
            }}
          >
            <span>Required before saving: {primarySaveBlocker.message}</span>
            <button
              type="button"
              onClick={() => focusBlockerField(primarySaveBlocker)}
              className="cursor-pointer font-semibold underline"
            >
              Fix now
            </button>
          </div>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => (currentStep === 0 ? router.back() : setCurrentStep((s) => s - 1))}
            leftIcon={<AppIcon name="chevron-left" size={16} />}
          >
            {currentStep === 0 ? 'Cancel' : 'Previous'}
          </Button>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {currentStep === 0 ? (
              <>
                <Button
                  key="customize-split-btn"
                  type="button"
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={handleNext}
                  disabled={newExpenseRateUnavailable}
                  rightIcon={<AppIcon name="chevron-right" size={16} />}
                >
                  Customize Split
                </Button>
                <Button
                  key="details-save-expense-btn"
                  type="submit"
                  variant="primary"
                  className="w-full sm:w-auto"
                  isLoading={isSubmitting}
                  disabled={isSubmitting || newExpenseRateUnavailable || rateReviewRequired || refreshingRate}
                  leftIcon={<AppIcon name="check" size={16} />}
                >
                  {mode === 'edit' ? 'Save Changes' : 'Save Expense'}
                </Button>
              </>
            ) : currentStep < 2 ? (
              <Button
                key="continue-step-btn"
                type="button"
                variant="primary"
                className="w-full sm:w-auto"
                disabled={newExpenseRateUnavailable || (currentStep === 1 && !canContinueStep1)}
                onClick={handleNext}
                rightIcon={<AppIcon name="chevron-right" size={16} />}
              >
                Continue to {STEP_LABELS[currentStep + 1]}
              </Button>
            ) : (
              <Button
                key="review-save-expense-btn"
                type="submit"
                variant="primary"
                className="w-full sm:w-auto"
                isLoading={isSubmitting}
                disabled={isSubmitting || newExpenseRateUnavailable || rateReviewRequired || refreshingRate}
                leftIcon={<AppIcon name="check" size={16} />}
              >
                {mode === 'edit' ? 'Save Changes' : 'Save Expense'}
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Trip Selector Modal */}
      <Modal
        isOpen={showTripModal}
        onClose={() => setShowTripModal(false)}
        title="Select Trip"
        description="Choose which trip ledger should receive this expense."
      >
        <div className="space-y-2">
          {availableTrips.map((item) => {
            const active = item._id === selectedTripId;
            return (
              <button
                key={item._id}
                type="button"
                onClick={() => {
                  onSelectTrip(item._id);
                  setShowTripModal(false);
                }}
                className="flex w-full cursor-pointer items-center justify-between border p-3 text-left transition-colors hover:bg-surface-muted"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: active
                    ? 'var(--token-semantic-colors-interaction-primary-default)'
                    : 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: active
                    ? 'var(--token-semantic-colors-interaction-primary-soft)'
                    : 'var(--token-semantic-colors-surface-raised)',
                }}
              >
                <div className="min-w-0">
                  <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                    {item.title}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    {item.members?.length || 0} members · {item.baseCurrency || 'INR'}
                  </Typography>
                </div>
                {active ? (
                  <AppIcon
                    name="check"
                    size={17}
                    color="var(--token-semantic-colors-interaction-primary-default)"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </Modal>
    </form>
  );
}

export function ExpenseFormClient(props: ExpenseFormClientProps) {
  const router = useRouter();
  // Subscribe to account identity so a previous account's financial draft is
  // never retained when the same trip route is opened by another account.
  const { user } = useAuth();
  const formRegion=useRegionStore(state=>state.regionCode);
  const formScope=getActiveQueryScope();
  const { data: myTripsPages, isLoading: tripsLoading } = useMyTrips();
  const availableTrips = useMemo<ITrip[]>(
    () => myTripsPages?.pages.flatMap((page) => page?.trips || []) ?? [],
    [myTripsPages],
  );

  const [selectedTripIdState, setSelectedTripIdState] = useState<string>(
    props.initialTripId || '',
  );

  const resolvedTripId =
    selectedTripIdState || props.initialTripId || availableTrips[0]?._id || '';

  const {
    data: tripFromHook,
    isLoading: tripLoading,
    isError: tripError,
    refetch: refetchTrip,
  } = useTrip(resolvedTripId);

  const {
    data: expenseToEdit,
    isLoading: expenseLoading,
    isError: expenseError,
    refetch: refetchExpense,
  } = useExpense(props.mode === 'edit' ? props.expenseId || '' : '');

  const trip = useMemo<ITrip | null>(() => {
    if (tripFromHook) return tripFromHook;
    return availableTrips.find((t) => t._id === resolvedTripId) ?? null;
  }, [tripFromHook, availableTrips, resolvedTripId]);

  if (props.mode === 'edit' && !props.expenseId) {
    return (
      <Card variant="outlined" padding="lg">
        <EmptyState
          icon="alert-circle"
          title="Missing Expense ID"
          description="Select an expense from your trip or expenses tab before editing."
          actionLabel="Go to Expenses"
          onAction={() => router.push('/expenses')}
        />
      </Card>
    );
  }

  const isWaitingForTrip = !trip && (tripLoading || tripsLoading);
  const isWaitingForEdit = props.mode === 'edit' && expenseLoading && !expenseToEdit;

  if (isWaitingForTrip || isWaitingForEdit) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-4">
        <Skeleton height={52} />
        <Skeleton height={68} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <Skeleton height={340} />
          </div>
          <div className="lg:col-span-4 space-y-3">
            <Skeleton height={150} />
            <Skeleton height={140} />
          </div>
        </div>
      </div>
    );
  }

  if (props.mode === 'edit' && (expenseError || !expenseToEdit || (expenseToEdit._id || expenseToEdit.id) !== props.expenseId)) {
    return (
      <RetryErrorState
        title="Unable to Load Expense"
        message="We couldn't fetch this expense for editing."
        onRetry={() => void refetchExpense()}
      />
    );
  }

  if (tripError && !trip && resolvedTripId) {
    return (
      <RetryErrorState
        title="Unable to Load Trip"
        message="We couldn't load the trip members and stops."
        onRetry={() => void refetchTrip()}
      />
    );
  }

  if (!trip && availableTrips.length === 0) {
    return (
      <Card variant="outlined" padding="lg">
        <EmptyState
          icon="briefcase"
          title="Create a Trip First"
          description="Expenses belong to a trip ledger. Start your first trip before adding an expense."
          actionLabel="Create Trip"
          onAction={() => router.push('/trips/create')}
        />
      </Card>
    );
  }

  const formKey = JSON.stringify([user?._id,formRegion,formScope.region,props.mode,resolvedTripId,expenseToEdit?._id ?? 'new']);

  return (
    <ExpenseFormInner
      key={formKey}
      mode={props.mode}
      trip={trip}
      availableTrips={availableTrips}
      selectedTripId={resolvedTripId}
      onSelectTrip={(nextId) => setSelectedTripIdState(nextId)}
      onRefreshTrip={async()=>{
        const result=await refetchTrip();
        return result.isSuccess ? result.data ?? null : null;
      }}
      expenseToEdit={(expenseToEdit as EditableExpense | null) ?? undefined}
      presetTitle={props.presetTitle}
      presetAmount={props.presetAmount}
      presetBookingCurrency={props.presetBookingCurrency}
      presetCategory={props.presetCategory}
      presetNotes={props.presetNotes}
      presetStopId={props.presetStopId}
    />
  );
}
