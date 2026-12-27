'use client';

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { vendorApi } from '@/api/vendor';
import { useAuth } from '@/features/auth/AuthContext';
import {
  useUpdateVendorPayouts,
  useVendorGstStatements,
  useVendorInvoices,
  useVendorLedger,
  useVendorPayouts,
  useVendorFinanceSession,
  useVendorWallet,
} from '@/hooks/useLocal';
import {
  firebaseReauthenticateWithGoogle,
  firebaseReauthenticateWithPassword,
} from '@/lib/firebaseAuth';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { getActiveQueryScope } from '@/lib/queryScope';
import type { VendorFinanceScope } from '@/lib/vendorFinanceScope';
import { reservationPriceGroups,verifiedPayoutSettingsReview,payoutRecordedBalances } from '@/lib/payoutReviewProof';
import { bookingQuoteExponent } from '@/lib/bookingCheckoutReview';
import { getRegionMeta, useRegionStore } from '@/stores/region.store';
import { showToast } from '@/stores/toast.store';
import type { VendorGstStatement } from '@/types/local.types';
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

function recordedMoney(value: string|number|bigint|null|undefined,currency: string|null|undefined):string {
  if(typeof currency!=='string'||bookingQuoteExponent(currency)===null)return 'Unavailable';
  const exponent=bookingQuoteExponent(currency);
  if(exponent===null||exponent===undefined)return 'Unavailable';
  if(typeof value==='string'&&!/^-?\d+$/.test(value)||value===null||value===undefined)return 'Unavailable';
  const minor=Number(value);
  if(!Number.isSafeInteger(minor))return 'Unavailable';
  return formatCurrency(minor/10**exponent,currency);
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
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState(existing?.ifscCode || '');
  const providerReferenceOnFile=Boolean(existing?.razorpayLinkedAccountId||existing?.stripeConnectedAccountId);
  const hasExistingBank=Boolean(existing?.accountNumberLast4||existing?.iban);
  // The server returns a masked IBAN; never write the placeholder back as an account number.
  const [iban,setIban]=useState('');
  const [swiftCode, setSwiftCode] = useState(existing?.swiftCode || '');
  const [bankCountry, setBankCountry] = useState(existing?.bankCountry || defaultCountry);
  const [payoutCurrency, setPayoutCurrency] = useState(existing?.payoutCurrency || defaultCurrency);
  const [schedule, setSchedule] = useState<ScheduleType>(existing?.payoutSchedule || 'weekly');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isIndia) {
      if (
        !upiId.trim() &&
        !providerReferenceOnFile && !hasExistingBank &&
        (!accountNumber.trim() || !ifscCode.trim())
      ) {
        showToast.warning(
          'Incomplete Payout Info',
          'Enter a UPI ID, Razorpay Linked Account, or Bank Account + IFSC.',
        );
        return;
      }
    } else if (!iban.trim() && !providerReferenceOnFile && !hasExistingBank && !accountNumber.trim()) {
      showToast.warning(
        'Incomplete Payout Info',
        'Enter an IBAN/Account Number and applicable SWIFT code.',
      );
      return;
    }

    if(!existing&&bookingQuoteExponent(payoutCurrency.trim().toUpperCase())===null){
      showToast.warning('Payout currency required','Choose a supported currency for the new payout account.');return;
    }
    if(iban.trim()&&/[*•]/.test(iban)){showToast.warning('Enter full IBAN','Do not submit a masked account reference.');return;}
    onSave({
      accountHolderName: accountHolderName.trim() || 'Partner Account',
      payoutSchedule: schedule,
      ...(!existing?{payoutCurrency:payoutCurrency.trim().toUpperCase()}:{}),
      bankCountry: bankCountry.trim().toUpperCase() || defaultCountry,
      ...(isIndia
        ? {
            upiId: upiId.trim() || undefined,
            bankName: bankName.trim() || undefined,
            accountNumber: accountNumber.trim() || undefined,
            ifscCode: ifscCode.trim().toUpperCase() || undefined,
          }
        : {
            bankName: bankName.trim() || undefined,
            accountNumber: accountNumber.trim() || undefined,
            iban: iban.trim().toUpperCase() || undefined,
            swiftCode: swiftCode.trim().toUpperCase() || undefined,
          }),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="space-y-1.5">
        <Typography variant="caption" weight="semibold" color="textSecondary">
          Settlement Frequency ({regionCode} · {existing?(bookingQuoteExponent(existing.payoutCurrency)!==null?existing.payoutCurrency:'Unavailable'):payoutCurrency})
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
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input label="Account Holder" value={accountHolderName} onChangeText={setAccountHolderName} />
          <Input label="Bank Name" value={bankName} onChangeText={setBankName} />
          <Input
            label="IBAN / Routing Account"
            placeholder={existing?.iban?'Saved IBAN on file — enter full value only to replace':'DE89 3704 ...'}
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
          {!existing?<Input label="Payout Currency" placeholder={defaultCurrency} value={payoutCurrency} onChangeText={setPayoutCurrency}/>:null}
        </div>
      )}

      <p role="status">{providerReferenceOnFile?'A provider reference is recorded.':'No provider reference is recorded.'} Provider verification and withdrawals require review.
        {existing?' Existing payout denomination changes require authorized review.':''}</p>
      <div className="flex justify-end">
        <Button type="submit" variant="primary" size="sm" isLoading={saving}>
          Save Payout Account
        </Button>
      </div>
    </form>
  );
}

export default function VendorPayoutsPage(){
  const session=useVendorFinanceSession();
  if(session.isLoading)return <Skeleton height={240}/>;
  if(!session.scope||!session.data)return <RetryErrorState title="Vendor finance access unavailable" message="Verify the current vendor account and region before viewing financial records." isRetrying={session.isFetching} onRetry={()=>void session.refetch()}/>;
  return <ScopedVendorPayoutsPage key={JSON.stringify(session.scope)} scope={session.scope} vendor={session.data.vendor}/>;
}
function ScopedVendorPayoutsPage({scope,vendor}:{scope:VendorFinanceScope;vendor:{id:string;email?:string;mongoUserId?:string|null}}) {
  const {user,vendor:contextVendor}=useAuth();
  const mounted=useRef(false),contextVendorId=useRef<unknown>(contextVendor?.id);
  useLayoutEffect(()=>{contextVendorId.current=contextVendor?.id;},[contextVendor?.id]);
  useLayoutEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const scopeCurrent=()=>{
    const active=getActiveQueryScope();
    return mounted.current&&active.userId===scope.userId&&active.region===scope.region&&
      (typeof contextVendorId.current!=='string'||contextVendorId.current===scope.vendorId);
  };
  const regionCode = useRegionStore((s) => s.regionCode);
  const regionMeta = getRegionMeta(regionCode);

  const [ledgerPage, setLedgerPage] = useState(1);

  const {
    data: payoutsData,
    isLoading,
    isError: payoutsError,
    isFetching: payoutsFetching,
    refetch,
  } = useVendorPayouts(true,scope);
  const {
    data: walletData,
    isLoading: walletLoading,
    isError: walletError,
    isFetching: walletFetching,
    refetch: refetchWallet,
  } = useVendorWallet(scope);
  const {
    data: ledgerData,
    isLoading: ledgerLoading,
    isError: ledgerError,
    isFetching: ledgerFetching,
    refetch: refetchLedger,
  } = useVendorLedger(ledgerPage,20,scope);
  const {
    data: gstData,
    isLoading: gstLoading,
    isError: gstError,
    isFetching: gstFetching,
    refetch: refetchGst,
  } = useVendorGstStatements(undefined,scope);
  const {
    data: invoices,
    isLoading: invoicesLoading,
    isError: invoicesError,
    isFetching: invoicesFetching,
    refetch: refetchInvoices,
  } = useVendorInvoices(scope);
  const [selectedInvoiceId,setSelectedInvoiceId]=useState<string|null>(null);
  const selectedInvoice=!invoicesError&&!invoicesFetching?invoices?.find(inv=>inv.id===selectedInvoiceId)??null:null;
  const updatePayouts = useUpdateVendorPayouts();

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

  const vendorEmail=vendor.email||user?.email||'';
  const hasLinkedTravelerAccount=Boolean(vendor.mongoUserId||user?._id);

  const existing = (payoutsData as { payoutAccount?: PayoutAccountShape } | undefined)
    ?.payoutAccount;
  const displayCurrency=existing?.payoutCurrency||regionMeta.currency;
  const recordedBalances=payoutRecordedBalances(payoutsData,scope.vendorId,scope.region);
  const walletAvailable=recordedBalances?.wallet?recordedMoney(recordedBalances.wallet.minor,recordedBalances.wallet.currency):'Unavailable';
  const escrowPending=recordedBalances?.escrow?recordedMoney(recordedBalances.escrow.minor,recordedBalances.escrow.currency):'Unavailable';
  // The legacy summary combines reservation minor units across currencies. It cannot establish a monetary total.
  const reservationGroups=useMemo(()=>reservationPriceGroups(payoutsData,scope.vendorId,scope.region),[payoutsData,scope.vendorId,scope.region]);
  const completedGroup=reservationGroups?.completed.length===1?reservationGroups.completed[0]:null;
  const completedPayoutsTotal=completedGroup?.currency&&completedGroup.amountMinor!==null?recordedMoney(completedGroup.amountMinor,completedGroup.currency):reservationGroups?.completed.length===0?'No recorded reservations':'See recorded groups';
  const hasBalanceError = walletError||walletLoading||walletFetching||!walletData||payoutsError||payoutsFetching||!recordedBalances;
  const hasCompletedError = payoutsError||payoutsFetching||!payoutsData;

  const ledgerItems = (ledgerData?.items || []) as LedgerRowShape[];
  const ledgerTotal = ledgerData?.pagination?.total ?? ledgerItems.length;
  const ledgerTotalPages = Math.max(1, ledgerData?.pagination?.totalPages ?? Math.ceil(ledgerTotal / 20));
  const gstReport =
    gstData && !Array.isArray(gstData) ? (gstData as VendorGstStatement) : undefined;

  const kpis = useMemo<KpiStripItem[]>(
    () => [
      {label:'Recorded wallet balance',value:hasBalanceError?'Unavailable':walletAvailable,tone:'neutral'},
      {label:'Recorded escrow balance',value:hasBalanceError?'Unavailable':escrowPending,tone:'warning'},
      {label:'Recorded completed reservation prices',value:hasCompletedError||!reservationGroups?'Unavailable':completedPayoutsTotal,tone:'neutral'},
    ],[hasBalanceError,hasCompletedError,walletAvailable,escrowPending,completedPayoutsTotal,reservationGroups],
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
          const entryCurrency = entry.currency;
          return (
            <span className="font-semibold tabular-nums">
              {recordedMoney(entry.amountMinor,entryCurrency)}
            </span>
          );
        },
      },
    ],
    [],
  );

  const submitPayoutUpdate = async (payload: PayoutAccountUpdatePayload) => {
    if(!scopeCurrent())return;
    try {
      const res=await updatePayouts.mutateAsync(payload);
      if(!scopeCurrent())return;
      if(verifiedPayoutSettingsReview(res,scope.vendorId,scope.region,payload))showToast.success('Saved','Payout account details recorded. Provider verification remains under review.');
      else showToast.warning('Payout settings need review','The saved details could not be verified; no provider verification is confirmed.');
      setPendingPayload(null);
      setStepUpOpen(false);
      void refetch();
    } catch (err: unknown) {
      if(!scopeCurrent())return;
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
    if (!pendingPayload||!scopeCurrent()) return;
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
        if(!scopeCurrent())return;
        await vendorApi.verifyPayoutStepUp({ idToken });
      } else if (stepUpMode === 'partner_password') {
        if (!stepUpPassword.trim()) {
          setStepUpError('Enter your standalone partner password.');
          return;
        }
        if(!scopeCurrent())return;
        await vendorApi.verifyPayoutStepUp({ password: stepUpPassword });
      } else {
        if (!stepUpConfirmEmail.trim() || stepUpPhrase.trim().toUpperCase() !== 'CONFIRM') {
          setStepUpError('Enter your registered partner email and type CONFIRM.');
          return;
        }
        if(!scopeCurrent())return;
        await vendorApi.verifyPayoutStepUp({
          confirmEmail: stepUpConfirmEmail.trim(),
          confirmPhrase: stepUpPhrase.trim().toUpperCase(),
        });
      }
      if(!scopeCurrent())return;
      setStepUpPassword('');
      setStepUpPhrase('');
      setStepUpError(null);
      await submitPayoutUpdate(pendingPayload);
    } catch (err: unknown) {
      if(!scopeCurrent())return;
      const msg =
        err instanceof Error
          ? err.message
          : 'Check your account password, Google verification, or email confirmation phrase.';
      setStepUpError(msg);
      showToast.error('Step-Up Verification Failed', msg);
    } finally {
      if(scopeCurrent())setVerifyingStepUp(false);
    }
  };

  const handleGoogleStepUp = async () => {
    if (!pendingPayload||!scopeCurrent()) return;
    setStepUpError(null);
    setVerifyingStepUp(true);
    try {
      const idToken = await firebaseReauthenticateWithGoogle();
      if(!scopeCurrent())return;
      await vendorApi.verifyPayoutStepUp({ idToken });
      if(!scopeCurrent())return;
      setStepUpPassword('');
      setStepUpPhrase('');
      setStepUpError(null);
      await submitPayoutUpdate(pendingPayload);
    } catch (err: unknown) {
      if(!scopeCurrent())return;
      const msg =
        err instanceof Error ? err.message : 'Google re-verification failed. Please try again.';
      setStepUpError(msg);
      showToast.error('Step-Up Verification Failed', msg);
    } finally {
      if(scopeCurrent())setVerifyingStepUp(false);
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
        subtitle={`${regionMeta.paymentRail} · Manage payout destinations and review recorded balances and GST/SAC statements.`}
        actions={
          <Button
            variant="primary"
            size="sm"
            disabled
            leftIcon={<AppIcon name="send" size={14} />}
          >
            Withdraw Balance
          </Button>
        }
      />

      <Card variant="outlined" padding="md"><p role="status">Withdrawals and provider releases require review and are unavailable. Recorded ledger balances and statuses are not verified provider receipts.</p></Card>
      <KpiStrip items={kpis} columnsClass="grid-cols-1 sm:grid-cols-3" ariaLabel="Wallet balances" />

      <Card variant="outlined" padding="md" className="space-y-3">
        <Typography variant="h3" weight="bold">Recorded reservation price groups</Typography>
        <p>Reservation prices are not verified payments, payouts or provider receipts. Amounts in different currencies are not added together.</p>
        {reservationGroups&&!payoutsFetching&&!payoutsError?(
          <div className="grid gap-3 sm:grid-cols-3">
            {(['completed','upcoming','month'] as const).map(key=><div key={key}>
              <Typography variant="body" weight="semibold">{key==='completed'?'Completed':key==='upcoming'?'Confirmed upcoming':'Recorded current UTC month'}</Typography>
              {reservationGroups[key].length===0?<p>No recorded reservations</p>:reservationGroups[key].map((group,index)=><p key={`${group.currency??'unknown'}-${index}`}>{group.currency??'Unknown currency'}: {group.currency&&group.amountMinor!==null?recordedMoney(group.amountMinor,group.currency):'Amount unavailable'} · {group.count} reservation{group.count===1?'':'s'}</p>)}
            </div>)}
          </div>
        ):<p role="status">Grouped recorded prices unavailable.</p>}
      </Card>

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
        {!payoutsError&&!payoutsFetching&&payoutsData?<PayoutSettingsForm
          key={`${regionCode}-${existing?.upiId || existing?.iban || existing?.bankAccountNumber || 'empty'}`}
          existing={existing}
          regionCode={regionCode}
          defaultCurrency={displayCurrency}
          defaultCountry={regionMeta.defaultCountryCode}
          saving={updatePayouts.isPending || verifyingStepUp}
          onSave={(payload) => void submitPayoutUpdate(payload)}
        />:<p role="status">Payout account settings unavailable.</p>}
      </Card>

      <Card variant="outlined" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Typography variant="h3" weight="bold" color="textPrimary">
            GST &amp; SAC Tax Statement
          </Typography>
          <Badge variant="info" size="sm">
            {gstReport?.sacSummary?.[0]?.sacHsnCode?`SAC ${gstReport.sacSummary[0].sacHsnCode}`:'SAC unavailable'}
          </Badge>
        </div>
        <p>Legacy tax totals do not establish a single verified denomination. Individual recorded invoices retain their own currency.</p>
        {gstError ? (
          <RetryErrorState
            title="Could not load tax statement"
            message="Tax totals are unavailable right now. Retry to fetch current GST & SAC filings."
            isRetrying={gstFetching}
            onRetry={() => void refetchGst()}
          />
        ) : gstLoading||gstFetching||!gstReport ? <p role="status">Tax statement unavailable while checking.</p> : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 tabular-nums">
            <div
              className="rounded-lg border p-3"
              style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
            >
              <Typography variant="caption" color="textSecondary">
                Recorded booking volume
              </Typography>
              <Typography variant="h3" weight="bold" color="textPrimary" className="mt-1">
                {'Unavailable'}
              </Typography>
            </div>
            <div
              className="rounded-lg border p-3"
              style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
            >
              <Typography variant="caption" color="textSecondary">
                Recorded tax total
              </Typography>
              <Typography variant="h3" weight="bold" color="textPrimary" className="mt-1">
                {'Unavailable'}
              </Typography>
            </div>
            <div
              className="rounded-lg border p-3"
              style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
            >
              <Typography variant="caption" color="textSecondary">
                Tax Categories ({Array.isArray(gstReport.sacSummary)?gstReport.sacSummary.length:'Unavailable'})
              </Typography>
              <Typography variant="caption" color="textPrimary" className="mt-1 block">
                {Array.isArray(gstReport.sacSummary)?(gstReport.sacSummary.length>0?gstReport.sacSummary.map((s)=>`${s.sacHsnCode}: ${s.count} tx`).join(' · '):'No recorded tax categories'):'Tax categories unavailable'}
              </Typography>
            </div>
          </div>
        )}
      </Card>

      <Card variant="outlined" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Typography variant="h3" weight="bold" color="textPrimary">
            GST Settlement Invoices ({invoices&&!invoicesError&&!invoicesFetching?invoices.length:'Unavailable'})
          </Typography>
          <Badge variant="neutral" size="sm">
            Recorded only
          </Badge>
        </div>
        {invoicesError ? (
          <RetryErrorState
            title="Could not load GST invoices"
            message="Settlement invoices are unavailable right now. Retry to refresh."
            isRetrying={invoicesFetching}
            onRetry={() => void refetchInvoices()}
          />
        ) : invoicesLoading||invoicesFetching||!invoices ? <p role="status">Checking current invoices.</p> : invoices.length === 0 ? (
          <Typography variant="caption" color="textSecondary">
            No recorded settlement invoices are available.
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
                    <Badge variant="neutral" size="sm">
                      Recorded: {inv.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-secondary tabular-nums">
                    Issued {formatDate(inv.issuedAt)} · Recorded net payout:{' '}
                    <strong className="text-primary">
                      {recordedMoney(inv.netPayoutMinor,inv.currency)}
                    </strong>{' '}
                    (Tax:{' '}
                    {recordedMoney(inv.taxMinor,inv.currency)}
                    )
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setSelectedInvoiceId(inv.id)}>
                  View &amp; Print
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="space-y-2">
        <Typography variant="h3" weight="bold" color="textPrimary">
          Recorded Wallet Ledger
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
            description: 'Recorded ledger entries appear here; they are not verified provider receipts.',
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
            const entryCurrency = entry.currency;
            return {
              title: entry.entryType || 'Ledger Entry',
              subtitle: entry.createdAt ? formatDate(entry.createdAt) : 'Recorded',
              status: (
                <span className="text-xs font-bold tabular-nums text-primary">
                  {recordedMoney(entry.amountMinor,entryCurrency)}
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
        onClose={() => setSelectedInvoiceId(null)}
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
                  {recordedMoney(selectedInvoice.grossAmountMinor,selectedInvoice.currency)}
                </p>
              </div>
              <div className="rounded-lg border p-2.5 border-default">
                <p className="text-secondary">Platform Fee</p>
                <p className="font-bold text-primary mt-0.5">
                  {recordedMoney(selectedInvoice.platformFeeMinor,selectedInvoice.currency)}
                </p>
              </div>
              <div className="rounded-lg border p-2.5 border-default">
                <p className="text-secondary">GST (18%)</p>
                <p className="font-bold text-primary mt-0.5">
                  {recordedMoney(selectedInvoice.taxMinor,selectedInvoice.currency)}
                </p>
              </div>
              <div className="rounded-lg border p-2.5 border-default">
                <p className="text-secondary">Recorded net payout</p>
                <p className="font-bold text-primary mt-0.5">
                  {recordedMoney(selectedInvoice.netPayoutMinor,selectedInvoice.currency)}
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
