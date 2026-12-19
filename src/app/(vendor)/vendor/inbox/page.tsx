'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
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
  const router = useRouter();
  const [viewTab, setViewTab] = useState<InboxViewTab>('messages');
  const [selectedBusinessId, setSelectedBusinessId] = useState<string>('ALL');

  const { data: businesses = [] } = useVendorBusinesses(true);
  const {
    data: conversations = [],
    isLoading,
    isError: conversationsError,
    isFetching: conversationsFetching,
    refetch: refetchConversations,
  } = useVendorInboxConversations(
    selectedBusinessId === 'ALL' ? undefined : selectedBusinessId,
    viewTab === 'messages',
  );
  const activeLeadBizId =
    selectedBusinessId !== 'ALL' ? selectedBusinessId : businesses[0]?.id;
  const {
    data: leads = [],
    isLoading: leadsLoading,
    isError: leadsError,
    isFetching: leadsFetching,
    refetch: refetchLeads,
  } = useVendorLeads(activeLeadBizId, viewTab === 'leads');

  const unreadTotal = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unreadByVendor || 0), 0),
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

      {businesses.length > 1 ? (
        <ChipFilterStrip<string>
          ariaLabel="Filter inbox by listing"
          options={[
            { key: 'ALL', label: 'All Listings' },
            ...businesses.map((biz) => ({ key: biz.id, label: biz.businessName })),
          ]}
          activeKey={selectedBusinessId}
          onChange={setSelectedBusinessId}
        />
      ) : null}

      {viewTab === 'messages' ? (
        isLoading && conversations.length === 0 ? (
          <Skeleton height={180} />
        ) : conversationsError ? (
          <RetryErrorState
            title="Could not load messages"
            message="Traveler conversations are unavailable right now. Please retry."
            isRetrying={conversationsFetching}
            onRetry={() => void refetchConversations()}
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
      ) : leadsLoading && leads.length === 0 ? (
        <Skeleton height={180} />
      ) : leadsError ? (
        <RetryErrorState
          title="Could not load lead activity"
          message="Direct inquiry leads are unavailable right now. Please retry."
          isRetrying={leadsFetching}
          onRetry={() => void refetchLeads()}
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
          {leads.map((lead) => (
            <Card key={lead.id} variant="outlined" padding="sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant="info" size="sm">
                      {lead.interactionType.toUpperCase()}
                    </Badge>
                    <Typography variant="body" weight="semibold" color="textPrimary">
                      {lead.travelerPhone || lead.travelerEmail || 'Traveler Inquiry'}
                    </Typography>
                  </div>
                  <Typography variant="caption" color="textSecondary" className="mt-1">
                    Status: {lead.status}
                    {lead.createdAt ? ` · ${formatDate(lead.createdAt)}` : ''}
                  </Typography>
                  {lead.notes ? (
                    <Typography variant="body" color="textSecondary" className="mt-1">
                      {lead.notes}
                    </Typography>
                  ) : null}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => router.push(`/vendor/businesses/${lead.businessId}/leads`)}
                >
                  Open Leads
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
