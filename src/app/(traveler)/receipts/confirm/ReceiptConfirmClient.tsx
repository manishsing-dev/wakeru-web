'use client';

import apiClient from '@/api/client';
import React, { useEffect, useMemo, useState } from 'react';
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
import { formatCurrency } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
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
import type { StagedReceiptPayload } from '../upload/ReceiptUploadClient';

const PENDING_RECEIPT_STORAGE_KEY = 'wakeru_pending_receipt';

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

function readStagedReceipt(): StagedReceiptPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_RECEIPT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StagedReceiptPayload;
  } catch {
    return null;
  }
}

export function ReceiptConfirmClient({
  receiptId,
  initialTripId,
}: {
  receiptId?: string;
  initialTripId?: string;
}) {
  const router = useRouter();
  const { user } = useAuth();

  const [staged] = useState<StagedReceiptPayload | null>(() => readStagedReceipt());

  const {
    data: fetchedReceipt,
    isLoading: receiptLoading,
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
  const { data: tripsPages } = useMyTrips();
  const trips = useMemo<ITrip[]>(
    () => tripsPages?.pages.flatMap((p) => p?.trips || []) ?? [],
    [tripsPages],
  );

  const [selectedTripIdState, setSelectedTripIdState] = useState<string>(
    () => initialTripId || staged?.tripId || '',
  );
  const selectedTripId = selectedTripIdState || trips[0]?._id || '';

  const { data: selectedTripData } = useTrip(selectedTripId);
  const activeTrip = useMemo(
    () => selectedTripData ?? trips.find((t) => t._id === selectedTripId) ?? null,
    [selectedTripData, trips, selectedTripId],
  );

  const members = useMemo<ITripMember[]>(
    () => (activeTrip?.members || []).filter((m) => m.isActive !== false),
    [activeTrip],
  );

  const receiptRecord = fetchedReceipt?.receipt;
  const ocrData = receiptRecord?.ocrData;
  const receiptStatus = receiptRecord?.status;
  const isOcrPending =
    receiptStatus === 'UPLOADED' || receiptStatus === 'PROCESSING';

  const [merchantOverride, setMerchantOverride] = useState<string | null>(null);
  const [totalOverride, setTotalOverride] = useState<string | null>(null);
  const [taxOverride, setTaxOverride] = useState<string | null>(null);
  const [dateOverride, setDateOverride] = useState<string | null>(null);
  const [categoryOverride, setCategoryOverride] = useState<ExpenseCategory | null>(null);
  const [paidByOverride, setPaidByOverride] = useState<string | null>(null);
  const [splitMethod, setSplitMethod] = useState<'equal' | 'personal'>('equal');

  const [customLineItems, setCustomLineItems] = useState<EditableLineItem[] | null>(null);

  const { mutate: createExpense, isPending: isSaving } = useCreateExpense();

  const merchant =
    merchantOverride ??
    ocrData?.merchantName ??
    staged?.merchant ??
    '';
  const totalStr =
    totalOverride ??
    (ocrData?.totalAmount !== undefined
      ? String(ocrData.totalAmount)
      : staged?.totalAmount !== undefined
        ? String(staged.totalAmount)
        : '');
  const taxStr =
    taxOverride ??
    (ocrData?.taxAmount !== undefined
      ? String(ocrData.taxAmount)
      : staged?.taxAmount !== undefined
        ? String(staged.taxAmount)
        : '');
  const dateStr =
    dateOverride ??
    (ocrData?.date ? String(ocrData.date).slice(0, 10) : undefined) ??
    staged?.date?.slice(0, 10) ??
    new Date().toISOString().slice(0, 10);

  const rawCategory =
    categoryOverride ??
    (ocrData?.extractedItems?.[0]?.category || staged?.category || 'food').toLowerCase();
  const category: ExpenseCategory = CATEGORIES.some((c) => c.key === rawCategory)
    ? (rawCategory as ExpenseCategory)
    : rawCategory === 'groceries'
      ? 'food'
      : 'other';

  const paidBy =
    paidByOverride ??
    (user?._id && members.some((m) => m.userId === user._id)
      ? user._id
      : members[0]?.userId ?? user?._id ?? '');

  const lineItems = useMemo<EditableLineItem[]>(() => {
    if (customLineItems) return customLineItems;
    const source = ocrData?.extractedItems?.map((item, idx) => ({
      id: `item_${idx}`,
      name: item.name || 'Item',
      price: String(item.price ?? 0),
      quantity: String(item.quantity ?? 1),
      assignedMemberIds: members.map((m) => m.userId),
    }));
    if (source && source.length > 0) return source;
    return (staged?.items || []).map((item, idx) => ({
      id: `staged_${idx}`,
      name: item.name,
      price: String(item.price),
      quantity: String(item.quantity),
      assignedMemberIds: members.map((m) => m.userId),
    }));
  }, [customLineItems, ocrData, staged, members]);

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
  const previewUrl = (image && image.id === imageId ? image.url : staged?.previewDataUrl) || '';
  const currency = activeTrip?.baseCurrency || 'INR';

  if (receiptId && receiptLoading && !receiptRecord && !staged) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton height={48} />
        <Skeleton height={240} />
        <Skeleton height={280} />
      </div>
    );
  }

  const handleAddLineItem = () => {
    setCustomLineItems([
      ...lineItems,
      {
        id: `custom_${lineItems.length + 1}`,
        name: '',
        price: '0',
        quantity: '1',
        assignedMemberIds: members.map((m) => m.userId),
      },
    ]);
  };

  const handleUpdateLineItem = (
    idx: number,
    patch: Partial<EditableLineItem>,
  ) => {
    const next = [...lineItems];
    next[idx] = { ...next[idx], ...patch };
    setCustomLineItems(next);
  };

  const handleRemoveLineItem = (idx: number) => {
    setCustomLineItems(lineItems.filter((_, i) => i !== idx));
  };

  const submitExpensePayload = (payload: Record<string, unknown>) => {
    createExpense(payload, {
      onSuccess: () => {
        try {
          window.sessionStorage.removeItem(PENDING_RECEIPT_STORAGE_KEY);
        } catch {
          // ignore storage cleanup errors
        }
        showToast.success('Expense Created', 'Receipt saved as a trip expense.');
        router.push(`/trips/${selectedTripId}/expenses`);
      },
      onError: (err: unknown) => {
        showToast.error(
          'Save Failed',
          err instanceof Error ? err.message : 'Unable to create expense from receipt.',
        );
      },
    });
  };

  const handleSaveReceiptEdits = async () => {
    if (!receiptId) return;
    const numericTotal = Number.parseFloat(totalStr);
    const numericTax = Number.parseFloat(taxStr);
    try {
      await updateReceipt({
        receiptId,
        data: {
          ocrData: {
            merchantName: merchant.trim() || undefined,
            totalAmount: Number.isFinite(numericTotal) ? numericTotal : undefined,
            taxAmount: Number.isFinite(numericTax) ? numericTax : undefined,
            currency,
            date: dateStr || undefined,
            extractedItems: lineItems.map((item) => ({
              name: item.name.trim() || 'Item',
              price: Number.parseFloat(item.price) || 0,
              quantity: Math.max(1, Number.parseInt(item.quantity, 10) || 1),
            })),
          },
          status: 'REVIEWED',
          message: 'Reviewed by traveler',
        },
      });
      showToast.success('Receipt Updated', 'Manual OCR corrections saved.');
    } catch (err) {
      showToast.fromError(err, 'Could not save receipt updates');
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTripId) {
      showToast.warning('Trip Required', 'Please select a trip for this expense.');
      return;
    }

    const numericTotal = Number.parseFloat(totalStr);
    if (!Number.isFinite(numericTotal) || numericTotal <= 0) {
      showToast.warning(
        'Invalid Amount',
        'Please enter a valid expense total greater than 0.',
      );
      return;
    }

    const defaultStopId = activeTrip?.stops?.[0]?._id;
    if (!defaultStopId) {
      showToast.warning(
        'Stop Required',
        'This trip has no stops yet. Add a stop first to log this receipt.',
      );
      return;
    }
    const payload: Record<string, unknown> = {
      stopId: defaultStopId,
      title: merchant.trim() || 'Receipt Expense',
      category,
      amountLocal: numericTotal,
      paidBy,
      date: new Date(`${dateStr}T12:00:00.000Z`).toISOString(),
      notes: taxStr ? `Tax recorded: ${formatCurrency(Number.parseFloat(taxStr) || 0, currency)}` : undefined,
      split:
        splitMethod === 'equal' && members.length > 0
          ? { method: 'equal', memberIds: members.map((m) => m.userId) }
          : { method: 'personal' },
    };

    try {
      const validation = await validateReceiptExpense({
        tripId: selectedTripId,
        amountMinor: Math.round(numericTotal * 100),
        currency,
        ...(receiptId ? { receiptHash: receiptId } : {}),
      });
      if (validation?.duplicateDetected) {
        showConfirmDialog({
          title: 'Possible duplicate receipt',
          message: validation.existingExpense
            ? `An expense named "${validation.existingExpense.title}" matches this receipt. Create it anyway?`
            : 'A matching expense already exists in this trip. Create anyway?',
          confirmLabel: 'Create Expense',
          onConfirm: () => submitExpensePayload(payload),
        });
        return;
      }
    } catch {
      // Allow expense submission if optional duplicate validation cannot complete
    }

    submitExpensePayload(payload);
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
                  onClick={() => reprocessReceipt(receiptId)}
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
          <Card variant="outlined" padding="md" className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-text-secondary">
                  Trip
                </label>
                <select
                  value={selectedTripId}
                  onChange={(e) => setSelectedTripIdState(e.target.value)}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border)',
                    backgroundColor: 'var(--token-semantic-colors-surface)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  {trips.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.title} ({t.baseCurrency || 'INR'})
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
                  {members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <Input
              label="Merchant / Expense Title"
              placeholder="e.g. Trader Joe's"
              value={merchant}
              onChangeText={setMerchantOverride}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Input
                label={`Total (${currency})`}
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={totalStr}
                onChangeText={setTotalOverride}
              />
              <Input
                label={`Tax (${currency})`}
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={taxStr}
                onChangeText={setTaxOverride}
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
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={splitMethod === 'equal' ? 'primary' : 'outline'}
                  onClick={() => setSplitMethod('equal')}
                >
                  Split Equally ({members.length} members)
                </Button>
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
                        step="0.01"
                        min="0"
                        placeholder="Price"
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
                  </div>
                ))}
              </div>
            )}
          </Card>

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
              isLoading={isSaving || isValidatingReceipt}
              leftIcon={<AppIcon name="check" size={16} />}
            >
              Save Expense
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
