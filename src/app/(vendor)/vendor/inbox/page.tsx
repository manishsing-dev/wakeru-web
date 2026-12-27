'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import { useRegionStore } from '@/stores/region.store';
import { getActiveQueryScope } from '@/lib/queryScope';
import { leadInquiry } from '@/lib/verifiedVendorLeads';
import {
  useVendorBusinesses,
  useVendorInboxConversations,
  useVendorLeads,
} from '@/hooks/useLocal';
import { formatDate } from '@/lib/formatters';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  ChipFilterStrip,
  PageHeader,
} from '@/design-system/components/CompactShellPrimitives';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

type InboxViewTab = 'messages' | 'leads';

export default function VendorInboxPage() {
  const { user, isAuthenticated } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  if (!isAuthenticated || user?._id !== scope.userId || region !== scope.region) {
    return <Card padding="md" role="status">Checking vendor account and region…</Card>;
  }
  return <VendorInboxWorkspace key={JSON.stringify([scope.userId, scope.region])} />;
}

function VendorInboxWorkspace() {
  const router = useRouter();
  const [viewTab, setViewTab] = useState<InboxViewTab>('messages');
  const [selectedBusinessId, setSelectedBusinessId] = useState<string>('ALL');
  const [leadBusinessId, setLeadBusinessId] = useState('');
  const [leadPage, setLeadPage] = useState(1);

  const directory = useVendorBusinesses(true);
  const businesses = directory.data ?? [];
  const directoryVerified = directory.data !== undefined;
  const messageTargetAvailable = directoryVerified && (selectedBusinessId === 'ALL' ||
    businesses.some(business => business.id === selectedBusinessId));
  const {
    data: conversations,
    isLoading,
    isError: conversationsError,
    isFetching: conversationsFetching,
    refetch: refetchConversations,
  } = useVendorInboxConversations(
    selectedBusinessId === 'ALL' ? undefined : selectedBusinessId,
    viewTab === 'messages' && messageTargetAvailable,
    directoryVerified ? businesses.map(business => business.id) : undefined,
  );
  const activeLeadBizId = directoryVerified
    ? businesses.some(business => business.id === leadBusinessId) ? leadBusinessId
      : !leadBusinessId && businesses.length === 1 ? businesses[0].id : undefined
    : undefined;
  const {
    data: leads,
    total: leadTotal,
    isLoading: leadsLoading,
    isError: leadsError,
    isFetching: leadsFetching,
    refetch: refetchLeads,
  } = useVendorLeads(activeLeadBizId, viewTab === 'leads');
  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil((leads?.length ?? 0) / pageSize));
  const safePage = Math.min(leadPage, totalPages);
  const shownLeads = leads?.slice((safePage - 1) * pageSize, safePage * pageSize) ?? [];

  const unreadTotal = useMemo(
    () => (conversations ?? []).reduce((sum, c) => sum + c.unreadByVendor, 0),
    [conversations],
  );

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader
        eyebrow="Communications"
        title="Message Inbox"
        subtitle="Respond directly to traveler inquiries and contact leads across your listings."
      />

      <ScrollableTabs<InboxViewTab>
        tabs={[
          {
            key: 'messages',
            label: `Messages${unreadTotal > 0 ? ` (${unreadTotal})` : ''}`,
          },
          { key: 'leads', label: 'Lead Activity' },
        ]}
        activeKey={viewTab}
        onChange={setViewTab}
      />

      {!directoryVerified && !directory.isLoading ? (
        <RetryErrorState
          title="Could not load listing choices"
          message="Listing-specific filters are unavailable. Retry the directory before reviewing leads."
          retryLabel="Retry listings"
          isRetrying={directory.isFetching}
          onRetry={() => void directory.refetch()}
        />
      ) : null}

      {viewTab === 'messages' && directoryVerified && (businesses.length > 1 || selectedBusinessId !== 'ALL') ? (
        <ChipFilterStrip<string>
          ariaLabel="Filter messages by listing"
          options={[
            { key: 'ALL', label: 'All Listings' },
            ...businesses.map((biz) => ({ key: biz.id, label: biz.businessName })),
          ]}
          activeKey={selectedBusinessId}
          onChange={setSelectedBusinessId}
        />
      ) : null}
      {viewTab === 'leads' && directoryVerified && businesses.length > 0 ? (
        <Card variant="outlined" padding="sm">
          <label htmlFor="lead-listing" className="mb-1 block text-xs font-semibold text-primary">Listing for lead activity</label>
          <select
            id="lead-listing"
            className="w-full rounded-lg border border-default bg-surface px-3 py-2 text-sm text-primary"
            value={activeLeadBizId ?? ''}
            onChange={event => { setLeadBusinessId(event.target.value); setLeadPage(1); }}
          >
            <option value="">Choose a listing</option>
            {businesses.map(business => <option key={business.id} value={business.id}>{business.businessName}</option>)}
          </select>
          <p className="mt-1 text-xs text-secondary">Lead activity is listing-specific. Select a property to see its verified inquiries.</p>
        </Card>
      ) : null}

      {viewTab === 'messages' ? (
        directory.isLoading ? <Skeleton height={180} /> : !directoryVerified ? null : !messageTargetAvailable ? (
          <Card variant="outlined" padding="md">
            <p className="text-sm text-secondary">The selected listing could not be verified.</p>
            <Button size="sm" variant="outline" onClick={() => setSelectedBusinessId('ALL')}>Show all messages</Button>
          </Card>
        ) : isLoading ? (
          <Skeleton height={180} />
        ) : conversationsError || !conversations ? (
          <RetryErrorState
            title="Could not load messages"
            message="Traveler conversations are unavailable right now. Please retry."
            isRetrying={conversationsFetching}
            onRetry={() => void refetchConversations()}
            retryLabel="Retry messages"
          />
        ) : conversations.length === 0 ? (
          <Card variant="outlined" padding="md">
            <EmptyState
              compact
              contained={false}
              icon="message-circle"
              title="No Messages Yet"
              description="When guests inquire about availability or bookings, threads appear here."
            />
          </Card>
        ) : (
          <div className="space-y-2.5">
            {conversations.map((conv) => (
              <Card key={conv.id} variant="outlined" padding="sm">
                <button
                  type="button"
                  onClick={() => router.push(`/vendor/inbox/${conv.id}`)}
                  className="flex w-full items-center justify-between gap-3 text-left"
                  style={{ minHeight: 'var(--token-semantic-sizes-touch-target-min)' }}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Typography variant="body" weight="bold" color="textPrimary">
                        {conv.travelerName || 'Traveler Inquiry'}
                      </Typography>
                      {conv.unreadByVendor > 0 ? (
                        <Badge variant="info" size="sm">
                          {conv.unreadByVendor} new
                        </Badge>
                      ) : null}
                    </div>
                    <Typography variant="caption" color="textSecondary">
                      {conv.business?.businessName || 'Listing'}
                      {conv.lastMessageAt ? ` · ${formatDate(conv.lastMessageAt)}` : ''}
                    </Typography>
                    {conv.lastMessagePreview ? (
                      <Typography variant="body" color="textSecondary" className="line-clamp-1">
                        {conv.lastMessagePreview}
                      </Typography>
                    ) : null}
                  </div>
                  <AppIcon name="chevron-right" size={18} />
                </button>
              </Card>
            ))}
          </div>
        )
      ) : directory.isLoading ? (
        <Skeleton height={180} />
      ) : !directoryVerified ? null
        : businesses.length === 0 ? (
          <Card variant="outlined" padding="md">
            <EmptyState compact contained={false} icon="phone" title="No listings yet" description="Create a listing before reviewing lead activity." />
          </Card>
        ) : !activeLeadBizId ? (
          <Card variant="outlined" padding="md">
            <EmptyState compact contained={false} icon="phone" title="Choose a listing to view leads" description="Select a listing above to load its inquiries. No lead totals are shown across unselected properties." />
          </Card>
        ) : leadsLoading ? (
        <Skeleton height={180} />
      ) : leadsError || !leads ? (
        <RetryErrorState
          title="Could not load lead activity"
          message="Direct inquiry leads could not be verified. No partial data is shown."
          isRetrying={leadsFetching}
          onRetry={() => void refetchLeads()}
          retryLabel="Retry lead activity"
        />
      ) : leads.length === 0 ? (
        <Card variant="outlined" padding="md">
          <EmptyState
            compact
            contained={false}
            icon="phone"
            title="No Lead Interactions Yet"
            description="Calls, WhatsApp taps, and directions clicks on your listing appear here."
          />
        </Card>
      ) : (
        <div className="space-y-2.5">
          {shownLeads.map((lead) => (
            <Card key={lead.id} variant="outlined" padding="sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant="info" size="sm">
                      {lead.interactionType.replaceAll('_', ' ').toUpperCase()}
                    </Badge>
                    <Typography variant="body" weight="semibold" color="textPrimary">
                      {lead.travelerPhone || lead.travelerEmail || 'Traveler Inquiry'}
                    </Typography>
                  </div>
                  <Typography variant="caption" color="textSecondary" className="mt-1">
                    Status: {lead.status}
                    {lead.createdAt ? ` · ${formatDate(lead.createdAt)}` : ''}
                  </Typography>
                  {lead.travelerContext?.enquiryNote || lead.inquiry || lead.message ? (
                    <Typography variant="body" color="textSecondary" className="mt-1">
                      {leadInquiry(lead)}
                    </Typography>
                  ) : null}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => router.push(`/vendor/businesses/${activeLeadBizId}/leads`)}
                >
                  Open Leads
                </Button>
              </div>
            </Card>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Typography variant="caption" color="textSecondary">Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, leads.length)} of {leadTotal} inquiries</Typography>
            {totalPages > 1 ? <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={safePage <= 1} onClick={() => setLeadPage(page => Math.max(1, page - 1))}>Previous</Button>
              <Button size="sm" variant="outline" disabled={safePage >= totalPages} onClick={() => setLeadPage(page => Math.min(totalPages, page + 1))}>Next</Button>
            </div> : null}
          </div>
        </div>
      )}
    </div>
  );
}
