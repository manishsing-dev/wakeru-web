'use client';

import apiClient from '@/api/client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import { useCreateExpense } from '@/hooks/useExpenses';
import {
  useReceipt,
  useReprocessReceipt,
  useUpdateReceipt,
  useValidateReceiptExpense,
} from '@/hooks/useReceipts';
import { useMyTrips, useTrip } from '@/hooks/useTrips';
import { getActiveQueryScope, type QueryScope } from '@/lib/queryScope';
import { useRegionStore } from '@/stores/region.store';
import { reviewedDestinationRate, reviewedRateLabel } from '@/components/expenses/expenseRateReview';
import { parseReceiptAmount, receiptAmountLabel, receiptCurrencyDecimals, receiptAmountMayPrefill, receiptValidationApproved, reviewReceiptExpense, type ReviewedReceiptDraft } from '@/components/expenses/receiptExpenseReview';
import { showToast } from '@/stores/toast.store';
import type { ExpenseCategory } from '@/types/expense.types';
import type { ITrip, ITripMember } from '@/types/trip.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Typography } from '@/design-system/components/Typography';

interface EditableLineItem {
  id: string;
  name: string;
  price: string;
  quantity: string;
  assignedMemberIds: string[];
}

const CATEGORIES: Array<{ key: ExpenseCategory; label: string }> = [
  { key: 'food', label: 'Food' },
  { key: 'transport', label: 'Transport' },
  { key: 'stay', label: 'Stay' },
  { key: 'activity', label: 'Activity' },
  { key: 'shopping', label: 'Shopping' },
  { key: 'health', label: 'Health' },
  { key: 'other', label: 'Other' },
];

interface ReceiptConfirmProps { receiptId?: string; initialTripId?: string }

function scopeMatches(scope: QueryScope) {
  const current = getActiveQueryScope();
  return scope.userId !== 'anon' && current.userId === scope.userId && current.region === scope.region;
}

export function ReceiptConfirmClient(props: ReceiptConfirmProps) {
  const { user, isInitialized } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  if (!isInitialized) return <Skeleton height={240} />;
  if (!user?._id || user._id !== scope.userId) return <p>Sign in to review receipts.</p>;
  return <ReceiptConfirmForm key={JSON.stringify([scope.userId, scope.region, region, props.receiptId, props.initialTripId])} {...props} scope={scope} />;
}

function ReceiptConfirmForm({ receiptId, initialTripId, scope }: ReceiptConfirmProps & { scope: QueryScope }) {
  const router = useRouter();
  const {
    data: fetchedReceipt,
    isLoading: receiptLoading,
    isError: receiptError,
    isPlaceholderData: receiptPlaceholder,
    refetch: refetchReceipt,
  } = useReceipt(receiptId || '');
  const { mutate: reprocessReceipt, isPending: isReprocessing } =
    useReprocessReceipt();
  const { mutateAsync: updateReceipt, isPending: isUpdatingReceipt } =
    useUpdateReceipt();
  const {
    mutateAsync: validateReceiptExpense,
    isPending: isValidatingReceipt,
  } = useValidateReceiptExpense();
  const { data: tripsPages, isPlaceholderData: tripsPlaceholder, isError: tripsError } = useMyTrips();
  const trips = useMemo<ITrip[]>(
    () => tripsPlaceholder || tripsError ? [] : tripsPages?.pages.flatMap((p) => p?.trips || []) ?? [],
    [tripsPages, tripsPlaceholder, tripsError],
  );
  // Only the authenticated exact receipt response is used; no prior sessionStorage draft.
  const candidate = fetchedReceipt?.receipt;
  const receiptRecord = !receiptError && !receiptPlaceholder && receiptId && candidate?.receiptId === receiptId &&
    (!candidate.userId || candidate.userId === scope.userId) ? candidate : undefined;
  const ocrData = receiptRecord?.ocrData;
  const [selectedTripIdState, setSelectedTripIdState] = useState(initialTripId || '');
  const selectedTripId = receiptRecord?.tripId || selectedTripIdState;
  const { data: selectedTripData, isError: tripError, isPlaceholderData: tripPlaceholder, refetch: refetchTrip } = useTrip(selectedTripId);
  const activeTrip = !tripError && !tripPlaceholder && selectedTripData?._id === selectedTripId ? selectedTripData : null;
  const members = useMemo<ITripMember[]>(() => (activeTrip?.members || []).filter(m => m.isActive !== false), [activeTrip]);
  const [selectedStopId, setSelectedStopId] = useState('');
  const selectedStop = activeTrip?.stops?.find(stop => stop._id === selectedStopId);
  const reviewedRate = reviewedDestinationRate(selectedStopId, selectedStop, activeTrip?.baseCurrency);
  const currency = reviewedRate?.proof.localCurrency || '';
  const decimals = receiptCurrencyDecimals(currency);
  const ocrCurrencyMatches = receiptAmountMayPrefill(ocrData?.currency, currency);
  const receiptStatus = receiptRecord?.status;
  const receiptRevision = JSON.stringify([receiptRecord?.updatedAt, receiptRecord?.status, receiptRecord?.ocrData]);
  const moneyScope = JSON.stringify([selectedTripId, selectedStopId, currency, receiptRevision]);
  const isOcrPending =
    receiptStatus === 'UPLOADED' || receiptStatus === 'PROCESSING';

  const [merchantOverride, setMerchantOverride] = useState<string | null>(null);
  const [totalOverride, setTotalOverride] = useState<{scope:string; value:string} | null>(null);
  const [tipOverride, setTipOverride] = useState<{scope:string; value:string} | null>(null);
  const [taxOverride, setTaxOverride] = useState<{scope:string; value:string} | null>(null);
  const [dateOverride, setDateOverride] = useState<string | null>(null);
  const [categoryOverride, setCategoryOverride] = useState<ExpenseCategory | null>(null);
  const [paidByOverride, setPaidByOverride] = useState<string | null>(null);
  const [splitMethod, setSplitMethod] = useState<'equal' | 'personal' | 'itemized'>('equal');

  const [customItems, setCustomItems] = useState<{scope:string; value:EditableLineItem[]} | null>(null);
  const customLineItems = customItems?.scope === moneyScope ? customItems.value : null;
  const setCustomLineItems = (value: EditableLineItem[] | null) => setCustomItems(value ? {scope: moneyScope, value} : null);
  const [reviewedLineScope, setReviewedLineScope] = useState('');
  const lineTotalsReviewed = reviewedLineScope === moneyScope;
  const setLineTotalsReviewed = (reviewed: boolean) => setReviewedLineScope(reviewed ? moneyScope : '');
  const [submitPending, setSubmitPending] = useState(false);
  const submitLock = useRef(false);
  const pendingCreate = useRef<{fingerprint: string; key: string} | null>(null);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const { mutateAsync: createExpense, isPending: isSaving } = useCreateExpense();

  const merchant = merchantOverride ?? ocrData?.merchantName ?? '';
  const totalStr = (totalOverride?.scope === moneyScope ? totalOverride.value : null) ?? (ocrCurrencyMatches && ocrData?.totalAmount !== undefined ? String(ocrData.totalAmount) : '');
  const taxStr = (taxOverride?.scope === moneyScope ? taxOverride.value : null) ?? (ocrCurrencyMatches && ocrData?.taxAmount !== undefined ? String(ocrData.taxAmount) : '');
  const tipStr = tipOverride?.scope === moneyScope ? tipOverride.value : '';
  const dateStr = dateOverride ?? (ocrData?.date ? String(ocrData.date).slice(0, 10) : new Date().toISOString().slice(0, 10));
  const rawCategory = categoryOverride ?? (ocrData?.extractedItems?.[0]?.category || 'food').toLowerCase();
  const category: ExpenseCategory = CATEGORIES.some(c => c.key === rawCategory)
    ? rawCategory as ExpenseCategory : rawCategory === 'groceries' ? 'food' : 'other';
  const paidBy = paidByOverride ?? (members.some(m => m.userId === scope.userId) ? scope.userId : '');

  const lineItems: EditableLineItem[] = customLineItems ?? (ocrData?.extractedItems || []).map((item, idx) => ({
      id: `item_${idx}`,
      name: item.name || 'Item',
      price: ocrCurrencyMatches && Number.isFinite(item.price) ? String(item.price) : '',
      quantity: String(item.quantity ?? 1),
      assignedMemberIds: [],
    }));

  const draft: ReviewedReceiptDraft = {
    tripId: selectedTripId, stopId: selectedStopId, ownerId: scope.userId, paidBy,
    merchant, date: dateStr, category, total: totalStr, tax: taxStr, tip: tipStr, splitMethod,
    lineTotalsReviewed, items: lineItems,
  };
  const review = reviewReceiptExpense(activeTrip, draft);
  const fingerprint = review.ok ? JSON.stringify([scope.userId, scope.region, receiptId, receiptRevision, review.fingerprint]) : '';
  const latestFingerprint = useRef(fingerprint);
  useEffect(() => { latestFingerprint.current = fingerprint; }, [fingerprint]);
  const alive = () => mounted.current && scopeMatches(scope);
  const sameReview = (expected: string) => alive() && expected === latestFingerprint.current;
  const busy = submitPending || isSaving || isValidatingReceipt || isUpdatingReceipt || isReprocessing;
  const resetMoney = () => {
    setTotalOverride(null); setTaxOverride(null); setTipOverride(null); setCustomLineItems(null); setLineTotalsReviewed(false);
  };

  const [image, setImage] = useState<{ id: string; url: string }>();
  const imageId = receiptRecord?.receiptId;
  useEffect(() => {
    if (!imageId) return;
    let disposed = false;
    let url: string | undefined;
    void apiClient.get<Blob>('/receipts/' + encodeURIComponent(imageId) + '/image', { responseType: 'blob' })
      .then(blob => {
        if (disposed || blob.type !== 'image/jpeg') return;
        url = URL.createObjectURL(blob);
        setImage({ id: imageId, url });
      })
      .catch(() => { if (!disposed) setImage(undefined); });
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [imageId]);
  const previewUrl = image && image.id === imageId ? image.url : '';

  if (receiptId && receiptLoading && !receiptRecord) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton height={48} />
        <Skeleton height={240} />
        <Skeleton height={280} />
      </div>
    );
  }

  if (receiptId && !receiptRecord) {
    return <Card variant="outlined" padding="md"><p role="alert">This receipt could not be verified for your current account. Reload it before continuing.</p>
      <Button type="button" onClick={() => void refetchReceipt()}>Retry</Button></Card>;
  }
  if (receiptRecord?.expenseId) {
    return <Card variant="outlined" padding="md"><p>This receipt is already linked to an expense. Review the ledger instead of creating a duplicate.</p>
      <Button type="button" onClick={() => router.push(`/expenses/${encodeURIComponent(receiptRecord.expenseId!)}`)}>View expense</Button></Card>;
  }

  const handleAddLineItem = () => {
    if (!globalThis.crypto?.randomUUID) return showToast.warning('Secure context required', 'Use HTTPS or localhost to add receipt items.');
    setLineTotalsReviewed(false);
    setCustomLineItems([...lineItems, { id: crypto.randomUUID(), name: '', price: '', quantity: '1', assignedMemberIds: [] }]);
  };
  const handleUpdateLineItem = (idx: number, patch: Partial<EditableLineItem>) => {
    if (patch.price !== undefined || patch.quantity !== undefined) setLineTotalsReviewed(false);
    setCustomLineItems(lineItems.map((item, i) => i === idx ? {...item, ...patch} : item));
  };
  const handleRemoveLineItem = (idx: number) => {
    setLineTotalsReviewed(false);
    setCustomLineItems(lineItems.filter((_, i) => i !== idx));
  };
  const handleSaveReceiptEdits = async () => {
    if (!receiptId || !receiptRecord || !alive() || busy || isOcrPending || decimals === null) return;
    const total = parseReceiptAmount(totalStr, decimals);
    const tax = parseReceiptAmount(taxStr.trim() || '0', decimals);
    const tip = parseReceiptAmount(tipStr.trim() || '0', decimals);
    // Receipt OCR storage has no separate tip field. Avoid claiming a corrected
    // OCR record can persist the review-only tip component.
    if (!tip || tip.minor > 0) {
      showToast.warning('Tip is review-only', 'Save the expense to keep the exact total and splits. OCR corrections do not support a separate tip.');
      return;
    }
    const items = lineItems.map(item => ({ name: item.name.trim() || 'Item', price: parseReceiptAmount(item.price, decimals)?.amount, quantity: Number(item.quantity) }));
    if (!total || !total.minor || !tax || tax.minor > total.minor ||
        (items.length > 0 && !lineTotalsReviewed) ||
        items.some(item => item.price === undefined || !Number.isSafeInteger(item.quantity) || item.quantity < 1) ||
        (items.length > 0 && lineItems.reduce((sum,item) => sum + (parseReceiptAmount(item.price, decimals)?.minor ?? -1),0) + tax.minor !== total.minor) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(dateStr) ||
        !Number.isFinite(new Date(`${dateStr}T12:00:00.000Z`).getTime()) ||
        new Date(`${dateStr}T12:00:00.000Z`).toISOString().slice(0,10) !== dateStr) {
      showToast.warning('Review receipt values', 'Confirm the currency, amounts and line totals before saving OCR corrections.');
      return;
    }
    try {
      await updateReceipt({receiptId, data: {ocrData: {
        merchantName: merchant.trim() || undefined, totalAmount: total.amount, taxAmount: tax.amount,
        currency, date: dateStr || undefined, extractedItems: items.map(item => ({...item, price: item.price!})),
      }, status:'REVIEWED', message:'Reviewed by traveler'}});
      if (alive()) showToast.success('Receipt Updated', 'Manual OCR corrections saved.');
    } catch (err) { if (alive()) showToast.fromError(err, 'Could not save receipt updates'); }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alive() || submitLock.current || busy || isOcrPending) return;
    if (!review.ok) { showToast.warning('Review receipt', review.reason); return; }
    const expected = fingerprint;
    submitLock.current = true;
    setSubmitPending(true);
    try {
      const refreshed = await refetchTrip();
      if (!sameReview(expected)) return;
      const fresh = reviewReceiptExpense(refreshed.isSuccess ? refreshed.data : null, draft);
      if (!fresh.ok || fresh.fingerprint !== review.fingerprint) {
        showToast.warning('Trip details changed', 'Review the current destination, rate and member allocation before saving.');
        return;
      }
      const validation = await validateReceiptExpense({ tripId: selectedTripId, amountMinor: fresh.totalMinor, currency: fresh.currency,
        ...(fresh.shares ? {splits: fresh.shares.map(({amountMinor}) => ({amountMinor}))} : {}),
      });
      if (!sameReview(expected)) return;
      if (!receiptValidationApproved(validation)) {
        showToast.warning('Receipt not validated', validation?.duplicateDetected ? 'A matching expense exists. Review the trip ledger before saving again.' : 'The receipt validation did not confirm these amounts. Review and try again.');
        return;
      }
      if (receiptId) {
        const receiptRefresh = await refetchReceipt();
        const latest = receiptRefresh.data?.receipt;
        if (!sameReview(expected)) return;
        if (!receiptRefresh.isSuccess || latest?.receiptId !== receiptId || latest.expenseId ||
            (latest.userId && latest.userId !== scope.userId) ||
            (latest.tripId && latest.tripId !== selectedTripId) ||
            JSON.stringify([latest.updatedAt, latest.status, latest.ocrData]) !== receiptRevision ||
            latest.status === 'UPLOADED' || latest.status === 'PROCESSING') {
          showToast.warning('Receipt changed', 'Reload the receipt and review it before saving.');
          return;
        }
      }
      if (pendingCreate.current?.fingerprint !== expected) {
        if (!globalThis.crypto?.randomUUID) throw new Error('Secure saving requires HTTPS or localhost.');
        pendingCreate.current = {fingerprint: expected, key: crypto.randomUUID()};
      }
      await createExpense({...fresh.payload, requestKey: pendingCreate.current.key, requestScope: scope});
      if (!sameReview(expected)) return;
      router.push(`/trips/${encodeURIComponent(selectedTripId)}/expenses`);
    } catch (err) {
      if (sameReview(expected)) showToast.fromError(err, 'Receipt expense not confirmed; review before retrying');
    } finally {
      submitLock.current = false;
      if (alive()) setSubmitPending(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleConfirm(e)} className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => router.back()}
            leftIcon={<AppIcon name="arrow-left" size={18} />}
          >
            Back
          </Button>
          <div>
            <Typography variant="h1" weight="bold" color="textPrimary">
              Confirm Receipt
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Review extracted fields before posting to your trip ledger.
            </Typography>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => router.push('/receipts/upload')}
          leftIcon={<AppIcon name="camera" size={16} />}
        >
          Scan Another
        </Button>
      </div>

      {receiptId && (isOcrPending || receiptStatus === 'FAILED') && (
        <Card variant="outlined" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge
                  variant={receiptStatus === 'FAILED' ? 'danger' : 'warning'}
                  size="sm"
                >
                  {receiptStatus}
                </Badge>
                <Typography variant="bodySm" weight="semibold" color="textPrimary">
                  {receiptStatus === 'FAILED'
                    ? 'Automatic OCR scanning failed'
                    : 'Reading receipt details in the background…'}
                </Typography>
              </div>
              <Typography variant="caption" color="textSecondary">
                {receiptStatus === 'FAILED'
                  ? ocrData?.error || 'You can re-run OCR or fill in the fields manually below.'
                  : 'Extracted merchant, totals, and items will auto-populate when OCR completes.'}
              </Typography>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void refetchReceipt()}
              >
                Refresh Status
              </Button>
              {receiptStatus === 'FAILED' && (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  isLoading={isReprocessing}
                  disabled={busy}
                  onClick={() => { if (alive()) reprocessReceipt(receiptId); }}
                >
                  Retry OCR
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Preview Image */}
        {previewUrl && (
          <div className="lg:col-span-5">
            <GlassCard variant="subtle" padding="md">
              <div className="space-y-2">
                <Typography variant="caption" weight="semibold" color="textSecondary">
                  RECEIPT SNAPSHOT
                </Typography>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Uploaded receipt"
                  className="max-h-96 w-full rounded-xl object-contain"
                />
              </div>
            </GlassCard>
          </div>
        )}

        {/* Right: Editable Expense Fields */}
        <div className={previewUrl ? 'space-y-5 lg:col-span-7' : 'space-y-5 lg:col-span-12'}>
          <fieldset disabled={busy || isOcrPending} className="space-y-5">
          <Card variant="outlined" padding="md" className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-text-secondary">
                  Trip
                </label>
                <select
                  value={selectedTripId}
                  disabled={!!receiptRecord?.tripId}
                  onChange={(e) => { setSelectedTripIdState(e.target.value); setSelectedStopId(''); setPaidByOverride(null); resetMoney(); }}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border)',
                    backgroundColor: 'var(--token-semantic-colors-surface)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  <option value="">Select a trip</option>
                  {activeTrip && !trips.some(t => t._id === activeTrip._id) && <option value={activeTrip._id}>{activeTrip.title}</option>}
                  {trips.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.title} ({t.baseCurrency || 'currency unavailable'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-text-secondary">
                  Paid By
                </label>
                <select
                  value={paidBy}
                  onChange={(e) => setPaidByOverride(e.target.value)}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border)',
                    backgroundColor: 'var(--token-semantic-colors-surface)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  <option value="">Select a payer</option>
                  {members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="receipt-stop" className="block text-xs font-semibold text-text-secondary">Expense destination</label>
              <select id="receipt-stop" value={selectedStopId} onChange={e => { setSelectedStopId(e.target.value); resetMoney(); }}
                className="w-full rounded-xl border bg-surface px-3 py-2.5 text-sm">
                <option value="">Select the actual destination</option>
                {(activeTrip?.stops || []).map(stop => <option key={stop._id} value={stop._id}>{stop.name} ({stop.currency || 'currency unavailable'})</option>)}
              </select>
              {reviewedRate && <Typography variant="caption">{reviewedRateLabel(reviewedRate)}</Typography>}
              {ocrData && currency && !ocrCurrencyMatches && <p role="status" className="text-xs">OCR currency is {ocrData.currency || 'unknown'}. Enter the receipt amounts in {currency}; no conversion has been assumed.</p>}
            </div>

            <Input
              label="Merchant / Expense Title"
              placeholder="e.g. Trader Joe's"
              value={merchant}
              onChangeText={setMerchantOverride}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label={`Total including tax and tip (${currency || "select destination"})`}
                type="number"
                step={decimals === null ? undefined : String(10 ** -decimals)}
                min="0"
                placeholder="0.00"
                value={totalStr}
                onChangeText={value => setTotalOverride({scope: moneyScope, value})}
                disabled={!currency}
              />
              <Input
                label={`Tax (${currency || "select destination"} · blank if none)`}
                type="number"
                step={decimals === null ? undefined : String(10 ** -decimals)}
                min="0"
                placeholder="0.00"
                value={taxStr}
                onChangeText={value => setTaxOverride({scope: moneyScope, value})}
                disabled={!currency}
              />
              <Input
                label={`Optional tip included in total (${currency || "select destination"})`}
                type="number"
                step={decimals === null ? undefined : String(10 ** -decimals)}
                min="0"
                placeholder="Blank if none"
                value={tipStr}
                onChangeText={value => setTipOverride({scope: moneyScope, value})}
                disabled={!currency}
              />
              <Input
                label="Date"
                type="date"
                value={dateStr}
                onChangeText={setDateOverride}
              />
            </div>

            <div className="space-y-2">
              <Typography variant="caption" weight="semibold" color="textSecondary">
                Category
              </Typography>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((item) => {
                  const selected = category === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setCategoryOverride(item.key)}
                      className="rounded-full border px-3 py-1 text-xs font-medium"
                      style={{
                        borderColor: selected
                          ? 'var(--token-semantic-colors-accent)'
                          : 'var(--token-semantic-colors-border)',
                        backgroundColor: selected
                          ? 'var(--token-semantic-colors-accent)'
                          : 'var(--token-semantic-colors-surface)',
                        color: selected
                          ? 'var(--token-semantic-colors-accent-on)'
                          : 'var(--token-semantic-colors-text-secondary)',
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Typography variant="caption" weight="semibold" color="textSecondary">
                Split Option
              </Typography>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={splitMethod === 'equal' ? 'primary' : 'outline'}
                  onClick={() => setSplitMethod('equal')}
                >
                  Split Equally ({members.length} members)
                </Button>
                <Button type="button" size="sm" variant={splitMethod === 'itemized' ? 'primary' : 'outline'} onClick={() => setSplitMethod('itemized')}>By Item</Button>
                <Button
                  type="button"
                  size="sm"
                  variant={splitMethod === 'personal' ? 'primary' : 'outline'}
                  onClick={() => setSplitMethod('personal')}
                >
                  Personal Only
                </Button>
              </div>
            </div>
          </Card>

          {/* Extracted Line Items */}
          <Card variant="outlined" padding="md" className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Typography variant="h3" weight="bold" color="textPrimary">
                  Line Items
                </Typography>
                <Badge variant="default" size="sm">
                  {lineItems.length}
                </Badge>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddLineItem}
                leftIcon={<AppIcon name="plus" size={14} />}
              >
                Add Item
              </Button>
            </div>

            {lineItems.length === 0 ? (
              <Typography variant="caption" color="textSecondary">
                No individual line items extracted. You can add items manually or save using the total above.
              </Typography>
            ) : (
              <div className="space-y-2">
                {lineItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="grid grid-cols-12 items-center gap-2 rounded-xl border p-2.5"
                    style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                  >
                    <div className="col-span-6">
                      <Input
                        placeholder="Item description"
                        value={item.name}
                        onChangeText={(val) => handleUpdateLineItem(idx, { name: val })}
                      />
                    </div>
                    <div className="col-span-2">
                      <Input
                        type="number"
                        min="1"
                        placeholder="Qty"
                        value={item.quantity}
                        onChangeText={(val) => handleUpdateLineItem(idx, { quantity: val })}
                      />
                    </div>
                    <div className="col-span-3">
                      <Input
                        type="number"
                        step={decimals === null ? undefined : String(10 ** -decimals)}
                        min="0"
                        placeholder="Line total before tax and tip"
                        disabled={!currency}
                        value={item.price}
                        onChangeText={(val) => handleUpdateLineItem(idx, { price: val })}
                      />
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleRemoveLineItem(idx)}
                        aria-label="Remove line item"
                        style={{ color: 'var(--token-semantic-colors-negative)' }}
                      >
                        <AppIcon name="trash-2" size={16} />
                      </button>
                    </div>
                    {splitMethod === 'itemized' && <div className="col-span-12 flex flex-wrap gap-2" aria-label={`Assign ${item.name || 'line item'}`}>
                      {members.map(member => <label key={member.userId} className="flex items-center gap-1 rounded-full border px-2 py-1 text-xs">
                        <input type="checkbox" checked={item.assignedMemberIds.includes(member.userId)} onChange={e => handleUpdateLineItem(idx, {assignedMemberIds: e.target.checked ? [...item.assignedMemberIds, member.userId] : item.assignedMemberIds.filter(id => id !== member.userId)})} />
                        {member.displayName || member.userId}
                      </label>)}
                    </div>}
                  </div>
                ))}
              </div>
            )}
            {lineItems.length > 0 && <>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={lineTotalsReviewed} onChange={e => setLineTotalsReviewed(e.target.checked)} />
                I verified every line amount is the full line total before tax and tip, including quantity.
              </label>
              {splitMethod === 'itemized' && <Button type="button" variant="outline" size="sm" onClick={() => setCustomLineItems(lineItems.map(item => ({...item, assignedMemberIds: members.map(member => member.userId)})))}>Assign every item to all members</Button>}
            </>}
            <p className="text-xs">Tax and optional tip are included in the entered total. In itemized mode each is allocated proportionally to reviewed line subtotals. Tip is review-only; the saved expense keeps total and exact splits, not a separate tip field.</p>
            {splitMethod === 'itemized' && review.ok && review.shares && <div className="space-y-1" aria-label="Exact item allocation">
              {review.shares.map(share => <p key={share.userId} className="flex justify-between text-sm"><span>{members.find(member => member.userId === share.userId)?.displayName || share.userId}</span><span>{receiptAmountLabel(share.amountLocal, review.currency)}</span></p>)}
            </div>}
          </Card>

          {!review.ok && <p role="status" className="text-sm">{review.reason}</p>}
          <div className="flex flex-wrap justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => router.back()}>
              Cancel
            </Button>
            {receiptId ? (
              <Button
                type="button"
                variant="outline"
                isLoading={isUpdatingReceipt}
                onClick={() => void handleSaveReceiptEdits()}
              >
                Save OCR Corrections
              </Button>
            ) : null}
            <Button
              type="submit"
              variant="primary"
              isLoading={busy}
              disabled={!review.ok || busy || isOcrPending}
              leftIcon={<AppIcon name="check" size={16} />}
            >
              Save Expense
            </Button>
          </div>
          </fieldset>
        </div>
      </div>
    </form>
  );
}
