'use client';

import React, { useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { CounterpartyBalance } from '@/api/ledger';
import { useAuth } from '@/features/auth/AuthContext';
import {
  normalizeSettlementTab,
  resolveEffectiveSettlementTab,
  type SettlementTabType,
} from '@/lib/dashboardNavigation';
import { useLedgerBalances, useMySettlements } from '@/hooks/useSettlements';
import { formatCurrency, getInitials } from '@/lib/formatters';
import { useRegionStore } from '@/stores/region.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { PageHeroBanner } from '@/design-system/components/PageHeroBanner';
import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

type TabType = SettlementTabType;

interface SettlementTransaction {
  _id?: string;
  id?: string;
  tripId?: string | { _id?: string; title?: string };
  tripName?: string;
  tripTitle?: string;
  fromName?: string;
  toName?: string;
  fromEmail?: string;
  toEmail?: string;
  fromUser?: { email?: string; displayName?: string };
  toUser?: { email?: string; displayName?: string };
  amount?: number;
  amountBase?: number;
  currency?: string;
  baseCurrency?: string;
  status?: string;
  reason?: string;
  note?: string;
}

interface CounterpartyRow {
  key: string;
  counterpartyId?: string;
  name: string;
  email?: string;
  subtitle: string;
  amount: number;
  currency: string;
  direction: 'owes_you' | 'you_owe' | 'settled';
  statusKey: string;
  primaryTripId: string;
}

const STATUS_BADGE: Record<
  string,
  { label: string; variant: 'default' | 'success' | 'warning' | 'danger' | 'info' }
> = {
  pending: { label: 'Pending', variant: 'warning' },
  initiated: { label: 'Initiated', variant: 'info' },
  partially_paid: { label: 'Partially Paid', variant: 'info' },
  paid: { label: 'Settled', variant: 'success' },
  confirmed: { label: 'Confirmed', variant: 'success' },
  disputed: { label: 'Disputed', variant: 'danger' },
  rejected: { label: 'Rejected', variant: 'danger' },
};

function mapCounterpartyRow(
  cp: CounterpartyBalance,
  currency: string,
): CounterpartyRow {
  const tripCount = Array.isArray(cp.tripIds) ? cp.tripIds.length : 0;
  const tripLabel =
    tripCount > 0
      ? `${tripCount} ${tripCount === 1 ? 'trip' : 'trips'}`
      : 'Cross-trip ledger';

  const clearedVolume = Math.max(cp.settledReceived || 0, cp.settledPaid || 0, cp.grossTheyOwe || 0);
  const subtitle =
    cp.direction === 'settled' || cp.status === 'paid'
      ? clearedVolume > 0
        ? `${tripLabel} · Cleared ${formatCurrency(clearedVolume, currency)}`
        : `${tripLabel} · All balances cleared`
      : cp.status === 'partially_paid'
        ? `${tripLabel} · Partially settled`
        : tripLabel;

  return {
    key: currency + ':' + (cp.counterpartyId || cp.counterpartyName),
    counterpartyId: cp.counterpartyId,
    name: cp.counterpartyName || 'Traveler',
    email: cp.counterpartyEmail,
    subtitle,
    amount: Math.abs(cp.netAmount || 0),
    currency,
    direction: cp.direction,
    statusKey: (cp.status || (cp.direction === 'settled' ? 'paid' : 'pending')).toLowerCase(),
    primaryTripId: cp.tripIds?.[0] || '',
  };
}

export function SettlementsListClient({ initialTab }: { initialTab?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const regionCurrency = useRegionStore((s) => s.currency) || 'INR';
  const queryTab = searchParams.get('tab') ?? initialTab;
  const [userSelectedTab, setUserSelectedTab] = useState<TabType | null>(() =>
    normalizeSettlementTab(initialTab),
  );

  const {
    data,
    isLoading,
    isFetching: isFetchingSettlements,
    isError,
    refetch,
  } = useMySettlements({ refetchInterval: 10_000 });
  const {
    data: ledger,
    isLoading: isLoadingLedger,
    isError: isLedgerError,
    isFetching: isFetchingLedger,
    refetch: refetchLedger,
  } = useLedgerBalances();

  const identitySet = useMemo(
    () =>
      new Set(
        [user?._id, user?.id, user?.firebaseUid].filter((v): v is string =>
          Boolean(v),
        ),
      ),
    [user?._id, user?.id, user?.firebaseUid],
  );

  const legacyReceivables = useMemo<SettlementTransaction[]>(() => {
    const raw = (data as { toReceive?: SettlementTransaction[]; transactions?: Array<SettlementTransaction & { from?: string; to?: string }> } | undefined);
    if (Array.isArray(raw?.toReceive) && raw.toReceive.length > 0) return raw.toReceive;
    if (Array.isArray(raw?.transactions)) {
      return raw.transactions.filter((tx) => tx.to && identitySet.has(String(tx.to)));
    }
    return [];
  }, [data, identitySet]);

  const legacyPayables = useMemo<SettlementTransaction[]>(() => {
    const raw = (data as { toPay?: SettlementTransaction[]; transactions?: Array<SettlementTransaction & { from?: string; to?: string }> } | undefined);
    if (Array.isArray(raw?.toPay) && raw.toPay.length > 0) return raw.toPay;
    if (Array.isArray(raw?.transactions)) {
      return raw.transactions.filter((tx) => tx.from && identitySet.has(String(tx.from)));
    }
    return [];
  }, [data, identitySet]);

  const summary = (data as {
    summary?: {
      totalToReceive?: number;
      totalToPay?: number;
      netPosition?: number;
      byCurrency?: { currency: string; totalOwed: number; totalReceivable: number }[];
    };
  } | undefined)?.summary;

  const ledgerGroups = ledger?.byCurrency;
  const groups = ledgerGroups && ledgerGroups.length > 1
    ? ledgerGroups.map(({ baseCurrency, netPayable, netReceivable }) => ({
        currency: baseCurrency, totalOwed: netPayable, totalReceivable: netReceivable,
      }))
    : Array.isArray(summary?.byCurrency) ? summary.byCurrency : [];
  const currencies = new Set(groups.map((group) => group.currency));
  for (const tx of [...legacyReceivables, ...legacyPayables]) {
    const code = tx.baseCurrency || tx.currency;
    if (code) currencies.add(code);
  }
  if (ledger?.baseCurrency) currencies.add(ledger.baseCurrency);
  // The cross-trip ledger does not guarantee conversion to its first trip's currency.
  const mixed = ledger?.status === 'mixed' || currencies.size > 1;
  const ledgerBalances = mixed ? undefined : ledger;
  const displayCurrency = ledgerBalances?.baseCurrency || groups[0]?.currency || regionCurrency;

  // Drive all summary figures from AuthoritativeBalances first so header metrics & counterparty rows never contradict.
  const totalReceivable = useMemo(() => {
    if (mixed) return 0;
    if (typeof ledgerBalances?.netReceivable === 'number') {
      return ledgerBalances.netReceivable;
    }
    if (typeof summary?.totalToReceive === 'number') {
      return summary.totalToReceive;
    }
    return legacyReceivables.reduce((sum, tx) => sum + (tx.amountBase ?? tx.amount ?? 0), 0);
  }, [mixed, ledgerBalances, legacyReceivables, summary]);

  const totalPayable = useMemo(() => {
    if (mixed) return 0;
    if (typeof ledgerBalances?.netPayable === 'number') {
      return ledgerBalances.netPayable;
    }
    if (typeof summary?.totalToPay === 'number') {
      return summary.totalToPay;
    }
    return legacyPayables.reduce((sum, tx) => sum + (tx.amountBase ?? tx.amount ?? 0), 0);
  }, [mixed, ledgerBalances, legacyPayables, summary]);

  const netBalance = useMemo(() => {
    if (typeof ledgerBalances?.netBalance === 'number') {
      return ledgerBalances.netBalance;
    }
    if (typeof summary?.netPosition === 'number') {
      return summary.netPosition;
    }
    return totalReceivable - totalPayable;
  }, [ledgerBalances, summary, totalReceivable, totalPayable]);

  const isPositiveNet = netBalance >= 0;
  const isSettledNet = Math.abs(netBalance) < 0.01;

  const pendingCount = useMemo(() => {
    if (typeof ledgerBalances?.pendingSettlementCount === 'number') {
      return ledgerBalances.pendingSettlementCount;
    }
    return [...legacyReceivables, ...legacyPayables].filter((tx) => {
      const st = (tx.status || 'pending').toLowerCase();
      return st === 'pending' || st === 'initiated';
    }).length;
  }, [ledgerBalances, legacyReceivables, legacyPayables]);

  const { receivableRows, payableRows, settledRows } = useMemo(() => {
    const counterparties = mixed && ledgerGroups && ledgerGroups.length > 1
      ? ledgerGroups.flatMap((group) => group.counterparties.map((cp) => ({
          ...cp, baseCurrency: group.baseCurrency,
        })))
      : ledgerBalances?.counterparties;
    if (Array.isArray(counterparties)) {
      const rec: CounterpartyRow[] = [];
      const pay: CounterpartyRow[] = [];
      const set: CounterpartyRow[] = [];

      for (const cp of counterparties) {
        const row = mapCounterpartyRow(cp, cp.baseCurrency || displayCurrency);
        if (cp.direction === 'owes_you' && row.amount >= 0.01) {
          rec.push(row);
        } else if (cp.direction === 'you_owe' && row.amount >= 0.01) {
          pay.push(row);
        } else if (cp.direction === 'settled' || cp.status === 'paid') {
          set.push(row);
        }

        // Also surface historically cleared volume under Settled even if new open trip expenses exist (WAK-16)
        const clearedVolume = Math.max(cp.settledReceived || 0, cp.settledPaid || 0);
        if (cp.direction !== 'settled' && cp.status !== 'paid' && clearedVolume >= 0.01) {
          set.push({
            ...row,
            key: `${row.key}-settled-history`,
            subtitle: `${row.subtitle} · Previously settled`,
            amount: clearedVolume,
            direction: 'settled',
            statusKey: 'confirmed',
          });
        }
      }

      return { receivableRows: rec, payableRows: pay, settledRows: set };
    }

    const toLegacyRow = (
      tx: SettlementTransaction,
      direction: 'owes_you' | 'you_owe',
      idx: number,
    ): CounterpartyRow => {
      const isRec = direction === 'owes_you';
      const tripId = typeof tx.tripId === 'string' ? tx.tripId : tx.tripId?._id || '';
      const rawName =
        (isRec ? tx.fromName || tx.fromUser?.displayName : tx.toName || tx.toUser?.displayName) ||
        'Traveler';
      const tripTitle =
        tx.tripName ||
        tx.tripTitle ||
        (typeof tx.tripId === 'object' ? tx.tripId?.title : '') ||
        '';
      // Avoid repeating the person's own name as the trip subtitle.
      const contextLabel =
        tripTitle && tripTitle.trim().toLowerCase() !== rawName.trim().toLowerCase()
          ? tripTitle
          : '1 trip';

      return {
        key: tx._id || tx.id || `${tripId}_${idx}`,
        name: rawName,
        email: isRec ? tx.fromEmail || tx.fromUser?.email : tx.toEmail || tx.toUser?.email,
        subtitle: tx.reason || tx.note ? `${contextLabel} · ${tx.reason || tx.note}` : contextLabel,
        amount: tx.amountBase ?? tx.amount ?? 0,
        currency: tx.baseCurrency || tx.currency || displayCurrency,
        direction,
        statusKey: (tx.status || 'pending').toLowerCase(),
        primaryTripId: tripId,
      };
    };

    const allLegacyRec = legacyReceivables.map((tx, i) => toLegacyRow(tx, 'owes_you', i));
    const allLegacyPay = legacyPayables.map((tx, i) => toLegacyRow(tx, 'you_owe', i));

    return {
      receivableRows: allLegacyRec.filter((r) => r.statusKey !== 'confirmed' && r.statusKey !== 'paid'),
      payableRows: allLegacyPay.filter((r) => r.statusKey !== 'confirmed' && r.statusKey !== 'paid'),
      settledRows: [
        ...allLegacyRec.filter((r) => r.statusKey === 'confirmed' || r.statusKey === 'paid'),
        ...allLegacyPay.filter((r) => r.statusKey === 'confirmed' || r.statusKey === 'paid'),
      ],
    };
  }, [mixed, ledgerGroups, ledgerBalances, displayCurrency, legacyReceivables, legacyPayables]);

  const pendingRows = useMemo(
    () => [...payableRows, ...receivableRows],
    [payableRows, receivableRows],
  );

  const urlTab = normalizeSettlementTab(queryTab);
  const activeTab =
    urlTab ||
    userSelectedTab ||
    resolveEffectiveSettlementTab({
      explicitTab: queryTab,
      receivableCount: receivableRows.length,
      payableCount: payableRows.length,
    });

  const handleTabChange = (nextTab: TabType) => {
    setUserSelectedTab(nextTab);
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', nextTab);
    router.replace(`/settlements?${params.toString()}`, { scroll: false });
  };

  const handleRefresh = () => {
    void Promise.all([refetch(), refetchLedger()]);
  };

  if (isLoading || isLoadingLedger) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Skeleton height={160} />
        <Skeleton height={44} />
        <Skeleton height={110} />
        <Skeleton height={110} />
      </div>
    );
  }

  if (isError || isLedgerError) {
    return (
      <RetryErrorState
        title="Unable to Load Settlements"
        message="We could not verify all balances. Retry to refresh your settlements."
        onRetry={handleRefresh}
      />
    );
  }

  const displayedList =
    activeTab === 'pending'
      ? pendingRows
      : activeTab === 'receivable'
        ? receivableRows
        : activeTab === 'payable'
          ? payableRows
          : settledRows;

  const ledgerStatus = ledgerBalances?.status || (isSettledNet ? 'settled' : isPositiveNet ? 'in_credit' : 'in_debt');

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 lg:flex lg:h-[calc(100dvh-7.5rem)] lg:flex-col lg:overflow-hidden">
      <PageHeroBanner
        className="shrink-0"
        eyebrow="SETTLEMENT LEDGER"
        title="Settlements"
        subtitle="Authoritative cross-trip balances and counterparty settlements."
        actions={
          <Button
            variant="glass"
            size="sm"
            loading={isFetchingSettlements || isFetchingLedger}
            onClick={handleRefresh}
            leftIcon={<AppIcon name="refresh-cw" size={16} />}
            style={{ borderRadius: 'var(--token-semantic-radii-pill)' }}
          >
            Refresh
          </Button>
        }
      />

      {/* Unified Settlement & Ledger Summary Card */}
      <GlassCard variant="prominent" padding="lg" pattern="hero" patternDensity="subtle" className="shrink-0">
        {mixed ? (
          <div className="space-y-2">
            <h2 className="font-bold">Balances by currency</h2>
            {groups.length === 0 && <p>Review each trip separately. Currencies cannot be combined.</p>}
            {groups.map(({ currency, totalOwed, totalReceivable }) => (
              <p key={currency} className="tabular-nums">
                {currency} · You owe {formatCurrency(totalOwed, currency)}
                {' · '}You’ll receive {formatCurrency(totalReceivable, currency)}
              </p>
            ))}
          </div>
        ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  ledgerStatus === 'settled'
                    ? 'success'
                    : ledgerStatus === 'in_credit'
                      ? 'info'
                      : 'warning'
                }
                size="sm"
              >
                {ledgerStatus.replace('_', ' ').toUpperCase()}
              </Badge>
              <Badge variant="default" size="sm">
                {displayCurrency}
              </Badge>
            </div>
            {pendingCount > 0 && (
              <Badge variant="warning" size="sm">
                {pendingCount} Pending Settlement{pendingCount === 1 ? '' : 's'}
              </Badge>
            )}
          </div>

          <div className="tabular-nums">
            <Typography variant="caption" color="textSecondary">
              Net Position
            </Typography>
            <p
              className="mt-1 text-3xl font-extrabold"
              style={{
                color: isSettledNet
                  ? 'var(--token-semantic-colors-text-primary)'
                  : isPositiveNet
                    ? 'var(--token-semantic-colors-positive)'
                    : 'var(--token-semantic-colors-negative)',
              }}
            >
              {isSettledNet ? '' : isPositiveNet ? '+' : '−'}
              {formatCurrency(Math.abs(netBalance), displayCurrency)}
            </p>
          </div>

          <div
            className="grid grid-cols-2 gap-4 border-t pt-4 sm:grid-cols-4 tabular-nums"
            style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
          >
            <div>
              <Typography variant="caption" color="textSecondary">
                TOTAL TRIP SPEND
              </Typography>
              <Typography variant="body" weight="bold" color="textPrimary">
                {formatCurrency(ledgerBalances?.totalTripSpend ?? 0, displayCurrency)}
              </Typography>
            </div>
            <div>
              <Typography variant="caption" color="textSecondary">
                YOUR SHARE
              </Typography>
              <Typography variant="body" weight="bold" color="textPrimary">
                {formatCurrency(ledgerBalances?.myShare ?? 0, displayCurrency)}
              </Typography>
            </div>
            <div>
              <Typography variant="caption" color="textSecondary">
                YOU&apos;LL RECEIVE
              </Typography>
              <p
                className="text-base font-bold"
                style={{ color: 'var(--token-semantic-colors-positive)' }}
              >
                {formatCurrency(totalReceivable, displayCurrency)}
              </p>
            </div>
            <div>
              <Typography variant="caption" color="textSecondary">
                YOU OWE
              </Typography>
              <p
                className="text-base font-bold"
                style={{ color: 'var(--token-semantic-colors-negative)' }}
              >
                {formatCurrency(totalPayable, displayCurrency)}
              </p>
            </div>
          </div>
        </div>
        )}
      </GlassCard>

      {/* Segmented Control */}
      <div className="shrink-0">
        <SegmentedTabs<TabType>
          tabs={[
            { key: 'pending', label: `Pending (${pendingRows.length})` },
            { key: 'receivable', label: `To Receive (${receivableRows.length})` },
            { key: 'payable', label: `To Pay (${payableRows.length})` },
            { key: 'settled', label: `Settled (${settledRows.length})` },
          ]}
          activeKey={activeTab}
          onChange={handleTabChange}
        />
      </div>

      {/* Counterparty List */}
      <div className="min-w-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
        {displayedList.length === 0 ? (
          <Card variant="outlined" padding="lg">
            <EmptyState
              icon="check-circle"
              title={
                activeTab === 'pending'
                  ? 'No Pending Settlements'
                  : activeTab === 'receivable'
                    ? 'No Receivables Pending'
                    : activeTab === 'payable'
                      ? 'Nothing to Pay'
                      : 'No Settled Balances Yet'
              }
              description={
                activeTab === 'pending'
                  ? 'All trip balances are settled right now.'
                  : activeTab === 'receivable'
                    ? 'Everyone has settled up what they owe you across active trips.'
                    : activeTab === 'payable'
                      ? 'You do not owe any pending trip transfers right now.'
                      : 'Completed settlements across your trips will appear here.'
              }
              actionLabel="Browse Trips"
              onAction={() => router.push('/trips')}
            />
          </Card>
        ) : (
          <div className="space-y-3 pb-1">
            {displayedList.map((row) => {
              const isReceivable = row.direction === 'owes_you';
              const isSettled = row.direction === 'settled' || activeTab === 'settled';
              const badge = STATUS_BADGE[row.statusKey] || STATUS_BADGE.pending;

              const navigateToDetail = () => {
                if (row.primaryTripId) {
                  router.push(`/settlements/${row.primaryTripId}`);
                } else {
                  router.push('/trips');
                }
              };

              return (
                <GlassCard key={row.key} variant="medium" padding="md">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={navigateToDetail}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                  >
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold"
                      style={{
                        backgroundColor: 'var(--token-semantic-colors-accent-soft)',
                        color: 'var(--token-semantic-colors-accent)',
                      }}
                    >
                      {getInitials(row.name)}
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Typography variant="body" weight="bold" color="textPrimary">
                          {row.name}
                        </Typography>
                        {activeTab === 'pending' && !isSettled ? (
                          <Badge variant={isReceivable ? 'success' : 'warning'} size="sm">
                            {isReceivable ? 'Owes you' : 'You owe'}
                          </Badge>
                        ) : null}
                        {row.email && (
                          <Badge variant="default" size="sm">
                            {row.email}
                          </Badge>
                        )}
                      </div>
                      <Typography variant="caption" color="textSecondary" truncate>
                        {row.subtitle}
                      </Typography>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    {!mixed && isReceivable && row.counterpartyId && (
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<AppIcon name="bell" size={14} />}
                        onClick={() => {
                          const params = new URLSearchParams({
                            create: '1',
                            type: 'settlement',
                            targetUserId: row.counterpartyId || '',
                            amount: String(row.amount),
                            ...(row.primaryTripId ? { tripId: row.primaryTripId } : {}),
                          });
                          router.push(`/reminders?${params.toString()}`);
                        }}
                      >
                        Remind
                      </Button>
                    )}

                    <button
                      type="button"
                      onClick={navigateToDetail}
                      className="flex items-center gap-2 text-right cursor-pointer"
                    >
                      <div className="tabular-nums">
                        <p
                          className="text-base font-bold"
                          style={{
                            color: isSettled
                              ? 'var(--token-semantic-colors-positive)'
                              : isReceivable
                                ? 'var(--token-semantic-colors-positive)'
                                : 'var(--token-semantic-colors-negative)',
                          }}
                        >
                          {isSettled
                            ? formatCurrency(0, row.currency)
                            : `${isReceivable ? '+' : '−'}${formatCurrency(row.amount, row.currency)}`}
                        </p>
                        <Badge variant={badge.variant} size="sm">
                          {badge.label}
                        </Badge>
                      </div>
                      <AppIcon
                        name="chevron-right"
                        size={18}
                        color="var(--token-semantic-colors-text-tertiary)"
                      />
                    </button>
                  </div>
                </div>
                </GlassCard>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
