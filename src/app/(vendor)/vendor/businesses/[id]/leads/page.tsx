'use client';

import React, { use, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { vendorApi } from '@/api/vendor';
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
import { showToast } from '@/stores/toast.store';

type NormalizedLeadStatus = 'new' | 'contacted' | 'interested' | 'converted' | 'closed';

type Lead = BusinessLead & {
  travelerName?: string;
  inquiry?: string;
  message?: string;
};

const LEAD_STATUSES: Array<'all' | NormalizedLeadStatus> = [
  'all',
  'new',
  'contacted',
  'interested',
  'converted',
  'closed',
];

const LEADS_FETCH_LIMIT = 50;
const LEADS_MAX_PAGES = 50;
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
  return lead.inquiry || lead.message || lead.notes || 'No message was included with this inquiry.';
}

function getInteractionLabel(interactionType: Lead['interactionType']) {
  const labels: Record<Lead['interactionType'], string> = {
    call: 'Call',
    whatsapp: 'WhatsApp',
    directions: 'Directions',
    enquiry: 'Enquiry',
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

async function fetchAllBusinessLeads(businessId: string): Promise<{ items: Lead[]; total: number }> {
  const seen = new Map<string, Lead>();
  let page = 1;
  let total = 0;
  let totalPages = 1;

  while (page <= totalPages && page <= LEADS_MAX_PAGES) {
    const res = await vendorApi.getLeads(businessId, { page, limit: LEADS_FETCH_LIMIT });
    const batch = (res.data || []) as Lead[];
    for (const item of batch) {
      seen.set(item.id, {
        ...item,
        status: normalizeLeadStatus(item.status),
      });
    }
    const meta = res.pagination;
    total = Math.max(total, Number(meta?.total ?? seen.size), seen.size);
    const metaPages = Number(meta?.totalPages ?? 1);
    totalPages = Number.isFinite(metaPages) && metaPages >= 1 ? metaPages : 1;
    if (batch.length === 0) break;
    if (page >= totalPages && seen.size >= total) break;
    if (page >= totalPages && batch.length < LEADS_FETCH_LIMIT) break;
    page += 1;
  }

  return { items: Array.from(seen.values()), total };
}

export default function LeadsPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const id = resolvedParams.id;
  const router = useRouter();

  const [leads, setLeads] = useState<Lead[]>([]);
  const [serverTotal, setServerTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | NormalizedLeadStatus>('all');
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [updatingLeadId, setUpdatingLeadId] = useState<string | null>(null);

  const loadLeads = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAllBusinessLeads(id);
      setLeads(result.items);
      setServerTotal(result.total);
    } catch (fetchError: unknown) {
      console.error('Error fetching leads:', fetchError);
      setLeads([]);
      setServerTotal(0);
      setError('Could not load traveler inquiries. Try refreshing the page.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    fetchAllBusinessLeads(id)
      .then((result) => {
        if (!active) return;
        setLeads(result.items);
        setServerTotal(result.total);
      })
      .catch((fetchError: unknown) => {
        console.error('Error fetching leads:', fetchError);
        if (!active) return;
        setLeads([]);
        setServerTotal(0);
        setError('Could not load traveler inquiries. Try refreshing the page.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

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
      return matchesStatus && matchesSearch;
    });
  }, [leads, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredLeads.length / LEADS_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * LEADS_PAGE_SIZE;
  const pagedLeads = filteredLeads.slice(pageStart, pageStart + LEADS_PAGE_SIZE);
  const selectedLead = filteredLeads.find((lead) => lead.id === selectedLeadId);
  const activeCount = (counts.contacted || 0) + (counts.interested || 0);
  const totalCount = Math.max(serverTotal, leads.length);

  const handleUpdateStatus = async (lead: Lead, nextStatus: NormalizedLeadStatus) => {
    setUpdatingLeadId(lead.id);
    setActionError(null);
    try {
      await vendorApi.updateLeadStatus(lead.id, nextStatus);
      setLeads((previous) =>
        previous.map((item) =>
          item.id === lead.id ? { ...item, status: nextStatus } : item,
        ),
      );
      showToast.success('Inquiry updated', `Marked as ${nextStatus}.`);
    } catch (updateError) {
      console.error('Error updating inquiry status:', updateError);
      const message =
        updateError instanceof Error ? updateError.message : 'Please try again.';
      setActionError(message);
      showToast.error('Could not update inquiry', message);
    } finally {
      setUpdatingLeadId(null);
    }
  };

  const getWhatsAppUrl = (phone?: string) => {
    const cleanPhone = phone?.replace(/[^0-9]/g, '');
    return cleanPhone ? `https://wa.me/${cleanPhone}` : undefined;
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Customer Inquiries"
        title="Traveler Leads"
        subtitle="Every customer request, contact detail, and follow-up in one place."
        backLabel="Businesses"
        onBack={() => router.push('/vendor')}
        actions={<Badge variant="secondary">{counts.new || 0} new to review</Badge>}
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
            <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight text-primary">{metric.value}</p>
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
            <span className="ml-1 font-mono text-[10px] tabular-nums text-tertiary">{counts[status] || 0}</span>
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

      {loading ? (
        <Card className="h-52 animate-pulse bg-surface-muted" />
      ) : error ? (
        <RetryErrorState
          title="Could not load traveler inquiries"
          message={error}
          onRetry={() => void loadLeads()}
        />
      ) : filteredLeads.length === 0 ? (
        <Card variant="outlined">
          <CardContent className="py-10 text-center">
            <h2 className="text-sm font-bold text-primary">
              {search ? 'No matching inquiries' : 'No inquiries in this status'}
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
              {getWhatsAppUrl(selectedLead.travelerPhone) ? (
                <a
                  href={getWhatsAppUrl(selectedLead.travelerPhone)}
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
              {selectedLead.travelerEmail ? (
                <a
                  href={`mailto:${selectedLead.travelerEmail}?subject=Your inquiry`}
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
                  disabled={updatingLeadId === selectedLead.id}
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
                  disabled={updatingLeadId === selectedLead.id}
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
                  <a className="flex items-center gap-2 text-primary hover:underline" href={`mailto:${selectedLead.travelerEmail}`}>
                    <AppIcon name="mail" size={14} />
                    {selectedLead.travelerEmail}
                  </a>
                ) : null}
                {selectedLead.travelerPhone ? (
                  <a className="flex items-center gap-2 text-primary hover:underline" href={`tel:${selectedLead.travelerPhone}`}>
                    <AppIcon name="phone" size={14} />
                    {selectedLead.travelerPhone}
                  </a>
                ) : null}
                {selectedLead.travelerHash ? (
                  <p className="text-tertiary">Traveler ID: {selectedLead.travelerHash.slice(-8)}</p>
                ) : null}
                {!selectedLead.travelerEmail && !selectedLead.travelerPhone && !selectedLead.travelerHash ? (
                  <p className="text-secondary">No customer contact details were included with this inquiry.</p>
                ) : null}
              </div>
            </section>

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
