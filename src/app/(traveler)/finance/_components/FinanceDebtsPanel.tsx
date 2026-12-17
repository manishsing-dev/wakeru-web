'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useCreateDebt,
  useDebtDetails,
  useDebtSummary,
  useLendingSummary,
  useRecordRepayment,
  useSettleDebt,
} from '@/hooks/useFinance';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

export function FinanceDebtsPanel({
  currency,
  lendingRecords,
  onOpenAddIou,
}: {
  currency: string;
  lendingRecords: Array<Record<string, unknown>>;
  onOpenAddIou: () => void;
}) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'settled'>('all');
  const [debtModalOpen, setDebtModalOpen] = useState(false);
  const [debtType, setDebtType] = useState<'lent' | 'borrowed'>('lent');
  const [debtName, setDebtName] = useState('');
  const [debtReason, setDebtReason] = useState('');
  const [debtAmount, setDebtAmount] = useState('');

  const { data: debtSummary } = useDebtSummary({ includeTrips: true });
  const { data: lendingSummary } = useLendingSummary();
  const {
    data: debtDetails,
    isLoading: isLoadingDetails,
  } = useDebtDetails({
    includeTrips: true,
    status: statusFilter === 'all' ? undefined : statusFilter,
  });

  const createDebtMutation = useCreateDebt();
  const settleDebtMutation = useSettleDebt();
  const recordRepaymentMutation = useRecordRepayment();

  const detailItems = debtDetails?.transactions ?? [];
  const netOutstanding = Number(lendingSummary?.netOutstanding ?? 0);

  const handleCreateDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(debtAmount);
    if (!debtName.trim() || !debtReason.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      showToast.warning('Required Fields', 'Enter name, reason, and positive amount.');
      return;
    }
    try {
      await createDebtMutation.mutateAsync({
        type: debtType,
        name: debtName.trim(),
        reason: debtReason.trim(),
        amount: numeric,
        currency,
        date: new Date().toISOString(),
      });
      showToast.success('Debt Recorded', 'Entry added to your debt register.');
      setDebtName('');
      setDebtReason('');
      setDebtAmount('');
      setDebtModalOpen(false);
    } catch (err) {
      showToast.fromError(err, 'Debt Creation Failed');
    }
  };

  const handleSettleDebt = (debtId: string, label: string) => {
    showConfirmDialog({
      title: 'Settle Debt?',
      message: `Mark ${label} as settled?`,
      confirmLabel: 'Mark Settled',
      onConfirm: () => {
        settleDebtMutation.mutate(debtId, {
          onSuccess: () => showToast.success('Settled', 'Debt marked as settled.'),
          onError: (err) => showToast.fromError(err, 'Settlement Failed'),
        });
      },
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Typography variant="subtitle" weight="bold" color="textPrimary">
            Personal Lending &amp; Group Debts
          </Typography>
          {debtSummary ? (
            <Badge
              variant="neutral"
              label={`Owed to you: ${formatCurrency(debtSummary.totalOwed ?? 0, currency)}`}
            />
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push('/settlements')}
          >
            Open Trip Settlements
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDebtModalOpen(true)}
            leftIcon={<AppIcon name="plus" size={15} />}
          >
            Add Debt
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={onOpenAddIou}
            leftIcon={<AppIcon name="plus" size={16} />}
          >
            Add IOU
          </Button>
        </div>
      </div>

      {/* Lending Summary Strip (API-257) */}
      {lendingSummary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 tabular-nums">
          <Card variant="outlined" padding="sm">
            <Typography variant="caption" color="textSecondary">
              OUTSTANDING LENT
            </Typography>
            <Typography variant="h3" weight="bold" color="success">
              {formatCurrency(lendingSummary.outstandingLent ?? 0, currency)}
            </Typography>
          </Card>
          <Card variant="outlined" padding="sm">
            <Typography variant="caption" color="textSecondary">
              OUTSTANDING BORROWED
            </Typography>
            <Typography variant="h3" weight="bold" color="danger">
              {formatCurrency(lendingSummary.outstandingBorrowed ?? 0, currency)}
            </Typography>
          </Card>
          <Card variant="outlined" padding="sm">
            <Typography variant="caption" color="textSecondary">
              NET BALANCE
            </Typography>
            <Typography
              variant="h3"
              weight="bold"
              color={netOutstanding >= 0 ? 'success' : 'danger'}
            >
              {netOutstanding >= 0 ? '+' : '−'}
              {formatCurrency(Math.abs(netOutstanding), currency)}
            </Typography>
          </Card>
          <Card variant="outlined" padding="sm">
            <Typography variant="caption" color="textSecondary">
              OPEN / SETTLED
            </Typography>
            <Typography variant="h3" weight="bold" color="textPrimary">
              {lendingSummary.pendingCount ?? 0} / {lendingSummary.settledCount ?? 0}
            </Typography>
          </Card>
        </div>
      )}

      {/* Detailed Debt Register (API-263 & API-261) */}
      <Card variant="outlined" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Typography variant="bodySm" weight="bold" color="textPrimary">
            Debt &amp; Settlement Breakdown ({debtDetails?.count ?? detailItems.length})
          </Typography>
          <SegmentedTabs<'all' | 'pending' | 'settled'>
            tabs={[
              { key: 'all', label: 'All' },
              { key: 'pending', label: 'Pending' },
              { key: 'settled', label: 'Settled' },
            ]}
            activeKey={statusFilter}
            onChange={setStatusFilter}
            size="sm"
            compact
          />
        </div>

        {isLoadingDetails ? (
          <Skeleton height={90} />
        ) : detailItems.length === 0 ? (
          <Typography variant="bodySm" color="textSecondary">
            No matching debt entries found.
          </Typography>
        ) : (
          <div className="space-y-2">
            {detailItems.map((item, idx) => {
              const id = String(item._id || '');
              const isTrip = Boolean(item.tripId || item.settlementId);
              const tripTitle =
                typeof item.tripId === 'object' && item.tripId?.title
                  ? item.tripId.title
                  : undefined;
              const label =
                item.reason ||
                (item.fromName && item.toName
                  ? `${item.fromName} -> ${item.toName}`
                  : 'Debt item');
              return (
                <div
                  key={id || `debt-detail-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-2.5"
                  style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Typography variant="bodySm" weight="semibold" color="textPrimary">
                        {label}
                      </Typography>
                      <Badge
                        variant={
                          item.status === 'settled' || item.status === 'confirmed'
                            ? 'success'
                            : 'warning'
                        }
                        label={item.status || 'pending'}
                      />
                      {tripTitle ? <Badge variant="info" label={tripTitle} /> : null}
                    </div>
                    <Typography variant="caption" color="textSecondary">
                      {item.fromName || item.from || '--'} → {item.toName || item.to || '--'}
                      {item.createdAt ? ` · ${formatDate(item.createdAt)}` : ''}
                    </Typography>
                  </div>

                  <div className="flex items-center gap-2">
                    <Typography variant="bodySm" weight="bold" color="textPrimary" className="tabular-nums">
                      {formatCurrency(
                        item.amountBase ?? item.amount ?? 0,
                        item.currency || currency,
                      )}
                    </Typography>
                    {!isTrip && id && item.status !== 'settled' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        loading={settleDebtMutation.isPending}
                        onClick={() => handleSettleDebt(id, label)}
                      >
                        Settle
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Personal Lending IOUs */}
      {lendingRecords.length === 0 ? (
        <EmptyState
          icon="users"
          title="No lending or borrowing IOUs"
          description="Keep track of informal loans with friends alongside your trip settlements."
          actionLabel="Record IOU"
          onAction={onOpenAddIou}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {lendingRecords.map((rec) => {
            const id = String(rec._id || '');
            const type = rec.type === 'borrowed' ? 'borrowed' : 'lent';
            const remaining = Number(
              (rec as { outstandingAmount?: number }).outstandingAmount ??
                rec.remainingAmount ??
                rec.amount ??
                0,
            );
            const displayName = String(
              (rec as { name?: string }).name || rec.personName || 'Friend',
            );
            const status = String(rec.status || 'pending');
            return (
              <Card key={id} variant="outlined" padding="md" className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <Typography variant="subtitle" weight="bold" color="textPrimary">
                      {displayName}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {type === 'lent' ? 'You lent' : 'You borrowed'}
                    </Typography>
                  </div>
                  <Badge
                    variant={
                      status === 'settled'
                        ? 'success'
                        : type === 'lent'
                          ? 'info'
                          : 'warning'
                    }
                    label={status}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Typography
                    variant="h3"
                    weight="bold"
                    color={type === 'lent' ? 'success' : 'danger'}
                  >
                    {formatCurrency(remaining, currency)}
                  </Typography>
                  {status !== 'settled' && remaining > 0 ? (
                    <Button
                      variant="outline"
                      size="sm"
                      loading={recordRepaymentMutation.isPending}
                      onClick={() =>
                        void recordRepaymentMutation.mutateAsync({
                          id,
                          data: { amount: remaining },
                        })
                      }
                    >
                      Mark Settled
                    </Button>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Direct Debt Create Modal (API-260) */}
      <Modal
        isOpen={debtModalOpen}
        onClose={() => setDebtModalOpen(false)}
        title="Record Debt Entry"
        size="sm"
      >
        <form onSubmit={(e) => void handleCreateDebt(e)} className="space-y-4">
          <SegmentedTabs<'lent' | 'borrowed'>
            tabs={[
              { key: 'lent', label: 'Owed to Me' },
              { key: 'borrowed', label: 'I Owe' },
            ]}
            activeKey={debtType}
            onChange={setDebtType}
            size="sm"
          />
          <Input
            label="Person Name"
            placeholder="e.g. Ananya"
            value={debtName}
            onChangeText={setDebtName}
            required
          />
          <Input
            label="Reason"
            placeholder="e.g. Shared concert ticket"
            value={debtReason}
            onChangeText={setDebtReason}
            required
          />
          <Input
            label={`Amount (${currency})`}
            type="number"
            min="1"
            step="0.01"
            value={debtAmount}
            onChangeText={setDebtAmount}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDebtModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={createDebtMutation.isPending}>
              Save Debt
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
