'use client';

import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  useAdminPayoutAccountsPaged,
  useAdminPayoutFinanceScope,
  useAdminPayoutBatchesPaged,
  useGenerateAdminPayoutInvoice,
  useReviewAdminPayoutKyc,
} from '@/hooks/useLocal';
import { getActiveQueryScope } from '@/lib/queryScope';
import { recordedMinor,verifiedKycReview,verifiedInvoiceReview } from '@/lib/payoutReviewProof';
import type { AdminPayoutAccountRecord,AdminPayoutBatchRecord } from '@/types/local.types';
import { showConfirmDialog } from '@/stores/dialog.store';
import { formatDate, formatMinorCurrency } from '@/lib/formatters';
import { showToast } from '@/stores/toast.store';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  ChipFilterStrip,
  FilterBar,
  PageHeader,
} from '@/design-system/components/CompactShellPrimitives';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

type PayoutTab = 'ACCOUNTS' | 'BATCHES';
type KycFilter = 'ALL' | 'PENDING' | 'SUBMITTED' | 'VERIFIED' | 'REJECTED';
type BatchFilter = 'ALL' | 'PENDING' | 'PROCESSING' | 'PAID_OUT' | 'FAILED';

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function recordedMoney(value:unknown,currency:unknown):string {
  const money=recordedMinor(value,currency);
  return money?formatMinorCurrency(money.minor,money.currency):'Unavailable';
}
export default function AdminPayoutsPage(){
  const scope=useAdminPayoutFinanceScope();
  return scope?<ScopedAdminPayoutsPage key={JSON.stringify(scope)} scope={scope}/>:<RetryErrorState title="Admin finance access unavailable" message="Current admin account and operating region must be verified."/>;
}
function ScopedAdminPayoutsPage({scope}:{scope:NonNullable<ReturnType<typeof useAdminPayoutFinanceScope>>}){
  const mounted=useRef(false),actionLock=useRef(false);
  useLayoutEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const scopeCurrent=()=>{const active=getActiveQueryScope();return mounted.current&&active.userId===scope.userId&&active.region===scope.region;};
  const [activeTab, setActiveTab] = useState<PayoutTab>('ACCOUNTS');
  const [kycFilter, setKycFilter] = useState<KycFilter>('ALL');
  const [accountSearch, setAccountSearch] = useState('');
  const [accountsPage, setAccountsPage] = useState(1);
  const [batchFilter, setBatchFilter] = useState<BatchFilter>('ALL');
  const [batchesPage, setBatchesPage] = useState(1);

  const accountsQuery = useAdminPayoutAccountsPaged(
    { kycStatus: kycFilter, search: accountSearch.trim() || undefined, page: accountsPage, limit: 20 },
    activeTab === 'ACCOUNTS',
  );
  const batchesQuery = useAdminPayoutBatchesPaged(
    { status: batchFilter, page: batchesPage, limit: 20 },
    activeTab === 'BATCHES',
  );

  const reviewKyc = useReviewAdminPayoutKyc();
  const generateInvoice = useGenerateAdminPayoutInvoice();

  const accounts = !accountsQuery.isError&&!accountsQuery.isFetching?accountsQuery.data?.data??[]:[];
  const accountsPagination = accountsQuery.data?.pagination;
  const batches = !batchesQuery.isError&&!batchesQuery.isFetching?batchesQuery.data?.data??[]:[];
  const batchesPagination = batchesQuery.data?.pagination;

  const reviewDocument=(account:AdminPayoutAccountRecord,status:'VERIFIED'|'REJECTED')=>{
    if(!scopeCurrent()||actionLock.current||accountsQuery.isFetching||accountsQuery.isError||account.regionCode!==scope.region)return;
    showConfirmDialog({title:status==='VERIFIED'?'Record KYC document review?':'Record KYC rejection?',message:'This records the document review only. Provider verification and withdrawals remain unavailable.',confirmLabel:'Record review',destructive:status==='REJECTED',
      onConfirm:async()=>{
        if(!scopeCurrent()||actionLock.current)return;
        actionLock.current=true;
        try{
          const read=await accountsQuery.refetch();
          if(!scopeCurrent())return;
          const current=read.data?.data.find(row=>row.id===account.id);
          if(read.isError||!current||current.regionCode!==scope.region||current.kycStatus!==account.kycStatus){showToast.warning('Review current account','The account review changed or is unavailable. No review submitted.');return;}
          const res=await reviewKyc.mutateAsync({accountId:account.id,data:status==='REJECTED'?{status,reason:'Bank/UPI holder details require re-verification.'}:{status}});
          if(!scopeCurrent())return;
          if(verifiedKycReview(res,account.id,scope.region,status))showToast.info('Document review recorded','Provider verification and withdrawals still require review.');
          else showToast.warning('Review acknowledgement unavailable','Refresh the account; no provider verification is confirmed.');
          void accountsQuery.refetch();
        }catch(err){if(scopeCurrent()){showToast.fromError(err,'Review Failed');void accountsQuery.refetch();}}
        finally{actionLock.current=false;}
      }
    });
  };
  const issueInvoice=(batch:AdminPayoutBatchRecord)=>{
    const money=recordedMinor(batch.totalAmountMinor,batch.currency);
    if(!scopeCurrent()||actionLock.current||batchesQuery.isFetching||batchesQuery.isError||batch.regionCode!==scope.region||!money||money.minor<=0)return;
    showConfirmDialog({title:'Review and issue GST invoice?',message:'The server must verify exact linked recorded credit entries. An issued invoice is not a payment receipt.',confirmLabel:'Review and issue',
      onConfirm:async()=>{
        if(!scopeCurrent()||actionLock.current)return;
        actionLock.current=true;
        try{
          const read=await batchesQuery.refetch();
          if(!scopeCurrent())return;
          const current=read.data?.data.find(row=>row.id===batch.id);
          if(read.isError||!current||current.regionCode!==scope.region||current.vendorAccountId!==batch.vendorAccountId||current.totalAmountMinor!==batch.totalAmountMinor||current.currency!==batch.currency||current.invoices?.length){showToast.warning('Review current batch','The batch changed or is unavailable. No invoice request submitted.');return;}
          const res=await generateInvoice.mutateAsync(batch.id);
          if(!scopeCurrent())return;
          const proof=verifiedInvoiceReview(res,batch.id,batch.vendorAccountId,scope.region);
          if(proof?.kind==='issued')showToast.info('GST invoice issued',`${proof.invoiceNumber} · Payment receipt not verified.`);
          else if(proof?.kind==='historical')showToast.info('Recorded invoice',`${proof.invoiceNumber} · Payment receipt not verified.`);
          else showToast.warning('Invoice acknowledgement unavailable','Refresh the batch. No payment receipt or new invoice is confirmed.');
          void batchesQuery.refetch();
        }catch(err){if(scopeCurrent()){showToast.fromError(err,'Invoice Generation Failed');void batchesQuery.refetch();}}
        finally{actionLock.current=false;}
      }
    });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Finance Operations"
        title="Payouts, Bank KYC & GST Invoices"
        subtitle="Record KYC document review, review recorded settlement batches, and issue supported GST invoices."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (activeTab === 'ACCOUNTS') void accountsQuery.refetch();
              else void batchesQuery.refetch();
            }}
          >
            Refresh
          </Button>
        }
      />

      <Card variant="outlined" padding="md"><p role="status">Provider verification, payout release and paid-out status require verified provider receipts. Historical flags and batches are recorded values only.</p></Card>
      <ScrollableTabs<PayoutTab>
        tabs={[
          { key: 'ACCOUNTS', label: 'Payout KYC Queue' },
          { key: 'BATCHES', label: 'Settlement Batches' },
        ]}
        activeKey={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === 'ACCOUNTS' ? (
        <div className="space-y-3">
          <FilterBar
            searchValue={accountSearch}
            onSearchChange={(val) => {
              setAccountSearch(val);
              setAccountsPage(1);
            }}
            searchPlaceholder="Search partner email, UPI, or holder..."
            activeFilterCount={Number(kycFilter !== 'ALL')}
            onResetFilters={() => { setKycFilter('ALL'); setAccountsPage(1); }}
          >
            <ChipFilterStrip<KycFilter>
              ariaLabel="Filter payout accounts by KYC status"
              options={[
                { key: 'ALL', label: 'All' },
                { key: 'PENDING', label: 'Pending' },
                { key: 'SUBMITTED', label: 'Submitted' },
                { key: 'VERIFIED', label: 'Verified' },
                { key: 'REJECTED', label: 'Rejected' },
              ]}
              activeKey={kycFilter}
              onChange={(next) => {
                setKycFilter(next);
                setAccountsPage(1);
              }}
            />
          </FilterBar>

          {accountsQuery.isLoading||accountsQuery.isFetching ? (
            <Skeleton height={160} />
          ) : accountsQuery.isError ? (
            <RetryErrorState
              title="Could not load payout accounts"
              message={getErrorMessage(accountsQuery.error, 'Failed to fetch payout accounts.')}
              onRetry={() => void accountsQuery.refetch()}
            />
          ) : accounts.length === 0 ? (
            <Card variant="outlined" padding="md">
              <EmptyState
                compact
                contained={false}
                icon="banknote"
                title="No Payout Accounts"
                description="No partner payout accounts match the current KYC filter."
              />
            </Card>
          ) : (
            <div className="space-y-2">
              {accounts.map((acc) => {
                const kyc = String(acc.kycStatus || 'UNKNOWN').toUpperCase();
                const reviewable=['PENDING','SUBMITTED','VERIFIED','REJECTED'].includes(kyc);
                return (
                  <Card key={acc.id} variant="outlined" padding="sm">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Typography variant="body" weight="semibold" color="textPrimary">
                            {acc.accountHolderName || acc.vendorAccount?.email || acc.vendorAccountId}
                          </Typography>
                          <Badge
                            variant={
                              kyc === 'VERIFIED' ? 'success' : kyc === 'REJECTED' ? 'danger' : 'warning'
                            }
                            size="sm"
                          >
                            Recorded KYC: {kyc}
                          </Badge>
                          <Badge variant="neutral" size="sm">Provider review required</Badge>
                        </div>
                        <Typography variant="caption" color="textSecondary">
                          {acc.vendorAccount?.email || acc.vendorAccountId} ·{' '}
                          {acc.upiId ? `UPI: ${acc.upiId}` : acc.accountNumberLast4 ? `Bank ****${acc.accountNumberLast4}` : 'No rail'} ·{' '}
                          Recorded wallet: {recordedMoney(acc.walletBalanceMinor,acc.payoutCurrency)}
                        </Typography>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {reviewable&&kyc!=='VERIFIED'?<Button size="sm" variant="primary" disabled={reviewKyc.isPending||accountsQuery.isFetching} onClick={()=>reviewDocument(acc,'VERIFIED')}>Record KYC document review</Button>:null}
                        {reviewable&&kyc!=='REJECTED'?<Button size="sm" variant="danger" disabled={reviewKyc.isPending||accountsQuery.isFetching} onClick={()=>reviewDocument(acc,'REJECTED')}>Reject document review</Button>:null}
                      </div>
                    </div>
                  </Card>
                );
              })}
              {accountsPagination && accountsPagination.totalPages > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={accountsPage <= 1}
                    onClick={() => setAccountsPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Typography variant="caption" color="textSecondary">
                    Page {accountsPagination.page} of {accountsPagination.totalPages} · {accountsPagination.total} total
                  </Typography>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={accountsPage >= accountsPagination.totalPages}
                    onClick={() => setAccountsPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <ChipFilterStrip<BatchFilter>
            ariaLabel="Filter payout batches by status"
            options={[
              { key: 'ALL', label: 'All Batches' },
              { key: 'PENDING', label: 'Pending' },
              { key: 'PROCESSING', label: 'Processing' },
              { key: 'PAID_OUT', label: 'Paid Out' },
              { key: 'FAILED', label: 'Failed' },
            ]}
            activeKey={batchFilter}
            onChange={(next) => {
              setBatchFilter(next);
              setBatchesPage(1);
            }}
          />

          {batchesQuery.isLoading||batchesQuery.isFetching ? (
            <Skeleton height={160} />
          ) : batchesQuery.isError ? (
            <RetryErrorState
              title="Could not load payout batches"
              message={getErrorMessage(batchesQuery.error, 'Failed to fetch payout batches.')}
              onRetry={() => void batchesQuery.refetch()}
            />
          ) : batches.length === 0 ? (
            <Card variant="outlined" padding="md">
              <EmptyState
                compact
                contained={false}
                icon="banknote"
                title="No Payout Batches"
                description="Partner settlement batches appear here once triggered."
              />
            </Card>
          ) : (
            <div className="space-y-2">
              {batches.map((b) => {
                const st = String(b.status || 'UNKNOWN').toUpperCase();
                const hasInvoice = Boolean(b.invoices && b.invoices.length > 0);
                return (
                  <Card key={b.id} variant="outlined" padding="sm">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-primary">{b.id}</span>
                          <Badge
                            variant={st === 'FAILED' ? 'danger' : 'neutral'}
                            size="sm"
                          >
                            Recorded: {st}
                          </Badge>
                          <Badge variant="neutral" size="sm">Receipt unverified</Badge>
                          {hasInvoice ? (
                            <Badge variant="info" size="sm">
                              Recorded invoice: {b.invoices![0].invoiceNumber}
                            </Badge>
                          ) : null}
                        </div>
                        <Typography variant="caption" color="textSecondary">
                          {b.vendorAccount?.email || b.vendorAccountId} · Recorded amount:{' '}
                          <strong className="text-primary tabular-nums">
                            {recordedMoney(b.totalAmountMinor,b.currency)}
                          </strong>{' '}
                          · {formatDate(b.processedAt || b.createdAt)}
                        </Typography>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {!hasInvoice&&recordedMinor(b.totalAmountMinor,b.currency)?.minor!==undefined&&(recordedMinor(b.totalAmountMinor,b.currency)?.minor??0)>0&&['PENDING','PROCESSING','PAID_OUT','FAILED'].includes(st)?<Button size="sm" variant="outline" disabled={generateInvoice.isPending||batchesQuery.isFetching} onClick={()=>issueInvoice(b)}>Review &amp; issue GST invoice</Button>:null}
                      </div>
                    </div>
                  </Card>
                );
              })}
              {batchesPagination && batchesPagination.totalPages > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={batchesPage <= 1}
                    onClick={() => setBatchesPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Typography variant="caption" color="textSecondary">
                    Page {batchesPagination.page} of {batchesPagination.totalPages} · {batchesPagination.total} total
                  </Typography>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={batchesPage >= batchesPagination.totalPages}
                    onClick={() => setBatchesPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
