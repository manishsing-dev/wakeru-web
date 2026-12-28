'use client';

import React, { use, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { vendorApi } from '@/api/vendor';
import { APIError, type RegionCode } from '@/api/client';
import { useAuth } from '@/features/auth/AuthContext';
import { useRegionStore } from '@/stores/region.store';
import { getActiveQueryScope, type QueryScope } from '@/lib/queryScope';
import { sameClaimScope } from '@/lib/settlementClaimNotifications';
import { useVendorBusinessDetail,useVendorLeads } from '@/hooks/useLocal';
import { contactEmail, internationalContactPhone, leadInquiry, verifiedLeadUpdate, verifiedLeadFollowUpUpdate, validLeadFollowUpDate, matchesLeadFollowUp, activeLeadFollowUpStatus, type LeadFollowUpFilter, type NormalizedLeadStatus } from '@/lib/verifiedVendorLeads';
import type { BusinessLead } from '@/types/api';
import { BusinessDetailDrawer } from '@/features/vendor/BusinessDetailDrawer';
import { RetryErrorState } from '@/design-system/components/Feedback';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card, CardContent } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/design-system/components/Table';
import { formatDate } from '@/lib/formatters';
import {verifiedScopedListingZone} from '@/lib/listingTimeZone';
import {civilDateAt} from '@/lib/listingCivilTime';
import { showToast } from '@/stores/toast.store';

type Lead = BusinessLead;

const LEAD_STATUSES: Array<'all' | NormalizedLeadStatus> = [
  'all',
  'new',
  'contacted',
  'interested',
  'converted',
  'closed',
];

const LEADS_PAGE_SIZE = 20;

function normalizeLeadStatus(status?: string | null): NormalizedLeadStatus {
  const value = String(status || 'new').trim().toLowerCase();
  if (
    value === 'contacted' ||
    value === 'interested' ||
    value === 'converted' ||
    value === 'closed'
  ) {
    return value;
  }
  return 'new';
}

function getLeadName(lead: Lead) {
  return lead.travelerName || lead.travelerEmail || lead.travelerPhone || 'Traveler';
}

function getInquiry(lead: Lead) {
  return leadInquiry(lead);
}

function getInteractionLabel(interactionType: Lead['interactionType']) {
  const labels: Record<Lead['interactionType'], string> = {
    call: 'Call',
    whatsapp: 'WhatsApp',
    directions: 'Directions',
    enquiry: 'Enquiry',
    availability_request: 'Availability request',
  };
  return labels[interactionType];
}

function getStatusVariant(status: string) {
  const normalized = normalizeLeadStatus(status);
  if (normalized === 'converted') return 'success' as const;
  if (normalized === 'closed') return 'neutral' as const;
  if (normalized === 'contacted' || normalized === 'interested') return 'info' as const;
  return 'warning' as const;
}

export default function LeadsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, isAuthenticated } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  const listing=useVendorBusinessDetail(id);
  if (!isAuthenticated || user?._id !== scope.userId || region !== scope.region) {
    return <Card className="p-8 text-sm" role="status">Checking vendor account and region…</Card>;
  }
  if(listing.isLoading)return <Card className="p-8 text-sm" role="status">Checking listing calendar…</Card>;
  const zone=verifiedScopedListingZone(listing.data,id,region);
  return <LeadWorkspace key={JSON.stringify([id, scope.userId, scope.region,zone])} id={id} scope={scope} region={region} zone={zone} />;
}

function LeadWorkspace({ id, scope, region,zone }: { id: string; scope: QueryScope; region: RegionCode;zone:string|null }) {
  const router = useRouter();
  const leadQuery = useVendorLeads(id);
  const leads = useMemo(() => leadQuery.data ?? [], [leadQuery.data]);
  const verified = leadQuery.data !== undefined;
  const loading = leadQuery.isLoading;
  const error = leadQuery.isError || (!loading && !verified)
    ? leadQuery.error instanceof Error ? leadQuery.error.message : 'The current inquiry list is unavailable.'
    : null;
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | NormalizedLeadStatus>('all');
  const [search, setSearch] = useState('');
  const [followUpFilter, setFollowUpFilter] = useState<LeadFollowUpFilter>('all');
  const [calendarDay, setCalendarDay] = useState(() => civilDateAt(Date.now(),zone??'UTC')??'');
  useEffect(() => {
    const timer = setInterval(() => setCalendarDay(civilDateAt(Date.now(),zone??'UTC')??''), 30_000);
    return () => clearInterval(timer);
  }, [zone]);
  const hasFollowUpProof = verified && leads.every(lead => lead.followUpDate !== undefined);

  const [currentPage, setCurrentPage] = useState(1);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [updatingLeadId, setUpdatingLeadId] = useState<string | null>(null);
  const actionLock = useRef(false);

  const counts = useMemo(() => {
    return leads.reduce<Record<string, number>>((result, lead) => {
      const normalized = normalizeLeadStatus(lead.status);
      result.all = (result.all || 0) + 1;
      result[normalized] = (result[normalized] || 0) + 1;
      return result;
    }, {});
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const term = search.trim().toLowerCase();
    return leads.filter((lead) => {
      const normalized = normalizeLeadStatus(lead.status);
      const matchesStatus = statusFilter === 'all' || normalized === statusFilter;
      const matchesSearch =
        !term ||
        [getLeadName(lead), lead.travelerEmail, lead.travelerPhone, getInquiry(lead), lead.travelerHash]
          .some((value) => value?.toLowerCase().includes(term));
      return matchesStatus && matchesSearch && matchesLeadFollowUp(lead, followUpFilter, calendarDay);
    });
  }, [leads, search, statusFilter, followUpFilter, calendarDay]);

  const totalPages = Math.max(1, Math.ceil(filteredLeads.length / LEADS_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * LEADS_PAGE_SIZE;
  const pagedLeads = filteredLeads.slice(pageStart, pageStart + LEADS_PAGE_SIZE);
  const selectedLead = followUpFilter !== 'all' && !hasFollowUpProof ? undefined : filteredLeads.find((lead) => lead.id === selectedLeadId);
  const activeCount = (counts.contacted || 0) + (counts.interested || 0);
  const totalCount = leadQuery.total ?? 0;

  const handleUpdateStatus = async (lead: Lead, nextStatus: NormalizedLeadStatus) => {
    if (!verified || actionLock.current || updatingLeadId || !sameClaimScope(scope, getActiveQueryScope()) ||
        !leads.some(item => item.id === lead.id && item.businessId === id && item.status === lead.status)) return;
    actionLock.current = true;
    setUpdatingLeadId(lead.id);
    setActionError(null);
    try {
      const response = await vendorApi.updateLeadStatus(lead.id, nextStatus, undefined, { regionCode: region });
      if (!sameClaimScope(scope, getActiveQueryScope())) return;
      verifiedLeadUpdate(response, id, lead.id, nextStatus, region);
      // The list remains hidden while its fresh, scoped read confirms the change.
      const refreshed = await leadQuery.refetch();
      if (!sameClaimScope(scope, getActiveQueryScope())) return;
      if (!refreshed.isSuccess || !refreshed.data?.items.some(item => item.id === lead.id && item.status === nextStatus)) {
        throw Error('The current inquiry status could not be verified. Refresh before retrying.');
      }
      showToast.success('Inquiry updated', `Marked as ${nextStatus}.`);
    } catch (updateError) {
      if (!sameClaimScope(scope, getActiveQueryScope())) return;
      const message = updateError instanceof Error ? updateError.message : 'Please try again.';
      setActionError(message);
      showToast.error('Could not confirm inquiry update', message);
      // A validation rejection is definitive; an authorization failure or uncertain
      // response requires fresh proof and must not leave contact details actionable.
      if (!(updateError instanceof APIError && [400, 422].includes(updateError.status))) {
        setSelectedLeadId(null);
        await leadQuery.refetch();
      }
    } finally {
      actionLock.current = false;
      setUpdatingLeadId(null);
    }
  };

  const handleUpdateFollowUp = async (lead: Lead, nextDate: string | null) => {
    if (!verified || actionLock.current || updatingLeadId || !sameClaimScope(scope, getActiveQueryScope()) ||
        !activeLeadFollowUpStatus(lead.status) || lead.followUpDate === undefined ||
        !validLeadFollowUpDate(nextDate) || !leads.some(item => item.id === lead.id && item.businessId === id &&
        item.status === lead.status && item.followUpDate === lead.followUpDate)) return;
    actionLock.current = true;
    setUpdatingLeadId(lead.id);
    setActionError(null);
    try {
      const response = await vendorApi.updateLeadFollowUpDate(id, lead.id, nextDate, lead.followUpDate, {regionCode: region},zone??undefined);
      if (!sameClaimScope(scope, getActiveQueryScope())) return;
      verifiedLeadFollowUpUpdate(response, id, lead.id, nextDate, region);
      const refreshed = await leadQuery.refetch();
      if (!sameClaimScope(scope, getActiveQueryScope())) return;
      if (!refreshed.isSuccess || !refreshed.data?.items.some(item =>
          item.id === lead.id && item.businessId === id && activeLeadFollowUpStatus(item.status) && item.followUpDate === nextDate)) {
        throw Error('The follow-up date could not be verified. Refresh before retrying.');
      }
      showToast.success('Follow-up updated', nextDate ? 'Internal follow-up date saved.' : 'Follow-up date cleared.');
    } catch (updateError) {
      if (!sameClaimScope(scope, getActiveQueryScope())) return;
      const message = updateError instanceof Error ? updateError.message : 'Please refresh the inquiry.';
      setActionError(message);
      showToast.error('Could not confirm follow-up', message);
      // Never replay or retain an editable stale date after a conflict, denial
      // or uncertain update. The server owns persistence and current scope.
      setSelectedLeadId(null);
      await leadQuery.refetch();
    } finally {
      actionLock.current = false;
      setUpdatingLeadId(null);
    }
  };


  const selectedPhone = internationalContactPhone(selectedLead?.travelerPhone);
  const selectedEmail = contactEmail(selectedLead?.travelerEmail);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Customer Inquiries"
        title="Traveler Leads"
        subtitle="Every customer request, contact detail, and follow-up in one place."
        backLabel="Businesses"
        onBack={() => router.push('/vendor')}
        actions={<div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{verified ? `${counts.new || 0} new to review` : 'Inquiry counts unavailable'}</Badge>
          <Button size="sm" variant="outline" disabled={loading || Boolean(updatingLeadId)} onClick={() => void leadQuery.refetch()}>Refresh inquiries</Button>
        </div>}
      />

      <BusinessNavTabs businessId={id} activeTab="leads" />

      {actionError ? (
        <p
          role="alert"
          className="rounded-lg border border-feedback-error bg-feedback-error px-3 py-2 text-xs text-error"
        >
          {actionError}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: 'New inquiries', value: counts.new || 0, note: 'Need a first response' },
          { label: 'In follow-up', value: activeCount, note: 'Contacted or interested' },
          { label: 'Converted', value: counts.converted || 0, note: 'Successfully resolved' },
          { label: 'Total requests', value: totalCount, note: 'All customer inquiries' },
        ].map((metric) => (
          <div
            key={metric.label}
            className="rounded-xl border px-4 py-3"
            style={{
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-raised)',
            }}
          >
            <p className="text-xs font-medium text-secondary">{metric.label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight text-primary">{verified ? metric.value : '—'}</p>
            <p className="mt-1 text-[11px] text-tertiary">{metric.note}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 border-b pb-3 sm:flex-row sm:items-center sm:justify-between"
        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
        <div className="flex flex-wrap items-center gap-1">
        {LEAD_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => {
              setStatusFilter(status);
              setCurrentPage(1);
              setSelectedLeadId(null);
            }}
            aria-pressed={statusFilter === status}
            className="rounded-lg border px-3 py-2 text-xs font-semibold capitalize transition-colors"
            style={{
              backgroundColor:
                statusFilter === status
                  ? 'var(--token-semantic-colors-surface-sunken)'
                  : 'var(--token-semantic-colors-surface-raised)',
              borderColor:
                statusFilter === status
                  ? 'var(--token-semantic-colors-border-default)'
                  : 'transparent',
              color:
                statusFilter === status
                  ? 'var(--token-semantic-colors-text-primary)'
                  : 'var(--token-semantic-colors-text-secondary)',
            }}
          >
            {status === 'all' ? 'All' : status.replace(/_/g, ' ')}{' '}
            <span className="ml-1 font-mono text-[10px] tabular-nums text-tertiary">{verified ? counts[status] || 0 : '—'}</span>
          </button>
        ))}
        </div>
        <label
          className="flex min-h-10 items-center gap-2 rounded-lg border px-3 sm:w-72"
          style={{
            borderColor: 'var(--token-semantic-colors-border-default)',
            backgroundColor: 'var(--token-semantic-colors-surface-raised)',
          }}
        >
          <AppIcon name="search" size={15} color="var(--token-semantic-colors-text-tertiary)" />
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setCurrentPage(1);
              setSelectedLeadId(null);
            }}
            placeholder="Search customers or messages"
            aria-label="Search customer inquiries"
            className="min-w-0 flex-1 bg-surface text-xs text-primary outline-none placeholder:text-tertiary"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-default p-3">
        <label htmlFor="inquiry-follow-up-filter" className="text-xs font-semibold text-secondary">Follow-up date ({zone??'UTC'})</label>
        <select id="inquiry-follow-up-filter" value={followUpFilter} disabled={!hasFollowUpProof && followUpFilter === 'all'}
          onChange={event => { setFollowUpFilter(event.target.value as LeadFollowUpFilter); setCurrentPage(1); setSelectedLeadId(null); }}
          className="min-h-9 rounded-md border border-default bg-surface px-2 text-xs text-primary">
          <option value="all">All dates</option><option value="today">Due today ({zone??'UTC'})</option><option value="overdue">Overdue ({zone??'UTC'})</option>
        </select>
        <span className="text-xs text-secondary">
          {verified && !hasFollowUpProof ? 'Follow-up dates unavailable on this server.' : zone?`Internal reminders only. Today: ${calendarDay} in ${zone}.`:'Internal reminders only. Listing zone unavailable; date comparisons use explicit UTC.'}
        </span>
      </div>

      {loading ? (
        <Card className="h-52 animate-pulse bg-surface-muted" />
      ) : error ? (
        <RetryErrorState
          title="Could not load traveler inquiries"
          message={error}
          retryLabel="Retry inquiries"
          onRetry={() => void leadQuery.refetch()}
        />
      ) : followUpFilter !== 'all' && !hasFollowUpProof ? (
        <RetryErrorState title="Follow-up dates unavailable" message="The current server has not verified follow-up dates. Clear the date filter or retry inquiries." retryLabel="Retry inquiries" onRetry={() => void leadQuery.refetch()} />
      ) : filteredLeads.length === 0 ? (
        <Card variant="outlined">
          <CardContent className="py-10 text-center">
            <h2 className="text-sm font-bold text-primary">
              {search || followUpFilter !== 'all' ? 'No matching inquiries' : statusFilter === 'all' ? 'No inquiries yet' : 'No inquiries in this status'}
            </h2>
            <p className="mt-1 text-xs text-secondary">
              {search
                ? 'Try another customer name, contact detail, or phrase from the message.'
                : 'New customer requests will appear here with their contact details and message.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div>
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow>
                <TableHead className="!h-10 !px-4 !py-2 text-[10px] uppercase tracking-wider">Customer</TableHead>
                <TableHead className="!h-10 !px-4 !py-2 text-[10px] uppercase tracking-wider">Inquiry</TableHead>
                <TableHead className="!h-10 !px-4 !py-2 text-[10px] uppercase tracking-wider">Channel</TableHead>
                <TableHead className="!h-10 !px-4 !py-2 text-[10px] uppercase tracking-wider">Received</TableHead>
                <TableHead className="!h-10 !px-4 !py-2 text-[10px] uppercase tracking-wider">Status</TableHead>
                <TableHead className="!h-10 !px-4 !py-2 text-[10px] uppercase tracking-wider">Follow-up ({zone??'UTC'})</TableHead>
                <TableHead className="!h-9 !px-2 !py-2">
                  <span className="sr-only">View details</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedLeads.map((lead) => {
                const normalizedStatus = normalizeLeadStatus(lead.status);
                return (
                  <TableRow
                    key={lead.id}
                    tabIndex={0}
                    aria-selected={selectedLeadId === lead.id}
                    onClick={() => {
                      setActionError(null);
                      setSelectedLeadId(lead.id);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setActionError(null);
                        setSelectedLeadId(lead.id);
                      }
                    }}
                    className="cursor-pointer outline-none hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-inset"
                    style={{
                      backgroundColor:
                        selectedLeadId === lead.id
                          ? 'var(--token-semantic-colors-interaction-primary-soft)'
                          : undefined,
                    }}
                  >
                    <TableCell className="!px-4 !py-3">
                      <p className="text-xs font-semibold text-primary">{getLeadName(lead)}</p>
                      <p className="mt-0.5 text-[10px] text-tertiary">
                        {lead.travelerEmail || lead.travelerPhone || `Guest · ${lead.travelerHash?.slice(-6) || '—'}`}
                      </p>
                    </TableCell>
                    <TableCell className="max-w-[380px] !px-4 !py-3">
                      <p className="truncate text-xs text-primary">{getInquiry(lead)}</p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap !px-4 !py-3 text-xs capitalize text-secondary">
                      {getInteractionLabel(lead.interactionType)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap !px-4 !py-3 text-xs text-secondary">
                      {formatDate(lead.createdAt)}
                    </TableCell>
                    <TableCell className="!px-4 !py-3">
                      <Badge variant={getStatusVariant(normalizedStatus)} size="sm">
                        {normalizedStatus}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap !px-4 !py-3 text-xs text-secondary">
                      {!activeLeadFollowUpStatus(lead.status) ? '—' : lead.followUpDate === undefined ? 'Unavailable' : lead.followUpDate ?? 'Not scheduled'}
                      {matchesLeadFollowUp(lead,'overdue',calendarDay) ? <span className="ml-2 font-semibold text-error">Overdue</span> : matchesLeadFollowUp(lead,'today',calendarDay) ? <span className="ml-2 font-semibold">Due today</span> : null}
                    </TableCell>
                    <TableCell className="!px-2 !py-2.5">
                      <AppIcon name="chevron-right" size={14} color="var(--token-semantic-colors-text-tertiary)" />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2">
            <p className="text-xs text-tertiary">
              Showing {pageStart + 1}–{Math.min(pageStart + pagedLeads.length, filteredLeads.length)} of {filteredLeads.length} matching inquiries ({totalCount} total)
            </p>
            {totalPages > 1 ? (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="text-xs text-secondary tabular-nums">
                  Page {safePage} of {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {selectedLead ? (
        <BusinessDetailDrawer
          eyebrow={`Customer inquiry · ${getInteractionLabel(selectedLead.interactionType)}`}
          title={getLeadName(selectedLead)}
          subtitle={`Received ${formatDate(selectedLead.createdAt)}`}
          onClose={() => {
            setActionError(null);
            setSelectedLeadId(null);
          }}
          headerActions={
            <Badge variant={getStatusVariant(selectedLead.status)}>
              {normalizeLeadStatus(selectedLead.status)}
            </Badge>
          }
          footer={
            <>
              {selectedPhone ? (
                <a
                  href={`https://wa.me/${selectedPhone.slice(1)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 items-center rounded-xl border px-3 text-xs font-semibold"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  WhatsApp
                </a>
              ) : null}
              {selectedEmail ? (
                <a
                  href={`mailto:${selectedEmail}?subject=Your%20inquiry`}
                  className="inline-flex min-h-10 items-center rounded-xl border px-3 text-xs font-semibold"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  Email
                </a>
              ) : null}
              {normalizeLeadStatus(selectedLead.status) === 'new' ? (
                <Button
                  size="sm"
                  variant="primary"
                  isLoading={updatingLeadId === selectedLead.id}
                  disabled={Boolean(updatingLeadId)}
                  onClick={() => void handleUpdateStatus(selectedLead, 'contacted')}
                >
                  Mark contacted
                </Button>
              ) : null}
              {normalizeLeadStatus(selectedLead.status) === 'contacted' ||
              normalizeLeadStatus(selectedLead.status) === 'interested' ? (
                <Button
                  size="sm"
                  variant="primary"
                  isLoading={updatingLeadId === selectedLead.id}
                  disabled={Boolean(updatingLeadId)}
                  onClick={() => void handleUpdateStatus(selectedLead, 'converted')}
                >
                  Mark converted
                </Button>
              ) : null}
            </>
          }
        >
          <div className="space-y-4">
            {actionError ? (
              <p
                role="alert"
                className="rounded-lg border border-feedback-error bg-feedback-error px-3 py-2 text-xs text-error"
              >
                {actionError}
              </p>
            ) : null}
            <section
              className="rounded-xl border p-3"
              style={{
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-background)',
              }}
            >
              <h3 className="text-[10px] font-bold uppercase tracking-wider text-tertiary">Customer details</h3>
              <div className="mt-2 space-y-2 text-xs">
                {selectedLead.travelerEmail ? (
                  selectedEmail ? (
                    <a className="flex items-center gap-2 text-primary hover:underline" href={`mailto:${selectedEmail}`}>
                      <AppIcon name="mail" size={14} />{selectedLead.travelerEmail}
                    </a>
                  ) : <p className="text-secondary">{selectedLead.travelerEmail} · Email format unavailable</p>
                ) : null}
                {selectedLead.travelerPhone ? (
                  selectedPhone ? (
                    <a className="flex items-center gap-2 text-primary hover:underline" href={`tel:${selectedPhone}`}>
                      <AppIcon name="phone" size={14} />{selectedLead.travelerPhone}
                    </a>
                  ) : <p className="text-secondary">{selectedLead.travelerPhone} · An international number is needed for contact shortcuts.</p>
                ) : null}
                {selectedLead.travelerHash ? (
                  <p className="text-tertiary">Traveler ID: {selectedLead.travelerHash.slice(-8)}</p>
                ) : null}
                {!selectedLead.travelerEmail && !selectedLead.travelerPhone && !selectedLead.travelerHash ? (
                  <p className="text-secondary">No customer contact details were included with this inquiry.</p>
                ) : null}
              </div>
            </section>

            {activeLeadFollowUpStatus(selectedLead.status) && selectedLead.followUpDate !== undefined ? (
              <FollowUpEditor key={selectedLead.id + ':' + selectedLead.followUpDate} lead={selectedLead} zone={zone}
                disabled={Boolean(updatingLeadId)} onSave={date => void handleUpdateFollowUp(selectedLead,date)} />
            ) : null}

            <section>
              <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-tertiary">Full inquiry</h3>
              <p
                className="whitespace-pre-wrap rounded-xl border p-3 text-sm leading-relaxed text-primary"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-background)',
                }}
              >
                {getInquiry(selectedLead)}
              </p>
            </section>

            {selectedLead.vendorNotes || selectedLead.notes ? (
              <section>
                <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-tertiary">Recorded notes</h3>
                <p className="whitespace-pre-wrap rounded-xl border border-default p-3 text-sm text-primary">{selectedLead.vendorNotes || selectedLead.notes}</p>
              </section>
            ) : null}

            <dl className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                <dt className="text-[10px] uppercase tracking-wide text-tertiary">Inquiry type</dt>
                <dd className="mt-1 text-xs font-semibold text-primary">
                  {getInteractionLabel(selectedLead.interactionType)}
                </dd>
              </div>
              <div className="rounded-lg border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                <dt className="text-[10px] uppercase tracking-wide text-tertiary">Received</dt>
                <dd className="mt-1 text-xs font-semibold text-primary">{formatDate(selectedLead.createdAt)}</dd>
              </div>
            </dl>
          </div>
        </BusinessDetailDrawer>
      ) : null}
    </div>
  );
}

function FollowUpEditor({lead, disabled, onSave,zone}: {lead: Lead; disabled: boolean; onSave:(date:string|null)=>void;zone:string|null}) {
  const [date,setDate]=useState(lead.followUpDate ?? '');
  const value=date || null;
  const valid=validLeadFollowUpDate(value);
  return (
    <section className="space-y-2 rounded-xl border border-default p-3">
      <h3 className="text-[10px] font-bold uppercase tracking-wider text-tertiary">Internal follow-up</h3>
      <label className="block text-xs text-secondary" htmlFor="inquiry-follow-up-date">Next follow-up date ({zone??'UTC'})</label>
      <input id="inquiry-follow-up-date" type="date" value={date} onChange={e=>setDate(e.target.value)} disabled={disabled}
        className="min-h-10 w-full rounded-lg border border-default bg-surface px-3 py-2 text-sm text-primary" />
      {!valid ? <p role="alert" className="text-xs text-error">Enter a valid calendar date.</p> : null}
      <p className="text-xs text-secondary">A day-based task marker. Saving does not notify or contact the guest.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="primary" disabled={disabled || !valid || value === lead.followUpDate || value === null} onClick={()=>onSave(value)}>Save follow-up date</Button>
        <Button size="sm" variant="outline" disabled={disabled || !lead.followUpDate} onClick={()=>onSave(null)}>Clear follow-up date</Button>
      </div>
    </section>
  );
}
