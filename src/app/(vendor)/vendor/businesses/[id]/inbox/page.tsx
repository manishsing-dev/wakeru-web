'use client';

import React, { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { vendorApi } from '@/api/vendor';
import { Card, CardContent, CardHeader, CardTitle } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { Button } from '@/design-system/components/Button';
import { Badge } from '@/design-system/components/Badge';
import { RetryErrorState } from '@/design-system/components/Feedback';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';

interface InboxConversation {
  id: string;
  travelerName?: string | null;
  unreadByVendor: number;
  lastMessagePreview?: string | null;
}

interface InboxMessage {
  id: string;
  senderType: string;
  body: string;
  createdAt: string;
}

export default function BusinessInboxPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const { id } = use(params);
  const [conversations, setConversations] = useState<InboxConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const loadConversations = () => {
    setLoading(true);
    setLoadError(null);
    vendorApi
      .getInboxConversations(id)
      .then((res) => {
        const list = res?.data || [];
        const arr = Array.isArray(list) ? list : [];
        setConversations(arr);
        if (arr[0]?.id) setActiveId(arr[0].id);
      })
      .catch((err: unknown) => {
        setConversations([]);
        setLoadError(err instanceof Error ? err.message : 'Could not load conversations.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let active = true;
    vendorApi
      .getInboxConversations(id)
      .then((res) => {
        if (!active) return;
        const list = res?.data || [];
        const arr = Array.isArray(list) ? list : [];
        setLoadError(null);
        setConversations(arr);
        if (arr[0]?.id) setActiveId(arr[0].id);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setConversations([]);
        setLoadError(err instanceof Error ? err.message : 'Could not load conversations.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!activeId) return;
    let active = true;
    vendorApi
      .getInboxMessages(activeId)
      .then((res) => {
        if (!active) return;
        const list = res?.data?.messages || res?.data || [];
        setMessages(Array.isArray(list) ? list : []);
      });
    vendorApi.markInboxRead(activeId).catch(() => null);
    return () => {
      active = false;
    };
  }, [activeId]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !draft.trim()) return;
    setSending(true);
    try {
      const res = await vendorApi.sendInboxMessage(activeId, draft.trim());
      const created = res?.data?.message || res?.data;
      if (created) {
        setMessages(prev => [...prev, created]);
      }
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Guest Messaging"
        title="Guest Inbox & Dispatch Chat"
        subtitle="Two-way traveler conversations scoped to your business."
        backLabel="Businesses"
        onBack={() => router.push('/vendor')}
      />

      <BusinessNavTabs businessId={id} activeTab="inbox" />

      {loading ? (
        <Card className="p-8 text-sm">Loading conversations...</Card>
      ) : loadError ? (
        <RetryErrorState
          title="Could not load conversations"
          message={loadError}
          onRetry={loadConversations}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Conversations ({conversations.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {conversations.length === 0 ? (
                <p className="text-xs text-secondary">
                  No traveler inquiries yet.
                </p>
              ) : (
                conversations.map(conv => (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => setActiveId(conv.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      activeId === conv.id
                        ? 'border-default bg-surface-muted'
                        : 'border-default'
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-sm">{conv.travelerName || 'Traveler'}</span>
                      {conv.unreadByVendor > 0 ? (
                        <Badge variant="default">{conv.unreadByVendor} new</Badge>
                      ) : null}
                    </div>
                    <p className="text-xs text-secondary truncate mt-1">
                      {conv.lastMessagePreview || 'Conversation started'}
                    </p>
                  </button>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="md:col-span-2 flex flex-col">
            <CardHeader>
              <CardTitle>Thread Messages</CardTitle>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col justify-between gap-4">
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {messages.length === 0 ? (
                  <p className="text-xs text-secondary">
                    Select a conversation to view messages.
                  </p>
                ) : (
                  messages.map(msg => (
                    <div
                      key={msg.id}
                      className={`p-3 rounded-lg text-sm ${
                        msg.senderType === 'vendor'
                          ? 'ml-auto bg-primary text-inverse'
                          : 'bg-surface-muted text-primary'
                      }`}
                    >
                      <p>{msg.body}</p>
                      <p className="text-xs opacity-75 mt-1">
                        {new Date(msg.createdAt).toLocaleString()}
                      </p>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSend} className="flex gap-2">
                <input
                  type="text"
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  placeholder="Write a reply to the traveler..."
                  disabled={!activeId}
                  className="flex-1 rounded-lg border border-default bg-surface px-3 py-2 text-sm text-primary"
                />
                <Button type="submit" variant="primary" disabled={!activeId || sending} isLoading={sending}>
                  Send
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
