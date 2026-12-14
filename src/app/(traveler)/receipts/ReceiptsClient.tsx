'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ReceiptItem, ReceiptStatus } from '@/api/receipts';
import {
  useConvertReceiptToExpense,
  useDeleteReceipt,
  useReceipts,
  useReprocessReceipt,
  useTripReceipts,
  useUpdateReceipt,
} from '@/hooks/useReceipts';
import { useMyTrips } from '@/hooks/useTrips';
import { formatCurrency, formatShortDate } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { ITrip } from '@/types/trip.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  EmptyState,
  RetryErrorState,
  Skeleton,
} from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';

const PENDING_RECEIPT_STORAGE_KEY = 'wakeru_pending_receipt';

const STATUS_BADGES: Record<
  ReceiptStatus,
  'neutral' | 'warning' | 'success' | 'danger' | 'info'
> = {
  UPLOADED: 'neutral',
  PROCESSING: 'warning',
  COMPLETED: 'success',
  REVIEWED: 'info',
  FAILED: 'danger',
};

export function ReceiptsClient({ initialTripId }: { initialTripId?: string }) {
  const router = useRouter();
  const [selectedTripId, setSelectedTripId] = useState(initialTripId || '');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [editingReceipt, setEditingReceipt] = useState<ReceiptItem | null>(null);
  const [editDraft, setEditDraft] = useState({
    merchantName: '',
    totalAmount: '',
    taxAmount: '',
    currency: 'INR',
    date: '',
    status: 'REVIEWED' as ReceiptStatus,
  });

  const { data: tripsPages } = useMyTrips();
  const trips = useMemo<ITrip[]>(
    () => tripsPages?.pages.flatMap((p) => p?.trips || []) ?? [],
    [tripsPages],
  );

  const allQuery = useReceipts({
    ...(statusFilter ? { status: statusFilter } : {}),
  });
  const tripQuery = useTripReceipts(selectedTripId);

  const activeQuery = selectedTripId ? tripQuery : allQuery;
  const receipts = useMemo(() => {
    const rawList = activeQuery.data?.receipts ?? [];
    if (!selectedTripId || !statusFilter) return rawList;
    return rawList.filter((item) => item.status === statusFilter);
  }, [activeQuery.data, selectedTripId, statusFilter]);

  const updateMutation = useUpdateReceipt();
  const reprocessMutation = useReprocessReceipt();
  const convertMutation = useConvertReceiptToExpense();
  const deleteMutation = useDeleteReceipt();

  const openEditModal = (receipt: ReceiptItem) => {
    setEditingReceipt(receipt);
    setEditDraft({
      merchantName: receipt.ocrData?.merchantName ?? '',
      totalAmount:
        typeof receipt.ocrData?.totalAmount === 'number'
          ? String(receipt.ocrData.totalAmount)
          : '',
      taxAmount:
        typeof receipt.ocrData?.taxAmount === 'number'
          ? String(receipt.ocrData.taxAmount)
          : '',
      currency: receipt.ocrData?.currency ?? 'INR',
      date: receipt.ocrData?.date ? String(receipt.ocrData.date).slice(0, 10) : '',
      status: receipt.status === 'REVIEWED' ? 'REVIEWED' : receipt.status,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReceipt) return;
    const totalNum = Number.parseFloat(editDraft.totalAmount);
    const taxNum = Number.parseFloat(editDraft.taxAmount);
    try {
      await updateMutation.mutateAsync({
        receiptId: editingReceipt.receiptId,
        data: {
          ocrData: {
            merchantName: editDraft.merchantName.trim() || undefined,
            totalAmount: Number.isFinite(totalNum) ? totalNum : undefined,
            taxAmount: Number.isFinite(taxNum) ? taxNum : undefined,
            currency: (editDraft.currency || 'INR').trim().toUpperCase().slice(0, 3),
            ...(editDraft.date ? { date: editDraft.date } : {}),
          },
          status: editDraft.status,
          message: 'Receipt details corrected manually',
        },
      });
      setEditingReceipt(null);
      showToast.success('Receipt updated', 'OCR details saved.');
    } catch (err) {
      showToast.fromError(err, 'Could not update receipt');
    }
  };

  const handleReprocess = async (receiptId: string) => {
    try {
      await reprocessMutation.mutateAsync(receiptId);
      showToast.info('Reprocessing started', 'OCR is analyzing the receipt image again.');
    } catch (err) {
      showToast.fromError(err, 'Could not reprocess receipt');
    }
  };

  const handleConvert = async (receipt: ReceiptItem) => {
    const tripId = receipt.tripId || selectedTripId || trips[0]?._id || '';
    if (!tripId) {
      showToast.warning('Select a trip', 'Filter or create a trip before converting a receipt.');
      return;
    }

    try {
      const result = await convertMutation.mutateAsync({
        receiptId: receipt.receiptId,
        tripId,
      });
      const expenseData = result?.expenseData as
        | {
            merchantName?: string;
            amountLocal?: number;
            date?: string;
            extractedItems?: Array<{ name?: string; price?: number; quantity?: number }>;
          }
        | undefined;
      if (typeof window !== 'undefined' && expenseData) {
        window.sessionStorage.setItem(
          PENDING_RECEIPT_STORAGE_KEY,
          JSON.stringify({
            receiptId: receipt.receiptId,
            tripId,
            merchant: expenseData.merchantName || receipt.ocrData?.merchantName,
            totalAmount: expenseData.amountLocal ?? receipt.ocrData?.totalAmount,
            date: expenseData.date
              ? String(expenseData.date).slice(0, 10)
              : undefined,
            items: (expenseData.extractedItems ?? []).map((item) => ({
              name: item.name || 'Item',
              price: Number(item.price || 0),
              quantity: Number(item.quantity || 1),
            })),
          }),
        );
      }
      router.push(`/receipts/confirm?receiptId=${encodeURIComponent(receipt.receiptId)}&tripId=${encodeURIComponent(tripId)}`);
    } catch (err) {
      showToast.fromError(err, 'Could not convert receipt');
    }
  };

  const handleDelete = (receipt: ReceiptItem) => {
    showConfirmDialog({
      title: 'Delete receipt',
      message: `Permanently delete receipt${receipt.ocrData?.merchantName ? ` from ${receipt.ocrData.merchantName}` : ''}?`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => {
        void deleteMutation
          .mutateAsync(receipt.receiptId)
          .then(() => showToast.success('Receipt deleted'))
          .catch((err) => showToast.fromError(err, 'Could not delete receipt'));
      },
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
              Receipts Library
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Inspect OCR status, correct extracted amounts, or convert scans into trip expenses.
            </Typography>
          </div>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={() =>
            router.push(
              selectedTripId
                ? `/receipts/upload?tripId=${encodeURIComponent(selectedTripId)}`
                : '/receipts/upload',
            )
          }
          leftIcon={<AppIcon name="camera" size={16} />}
        >
          Scan Receipt
        </Button>
      </div>

      {/* Filters */}
      <Card variant="outlined" padding="md">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label
            className="flex flex-col gap-1.5 text-sm font-semibold"
            style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
          >
            Filter by trip
            <select
              value={selectedTripId}
              onChange={(e) => setSelectedTripId(e.target.value)}
              className="min-h-11 rounded-xl border bg-transparent px-3 text-sm"
              style={{
                borderColor: 'var(--token-semantic-colors-border-default)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              <option value="">All my receipts</option>
              {trips.map((trip) => (
                <option key={trip._id} value={trip._id}>
                  {trip.title}
                </option>
              ))}
            </select>
          </label>
          <label
            className="flex flex-col gap-1.5 text-sm font-semibold"
            style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
          >
            OCR status
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-11 rounded-xl border bg-transparent px-3 text-sm"
              style={{
                borderColor: 'var(--token-semantic-colors-border-default)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              <option value="">All statuses</option>
              <option value="COMPLETED">Completed</option>
              <option value="REVIEWED">Reviewed</option>
              <option value="PROCESSING">Processing</option>
              <option value="UPLOADED">Uploaded</option>
              <option value="FAILED">Failed</option>
            </select>
          </label>
        </div>
      </Card>

      {activeQuery.isLoading && !activeQuery.data ? (
        <div className="space-y-3">
          <Skeleton height={110} />
          <Skeleton height={110} />
        </div>
      ) : activeQuery.isError ? (
        <RetryErrorState
          title="Could not load receipts"
          message={
            activeQuery.error instanceof Error
              ? activeQuery.error.message
              : 'Unable to fetch uploaded receipts.'
          }
          onRetry={() => void activeQuery.refetch()}
        />
      ) : receipts.length === 0 ? (
        <EmptyState
          icon="receipt"
          title="No receipts found"
          description="Upload a receipt photo to extract totals and turn it into an expense."
          actionLabel="Upload Receipt"
          onAction={() => router.push('/receipts/upload')}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {receipts.map((receipt) => {
            const total = receipt.ocrData?.totalAmount;
            const currency = receipt.ocrData?.currency || 'INR';
            const canConvert =
              receipt.status === 'COMPLETED' || receipt.status === 'REVIEWED';

            return (
              <Card key={receipt.receiptId} variant="outlined" padding="md" className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Typography variant="subtitle" weight="bold" color="textPrimary">
                        {receipt.ocrData?.merchantName || 'Untitled receipt'}
                      </Typography>
                      <Badge
                        variant={STATUS_BADGES[receipt.status] || 'neutral'}
                        size="sm"
                        label={receipt.status}
                      />
                    </div>
                    <p
                      className="mt-1 text-xs"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      {receipt.ocrData?.date
                        ? formatShortDate(receipt.ocrData.date)
                        : receipt.createdAt
                          ? `Uploaded ${formatShortDate(receipt.createdAt)}`
                          : 'Pending scan'}{' '}
                      ·{' '}
                      {receipt.lineItemCount ??
                        receipt.ocrData?.lineItemCount ??
                        (receipt.ocrData?.extractedItems ?? []).length}{' '}
                      line items
                    </p>
                  </div>
                  {typeof total === 'number' ? (
                    <span
                      className="shrink-0 text-sm font-bold tabular-nums"
                      style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                    >
                      {formatCurrency(total, currency)}
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-2 border-t pt-2.5" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      router.push(
                        `/receipts/confirm?receiptId=${encodeURIComponent(receipt.receiptId)}${
                          receipt.tripId || selectedTripId
                            ? `&tripId=${encodeURIComponent(receipt.tripId || selectedTripId)}`
                            : ''
                        }`,
                      )
                    }
                  >
                    Open
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => openEditModal(receipt)}
                    leftIcon={<AppIcon name="pencil" size={13} />}
                  >
                    Edit OCR
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={reprocessMutation.isPending}
                    onClick={() => void handleReprocess(receipt.receiptId)}
                    leftIcon={<AppIcon name="refresh-cw" size={13} />}
                  >
                    Reprocess
                  </Button>
                  {canConvert ? (
                    <Button
                      variant="primary"
                      size="sm"
                      loading={convertMutation.isPending}
                      onClick={() => void handleConvert(receipt)}
                    >
                      Convert
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={deleteMutation.isPending}
                    onClick={() => handleDelete(receipt)}
                    leftIcon={<AppIcon name="trash-2" size={13} />}
                  >
                    Delete
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Edit Receipt OCR Modal */}
      <Modal
        isOpen={editingReceipt !== null}
        onClose={() => setEditingReceipt(null)}
        title="Edit receipt OCR metadata"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setEditingReceipt(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="receipt-edit-form"
              variant="primary"
              size="sm"
              loading={updateMutation.isPending}
            >
              Save changes
            </Button>
          </>
        }
      >
        <form id="receipt-edit-form" onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3">
          <Input
            label="Merchant name"
            value={editDraft.merchantName}
            onChangeText={(val) => setEditDraft((p) => ({ ...p, merchantName: val }))}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Total amount"
              type="number"
              step="0.01"
              min="0"
              value={editDraft.totalAmount}
              onChangeText={(val) => setEditDraft((p) => ({ ...p, totalAmount: val }))}
            />
            <Input
              label="Tax amount"
              type="number"
              step="0.01"
              min="0"
              value={editDraft.taxAmount}
              onChangeText={(val) => setEditDraft((p) => ({ ...p, taxAmount: val }))}
            />
            <Input
              label="Currency"
              maxLength={3}
              value={editDraft.currency}
              onChangeText={(val) =>
                setEditDraft((p) => ({ ...p, currency: val.toUpperCase() }))
              }
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Receipt date"
              type="date"
              value={editDraft.date}
              onChangeText={(val) => setEditDraft((p) => ({ ...p, date: val }))}
            />
            <label
              className="flex flex-col gap-1.5 text-sm font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              Status
              <select
                value={editDraft.status}
                onChange={(e) =>
                  setEditDraft((p) => ({
                    ...p,
                    status: e.target.value as ReceiptStatus,
                  }))
                }
                className="min-h-11 rounded-xl border bg-transparent px-3 text-sm"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                <option value="COMPLETED">Completed</option>
                <option value="REVIEWED">Reviewed</option>
                <option value="PROCESSING">Processing</option>
                <option value="FAILED">Failed</option>
              </select>
            </label>
          </div>
        </form>
      </Modal>
    </div>
  );
}
