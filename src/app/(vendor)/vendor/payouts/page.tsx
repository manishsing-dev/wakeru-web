'use client';

import React, { useMemo, useState } from 'react';
import { vendorApi } from '@/api/vendor';
import { useAuth } from '@/features/auth/AuthContext';
import {
  useCreateVendorPayoutBatch,
  useUpdateVendorPayouts,
  useVendorGstStatements,
  useVendorInvoices,
  useVendorLedger,
  useVendorPayouts,
  useVendorProfile,
  useVendorSession,
  useVendorWallet,
} from '@/hooks/useLocal';
import {
  firebaseReauthenticateWithGoogle,
  firebaseReauthenticateWithPassword,
} from '@/lib/firebaseAuth';
import { formatCurrency, formatDate, minorToMajor } from '@/lib/formatters';
import { getRegionMeta, useRegionStore } from '@/stores/region.store';
import { showToast } from '@/stores/toast.store';
import type { VendorGstStatement, VendorInvoice } from '@/types/local.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  PageHeader,
  ResponsiveDataView,
  type ResponsiveColumn,
} from '@/design-system/components/CompactShellPrimitives';
import { RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { KpiStrip, type KpiStripItem } from '@/design-system/components/StatCard';
import { Typography } from '@/design-system/components/Typography';

type ScheduleType = 'daily' | 'weekly' | 'monthly';

interface PayoutAccountShape {
  upiId?: string;
  accountNumberLast4?: string;
  bankAccountNumber?: string;
  ifscCode?: string;
  bankName?: string;
  accountHolderName?: string;
  payoutSchedule?: ScheduleType;
  razorpayLinkedAccountId?: string;
  stripeConnectedAccountId?: string;
  iban?: string;
  swiftCode?: string;
  bankCountry?: string;
  payoutCurrency?: string;
}

interface LedgerRowShape {
  id?: string;
  entryType?: string;
  amountMinor?: string | number | bigint | null;
  currency?: string;
  createdAt?: string;
}

type PayoutAccountUpdatePayload = Parameters<typeof vendorApi.updatePayoutSettings>[0];

function minorToMajorSafe(
  val: string | number | bigint | null | undefined,
  currency: string,
): number {
  return minorToMajor(val, currency);
}

function PayoutSettingsForm({
  existing,
  regionCode,
  defaultCurrency,
  defaultCountry,
  onSave,
  saving,
}: {
  existing?: PayoutAccountShape;
  regionCode: string;
  defaultCurrency: string;
  defaultCountry: string;
  onSave: (payload: PayoutAccountUpdatePayload) => void;
  saving: boolean;
}) {
  const isIndia = regionCode === 'IN';
  const [accountHolderName, setAccountHolderName] = useState(existing?.accountHolderName || '');
  const [upiId, setUpiId] = useState(existing?.upiId || '');
  const [bankName, setBankName] = useState(existing?.bankName || '');
  const [accountNumber, setAccountNumber] = useState(existing?.bankAccountNumber || '');
  const [ifscCode, setIfscCode] = useState(existing?.ifscCode || '');
  const [razorpayLinkedAccountId, setRazorpayLinkedAccountId] = useState(
    existing?.razorpayLinkedAccountId || '',
  );
  const [iban, setIban] = useState(existing?.iban || '');
  const [swiftCode, setSwiftCode] = useState(existing?.swiftCode || '');
  const [bankCountry, setBankCountry] = useState(existing?.bankCountry || defaultCountry);
  const [payoutCurrency, setPayoutCurrency] = useState(existing?.payoutCurrency || defaultCurrency);
  const [stripeConnectedAccountId, setStripeConnectedAccountId] = useState(
    existing?.stripeConnectedAccountId || '',
  );
  const [schedule, setSchedule] = useState<ScheduleType>(existing?.payoutSchedule || 'weekly');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isIndia) {
      if (
        !upiId.trim() &&
        !razorpayLinkedAccountId.trim() &&
        (!accountNumber.trim() || !ifscCode.trim())
      ) {
        showToast.warning(
          'Incomplete Payout Info',
          'Enter a UPI ID, Razorpay Linked Account, or Bank Account + IFSC.',
        );
        return;
      }
    } else if (!iban.trim() && !stripeConnectedAccountId.trim() && !accountNumber.trim()) {
      showToast.warning(
        'Incomplete Payout Info',
        'Enter an IBAN/Account Number, SWIFT code, or Stripe Connected Account ID.',
      );
      return;
    }

    onSave({
      accountHolderName: accountHolderName.trim() || 'Partner Account',
      payoutSchedule: schedule,
      payoutCurrency: payoutCurrency.trim().toUpperCase() || defaultCurrency,
      bankCountry: bankCountry.trim().toUpperCase() || defaultCountry,
      ...(isIndia
        ? {
            upiId: upiId.trim() || undefined,
            bankName: bankName.trim() || undefined,
            accountNumber: accountNumber.trim() || undefined,
            ifscCode: ifscCode.trim().toUpperCase() || undefined,
            razorpayLinkedAccountId: razorpayLinkedAccountId.trim() || undefined,
          }
        : {
            bankName: bankName.trim() || undefined,
            accountNumber: accountNumber.trim() || undefined,
            iban: iban.trim().toUpperCase() || undefined,
            swiftCode: swiftCode.trim().toUpperCase() || undefined,
            stripeConnectedAccountId: stripeConnectedAccountId.trim() || undefined,
          }),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="space-y-1.5">
        <Typography variant="caption" weight="semibold" color="textSecondary">
          Settlement Frequency ({regionCode} · {payoutCurrency})
        </Typography>
        <div className="flex flex-wrap gap-2">
          {(['daily', 'weekly', 'monthly'] as const).map((s) => (
            <Button
              key={s}
              type="button"
              size="sm"
              variant={schedule === s ? 'primary' : 'outline'}
              onClick={() => setSchedule(s)}
            >
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </Button>
          ))}
        </div>
      </div>

      {isIndia ? (
        <>
          <Input
            label="UPI VPA (Optional)"
            placeholder="business@okaxis"
            value={upiId}
            onChangeText={setUpiId}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Account Holder" value={accountHolderName} onChangeText={setAccountHolderName} />
            <Input label="Bank Name" value={bankName} onChangeText={setBankName} />
            <Input
              label="Account Number"
              placeholder={
                existing?.accountNumberLast4
                  ? `Saved ending •••• ${existing.accountNumberLast4}`
                  : 'Enter bank account number'
              }
              value={accountNumber}
              onChangeText={setAccountNumber}
            />
            <Input label="IFSC Code" value={ifscCode} onChangeText={setIfscCode} />
            <Input
              label="Razorpay Linked Account ID (Optional)"
              placeholder="acc_..."
              value={razorpayLinkedAccountId}
              onChangeText={setRazorpayLinkedAccountId}
            />
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input label="Account Holder" value={accountHolderName} onChangeText={setAccountHolderName} />
          <Input label="Bank Name" value={bankName} onChangeText={setBankName} />
          <Input
            label="IBAN / Routing Account"
            placeholder="DE89 3704 ..."
            value={iban}
            onChangeText={setIban}
          />
          <Input label="SWIFT / BIC Code" placeholder="COBADEFFXXX" value={swiftCode} onChangeText={setSwiftCode} />
          <Input
            label="Bank Country (ISO-2)"
            placeholder={defaultCountry}
            value={bankCountry}
            onChangeText={setBankCountry}
          />
          <Input
            label="Payout Currency"
            placeholder={defaultCurrency}
            value={payoutCurrency}
            onChangeText={setPayoutCurrency}
          />
          <Input
            label="Stripe Connected Account ID (Optional)"
            placeholder="acct_..."
            value={stripeConnectedAccountId}
            onChangeText={setStripeConnectedAccountId}
          />
        </div>
      )}

      <div className="flex justify-end">
        <Button type="submit" variant="primary" size="sm" isLoading={saving}>
          Save Payout Account
        </Button>
      </div>
    </form>
  );
}

export default function VendorPayoutsPage() {
  const { user } = useAuth();
  const regionCode = useRegionStore((s) => s.regionCode);
  const regionMeta = getRegionMeta(regionCode);

  const [ledgerPage, setLedgerPage] = useState(1);

  const {
    data: payoutsData,
    isLoading,
    isError: payoutsError,
    isFetching: payoutsFetching,
    refetch,
  } = useVendorPayouts();
  const {
    data: walletData,
    isLoading: walletLoading,
    isError: walletError,
    isFetching: walletFetching,
    refetch: refetchWallet,
  } = useVendorWallet();
  const {
    data: ledgerData,
    isLoading: ledgerLoading,
    isError: ledgerError,
    isFetching: ledgerFetching,
    refetch: refetchLedger,
  } = useVendorLedger(ledgerPage, 20);
  const {
    data: gstData,
    isError: gstError,
    isFetching: gstFetching,
    refetch: refetchGst,
  } = useVendorGstStatements();
  const {
    data: invoices = [],
    isError: invoicesError,
    isFetching: invoicesFetching,
    refetch: refetchInvoices,
  } = useVendorInvoices();
  const [selectedInvoice, setSelectedInvoice] = useState<VendorInvoice | null>(null);

  const { data: sessionData } = useVendorSession();
  const { data: vendorProfile } = useVendorProfile();
  const updatePayouts = useUpdateVendorPayouts();
  const createPayoutBatch = useCreateVendorPayoutBatch();

  const [pendingPayload, setPendingPayload] = useState<PayoutAccountUpdatePayload | null>(null);
  const [stepUpOpen, setStepUpOpen] = useState(false);
  const [stepUpMode, setStepUpMode] = useState<
    'wakeru_password' | 'partner_password' | 'email_confirm'
  >('wakeru_password');
  const [stepUpPassword, setStepUpPassword] = useState('');
  const [stepUpConfirmEmail, setStepUpConfirmEmail] = useState(user?.email || '');
  const [stepUpPhrase, setStepUpPhrase] = useState('');
  const [stepUpError, setStepUpError] = useState<string | null>(null);
  const [verifyingStepUp, setVerifyingStepUp] = useState(false);

  const vendorEmail =
    (typeof vendorProfile?.email === 'string' && vendorProfile.email) ||
    (typeof sessionData?.vendor?.email === 'string' && sessionData.vendor.email) ||
    user?.email ||
    '';
  const hasLinkedTravelerAccount = Boolean(
    vendorProfile?.mongoUserId || sessionData?.vendor?.mongoUserId || user?._id,
  );

  const existing = (payoutsData as { payoutAccount?: PayoutAccountShape } | undefined)
    ?.payoutAccount;
  const displayCurrency = walletData?.currency || existing?.payoutCurrency || regionMeta.currency;
  const walletAvailable = minorToMajorSafe(walletData?.walletBalanceMinor, displayCurrency);
  const escrowPending = minorToMajorSafe(walletData?.pendingEscrowMinor, displayCurrency);
  const completedPayoutsTotal = minorToMajorSafe(
    (payoutsData as { summary?: { completedEarningsMinor?: string | number | bigint } } | undefined)
      ?.summary?.completedEarningsMinor,
    displayCurrency,
  );
  const hasBalanceError = walletError;
  const hasCompletedError = payoutsError;

  const ledgerItems = (ledgerData?.items || []) as LedgerRowShape[];
  const ledgerTotal = ledgerData?.pagination?.total ?? ledgerItems.length;
  const ledgerTotalPages = Math.max(1, ledgerData?.pagination?.totalPages ?? Math.ceil(ledgerTotal / 20));
  const gstReport =
    gstData && !Array.isArray(gstData) ? (gstData as VendorGstStatement) : undefined;

  const kpis = useMemo<KpiStripItem[]>(
    () => [
      {
        label: 'Available Payout',
        value: hasBalanceError ? 'Unavailable' : formatCurrency(walletAvailable, displayCurrency),
        tone: hasBalanceError ? 'warning' : 'success',
      },
      {
        label: 'Held in Escrow',
        value: hasBalanceError ? 'Unavailable' : formatCurrency(escrowPending, displayCurrency),
        tone: hasBalanceError || escrowPending > 0 ? 'warning' : 'neutral',
      },
      {
        label: 'Completed',
        value: hasCompletedError ? 'Unavailable' : formatCurrency(completedPayoutsTotal, displayCurrency),
        tone: hasCompletedError ? 'warning' : 'accent',
      },
    ],
    [
      hasBalanceError,
      hasCompletedError,
      walletAvailable,
      escrowPending,
      completedPayoutsTotal,
      displayCurrency,
    ],
  );

  const ledgerColumns = useMemo<ResponsiveColumn<LedgerRowShape>[]>(
    () => [
      {
        key: 'type',
        header: 'Entry',
        renderCell: (entry) => (
          <Typography variant="body" weight="semibold" color="textPrimary">
            {entry.entryType || 'Ledger Entry'}
          </Typography>
        ),
      },
      {
        key: 'date',
        header: 'Date',
        renderCell: (entry) => (
          <Typography variant="caption" color="textSecondary">
            {entry.createdAt ? formatDate(entry.createdAt) : '—'}
          </Typography>
        ),
      },
      {
        key: 'amount',
        header: 'Amount',
        align: 'right',
        renderCell: (entry) => {
          const entryCurrency = entry.currency || displayCurrency;
          return (
            <span className="font-semibold tabular-nums">
              {formatCurrency(minorToMajorSafe(entry.amountMinor, entryCurrency), entryCurrency)}
            </span>
          );
        },
      },
    ],
    [displayCurrency],
  );

  const submitPayoutUpdate = async (payload: PayoutAccountUpdatePayload) => {
    try {
      await updatePayouts.mutateAsync(payload);
      showToast.success('Saved', 'Payout account updated.');
      setPendingPayload(null);
      setStepUpOpen(false);
      void refetch();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      const code = (err as { code?: string; statusCode?: number })?.code || '';
      const status = (err as { statusCode?: number })?.statusCode;
      if (status === 403 || code === 'STEP_UP_REQUIRED' || msg.toLowerCase().includes('step-up')) {
        setPendingPayload(payload);
        setStepUpConfirmEmail(vendorEmail);
        setStepUpPassword('');
        setStepUpPhrase('');
        setStepUpError(null);
        setStepUpMode(hasLinkedTravelerAccount ? 'wakeru_password' : 'partner_password');
        setStepUpOpen(true);
        return;
      }
      showToast.error('Save Failed', msg || 'Unable to save payout details.');
    }
  };

  const handleConfirmStepUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPayload) return;
    setStepUpError(null);
    setVerifyingStepUp(true);
    try {
      if (stepUpMode === 'wakeru_password') {
        if (!vendorEmail || !stepUpPassword.trim()) {
          setStepUpError('Enter your Wakeru account password to verify your identity.');
          return;
        }
        const idToken = await firebaseReauthenticateWithPassword(
          vendorEmail,
          stepUpPassword,
        );
        await vendorApi.verifyPayoutStepUp({ idToken });
      } else if (stepUpMode === 'partner_password') {
        if (!stepUpPassword.trim()) {
          setStepUpError('Enter your standalone partner password.');
          return;
        }
        await vendorApi.verifyPayoutStepUp({ password: stepUpPassword });
      } else {
        if (!stepUpConfirmEmail.trim() || stepUpPhrase.trim().toUpperCase() !== 'CONFIRM') {
          setStepUpError('Enter your registered partner email and type CONFIRM.');
          return;
        }
        await vendorApi.verifyPayoutStepUp({
          confirmEmail: stepUpConfirmEmail.trim(),
          confirmPhrase: stepUpPhrase.trim().toUpperCase(),
        });
      }
      setStepUpPassword('');
      setStepUpPhrase('');
      setStepUpError(null);
      await submitPayoutUpdate(pendingPayload);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Check your account password, Google verification, or email confirmation phrase.';
      setStepUpError(msg);
      showToast.error('Step-Up Verification Failed', msg);
    } finally {
      setVerifyingStepUp(false);
    }
  };

  const handleGoogleStepUp = async () => {
    if (!pendingPayload) return;
    setStepUpError(null);
    setVerifyingStepUp(true);
    try {
      const idToken = await firebaseReauthenticateWithGoogle();
      await vendorApi.verifyPayoutStepUp({ idToken });
      setStepUpPassword('');
      setStepUpPhrase('');
      setStepUpError(null);
      await submitPayoutUpdate(pendingPayload);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Google re-verification failed. Please try again.';
      setStepUpError(msg);
      showToast.error('Step-Up Verification Failed', msg);
    } finally {
      setVerifyingStepUp(false);
    }
  };

  if (isLoading && !payoutsData) {
    return (
      <div className="space-y-4">
        <Skeleton height={48} />
        <Skeleton height={120} />
        <Skeleton height={220} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={`${regionMeta.flag} ${regionMeta.label}`}
        title="Payouts, Escrow & Tax"
        subtitle={`${regionMeta.paymentRail} · Manage payout destinations, withdrawals, and GST/SAC statements.`}
        actions={
          <Button
            variant="primary"
            size="sm"
            disabled={walletAvailable <= 0 || walletError || walletLoading || walletFetching}
            isLoading={createPayoutBatch.isPending}
            onClick={() =>
              createPayoutBatch.mutate(undefined, {
                onSuccess: () => {
                  showToast.success('Payout Triggered', 'Batch payout request submitted.');
                  void refetch();
                },
                onError: (err: unknown) => {
                  showToast.error(
                    'Payout Failed',
                    err instanceof Error ? err.message : 'Unable to trigger payout.',
                  );
                },
              })
            }
            leftIcon={<AppIcon name="send" size={14} />}
          >
            Withdraw Balance
          </Button>
        }
      />

      <KpiStrip items={kpis} columnsClass="grid-cols-1 sm:grid-cols-3" ariaLabel="Wallet balances" />

      {walletError || payoutsError ? (
        <RetryErrorState
          title="Could not load current wallet or payout totals"
          message="Balances are shown as Unavailable until a fresh server read succeeds. Withdrawals are disabled."
          isRetrying={walletFetching || payoutsFetching}
          onRetry={() => {
            if (walletError) void refetchWallet();
            if (payoutsError) void refetch();
          }}
        />
      ) : null}

      <Card variant="outlined" padding="md" className="space-y-3">
        <Typography variant="h3" weight="bold" color="textPrimary">
          {regionCode === 'IN'
            ? 'Bank, UPI & Razorpay Destination'
            : `International Bank & Stripe Connect (${regionCode})`}
        </Typography>
        <PayoutSettingsForm
          key={`${regionCode}-${existing?.upiId || existing?.iban || existing?.bankAccountNumber || 'empty'}`}
          existing={existing}
          regionCode={regionCode}
          defaultCurrency={displayCurrency}
          defaultCountry={regionMeta.defaultCountryCode}
          saving={updatePayouts.isPending || verifyingStepUp}
          onSave={(payload) => void submitPayoutUpdate(payload)}
        />
      </Card>

      <Card variant="outlined" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Typography variant="h3" weight="bold" color="textPrimary">
            GST &amp; SAC Tax Statement
          </Typography>
          <Badge variant="info" size="sm">
            SAC {gstReport?.sacSummary?.[0]?.sacHsnCode || '998552'}
          </Badge>
        </div>
        {gstError ? (
          <RetryErrorState
            title="Could not load tax statement"
            message="Tax totals are unavailable right now. Retry to fetch current GST & SAC filings."
            isRetrying={gstFetching}
            onRetry={() => void refetchGst()}
          />
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 tabular-nums">
            <div
              className="rounded-lg border p-3"
              style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
            >
              <Typography variant="caption" color="textSecondary">
                Gross Booking Volume
              </Typography>
              <Typography variant="h3" weight="bold" color="textPrimary" className="mt-1">
                {formatCurrency(
                  minorToMajorSafe(
                    gstReport?.totals?.grossVolumeMinor,
                    gstReport?.currency || displayCurrency,
                  ),
                  gstReport?.currency || displayCurrency,
                )}
              </Typography>
            </div>
            <div
              className="rounded-lg border p-3"
              style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
            >
              <Typography variant="caption" color="textSecondary">
                Total Tax Collected
              </Typography>
              <Typography variant="h3" weight="bold" color="textPrimary" className="mt-1">
                {formatCurrency(
                  minorToMajorSafe(
                    gstReport?.totals?.taxTotalMinor,
                    gstReport?.currency || displayCurrency,
                  ),
                  gstReport?.currency || displayCurrency,
                )}
              </Typography>
            </div>
            <div
              className="rounded-lg border p-3"
              style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
            >
              <Typography variant="caption" color="textSecondary">
                Tax Categories ({gstReport?.sacSummary?.length ?? 0})
              </Typography>
              <Typography variant="caption" color="textPrimary" className="mt-1 block">
                {(gstReport?.sacSummary || []).length > 0
                  ? gstReport!.sacSummary.map((s) => `${s.sacHsnCode}: ${s.count} tx`).join(' · ')
                  : 'No tax filings for active period yet'}
              </Typography>
            </div>
          </div>
        )}
      </Card>

      <Card variant="outlined" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Typography variant="h3" weight="bold" color="textPrimary">
            GST Settlement Invoices ({invoices.length})
          </Typography>
          <Badge variant="neutral" size="sm">
            SAC 998559
          </Badge>
        </div>
        {invoicesError ? (
          <RetryErrorState
            title="Could not load GST invoices"
            message="Settlement invoices are unavailable right now. Retry to refresh."
            isRetrying={invoicesFetching}
            onRetry={() => void refetchInvoices()}
          />
        ) : invoices.length === 0 ? (
          <Typography variant="caption" color="textSecondary">
            Settlement GST invoices are generated once payout batches are processed.
          </Typography>
        ) : (
          <div className="space-y-2">
            {invoices.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-primary">
                      {inv.invoiceNumber}
                    </span>
                    <Badge variant={inv.status === 'paid' ? 'success' : 'warning'} size="sm">
                      {inv.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-secondary tabular-nums">
                    Issued {formatDate(inv.issuedAt)} · Net Payout:{' '}
                    <strong className="text-primary">
                      {formatCurrency(
                        minorToMajorSafe(inv.netPayoutMinor, inv.currency || displayCurrency),
                        inv.currency || displayCurrency,
                      )}
                    </strong>{' '}
                    (Tax:{' '}
                    {formatCurrency(
                      minorToMajorSafe(inv.taxMinor, inv.currency || displayCurrency),
                      inv.currency || displayCurrency,
                    )}
                    )
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setSelectedInvoice(inv)}>
                  View &amp; Print
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="space-y-2">
        <Typography variant="h3" weight="bold" color="textPrimary">
          Wallet Ledger
        </Typography>
        {ledgerError ? (
          <RetryErrorState
            title="Could not load wallet ledger"
            message="Ledger activity is unavailable right now. Retry to fetch current entries."
            isRetrying={ledgerFetching}
            onRetry={() => void refetchLedger()}
          />
        ) : (
        <ResponsiveDataView<LedgerRowShape>
          items={ledgerItems}
          getRowKey={(entry) => entry.id || `${entry.entryType}-${entry.createdAt}`}
          columns={ledgerColumns}
          isLoading={ledgerLoading && ledgerItems.length === 0}
          tableAriaLabel="Wallet ledger history"
          emptyState={{
            icon: 'credit-card',
            title: 'No Ledger Activity Yet',
            description: 'Escrow credits and payout transfers appear here automatically.',
          }}
          pagination={
            ledgerTotalPages > 1
              ? {
                  page: ledgerPage,
                  totalPages: ledgerTotalPages,
                  totalItems: ledgerTotal,
                  onPageChange: setLedgerPage,
                }
              : undefined
          }
          renderMobileRow={(entry) => {
            const entryCurrency = entry.currency || displayCurrency;
            return {
              title: entry.entryType || 'Ledger Entry',
              subtitle: entry.createdAt ? formatDate(entry.createdAt) : 'Recorded',
              status: (
                <span className="text-xs font-bold tabular-nums text-primary">
                  {formatCurrency(
                    minorToMajorSafe(entry.amountMinor, entryCurrency),
                    entryCurrency,
                  )}
                </span>
              ),
            };
          }}
        />
        )}
      </div>

      <Modal
        isOpen={stepUpOpen}
        onClose={() => {
          setStepUpError(null);
          setStepUpOpen(false);
        }}
        title="Verify Identity Before Updating Payouts"
        size="sm"
      >
        <form onSubmit={(e) => void handleConfirmStepUp(e)} className="space-y-4">
          <Typography variant="caption" color="textSecondary">
            {hasLinkedTravelerAccount
              ? 'This partner account is linked to your Wakeru account. Re-verify with your Wakeru sign-in or confirm your registered email.'
              : 'Payout changes require step-up verification. Enter your partner password or confirm your registered email.'}
          </Typography>

          {stepUpError ? (
            <p
              role="alert"
              className="rounded-lg border border-feedback-error bg-feedback-error px-3 py-2 text-xs text-error"
            >
              {stepUpError}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Verification method">
            {hasLinkedTravelerAccount ? (
              <Button
                type="button"
                size="sm"
                variant={stepUpMode === 'wakeru_password' ? 'primary' : 'outline'}
                onClick={() => {
                  setStepUpMode('wakeru_password');
                  setStepUpError(null);
                }}
              >
                Wakeru Password
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant={stepUpMode === 'email_confirm' ? 'primary' : 'outline'}
              onClick={() => {
                setStepUpMode('email_confirm');
                setStepUpError(null);
              }}
            >
              Email Confirmation
            </Button>
            <Button
              type="button"
              size="sm"
              variant={stepUpMode === 'partner_password' ? 'primary' : 'outline'}
              onClick={() => {
                setStepUpMode('partner_password');
                setStepUpError(null);
              }}
            >
              Partner Password
            </Button>
          </div>

          {stepUpMode === 'wakeru_password' ? (
            <div className="space-y-3">
              <Input
                label={`Wakeru Account Password (${vendorEmail || 'current account'})`}
                type="password"
                placeholder="Enter your Wakeru login password"
                value={stepUpPassword}
                onChangeText={(value) => {
                  setStepUpPassword(value);
                  if (stepUpError) setStepUpError(null);
                }}
                required
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                fullWidth
                disabled={verifyingStepUp}
                onClick={() => void handleGoogleStepUp()}
              >
                Verify with Google Instead
              </Button>
            </div>
          ) : stepUpMode === 'partner_password' ? (
            <div className="space-y-2">
              <Input
                label="Standalone Partner Password"
                type="password"
                placeholder="••••••••"
                value={stepUpPassword}
                onChangeText={(value) => {
                  setStepUpPassword(value);
                  if (stepUpError) setStepUpError(null);
                }}
                required
              />
              {hasLinkedTravelerAccount ? (
                <Typography variant="caption" color="textTertiary">
                  Only use this if you registered a separate partner login password. Linked SSO
                  accounts should use Wakeru Password, Google, or Email Confirmation.
                </Typography>
              ) : null}
            </div>
          ) : (
            <div
              className="space-y-3 rounded-xl border p-3"
              style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
            >
              <Typography variant="caption" weight="semibold" color="textSecondary">
                Confirm SSO identity:
              </Typography>
              <Input
                label="Registered Partner Email"
                type="email"
                value={stepUpConfirmEmail}
                onChangeText={(value) => {
                  setStepUpConfirmEmail(value);
                  if (stepUpError) setStepUpError(null);
                }}
                required
              />
              <Input
                label="Type CONFIRM"
                placeholder="CONFIRM"
                value={stepUpPhrase}
                onChangeText={(value) => {
                  setStepUpPhrase(value);
                  if (stepUpError) setStepUpError(null);
                }}
                required
              />
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setStepUpError(null);
                setStepUpOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={verifyingStepUp}>
              Verify &amp; Save Payouts
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        title={selectedInvoice ? `Tax Invoice · ${selectedInvoice.invoiceNumber}` : 'Tax Invoice'}
        size="lg"
      >
        {selectedInvoice ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 border-default">
              <div>
                <p className="font-mono text-sm font-bold text-primary">
                  {selectedInvoice.invoiceNumber}
                </p>
                <p className="text-xs text-secondary">
                  Issued {formatDate(selectedInvoice.issuedAt)} · SAC/HSN {selectedInvoice.sacHsnCode}
                </p>
              </div>
              <Button size="sm" variant="primary" onClick={() => window.print()}>
                Print / Save PDF
              </Button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
              <div className="rounded-lg border p-2.5 border-default">
                <p className="text-secondary">Gross Volume</p>
                <p className="font-bold text-primary mt-0.5">
                  {formatCurrency(
                    minorToMajorSafe(selectedInvoice.grossAmountMinor, selectedInvoice.currency),
                    selectedInvoice.currency,
                  )}
                </p>
              </div>
              <div className="rounded-lg border p-2.5 border-default">
                <p className="text-secondary">Platform Fee</p>
                <p className="font-bold text-primary mt-0.5">
                  {formatCurrency(
                    minorToMajorSafe(selectedInvoice.platformFeeMinor, selectedInvoice.currency),
                    selectedInvoice.currency,
                  )}
                </p>
              </div>
              <div className="rounded-lg border p-2.5 border-default">
                <p className="text-secondary">GST (18%)</p>
                <p className="font-bold text-primary mt-0.5">
                  {formatCurrency(
                    minorToMajorSafe(selectedInvoice.taxMinor, selectedInvoice.currency),
                    selectedInvoice.currency,
                  )}
                </p>
              </div>
              <div className="rounded-lg border p-2.5 border-default">
                <p className="text-secondary">Net Payout</p>
                <p className="font-bold text-success mt-0.5">
                  {formatCurrency(
                    minorToMajorSafe(selectedInvoice.netPayoutMinor, selectedInvoice.currency),
                    selectedInvoice.currency,
                  )}
                </p>
              </div>
            </div>

            {(selectedInvoice.lineItemsJson ?? []).length > 0 ? (
              <div className="space-y-1.5">
                {selectedInvoice.lineItemsJson!.map((li, idx) => (
                  <div key={idx} className="rounded-lg border p-2.5 text-xs border-default flex justify-between gap-2">
                    <span className="text-primary">{li.description || 'Settlement payout batch'}</span>
                    <span className="font-mono text-secondary">SAC {li.sacHsnCode || '998559'}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
