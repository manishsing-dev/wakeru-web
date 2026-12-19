'use client';

import React, { useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  useConversationMessages,
  useSendConversationMessage,
} from '@/hooks/useLocal';
import type { BusinessMessage } from '@/types/local.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Typography } from '@/design-system/components/Typography';

export default function BusinessConversationThreadPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();

  const conversationId = typeof params.id === 'string' ? params.id : '';
  const asTravelerParam = searchParams.get('asTraveler');
  const isTraveler = asTravelerParam === '1' || asTravelerParam === 'true';

  const [draft, setDraft] = useState('');
  const {
    data,
    isLoading,
    isError,
    isFetching,
    error,
    refetch,
  } = useConversationMessages(conversationId, isTraveler);
  const sendMutation = useSendConversationMessage(isTraveler);

  const messages: BusinessMessage[] = Array.isArray(data?.messages) ? data.messages : [];
  const conversation = data?.conversation;

  const headerTitle = isTraveler
    ? conversation?.business?.businessName || 'Business Chat'
    : conversation?.travelerName || 'Traveler Inquiry';

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!conversationId || !trimmed) return;
    sendMutation.mutate(
      { conversationId, body: trimmed },
      {
        onSuccess: () => {
          setDraft('');
          void refetch();
        },
      },
    );
  };

  if (isLoading && !data) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton height={48} />
        <Skeleton height={280} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.back()}
          leftIcon={<AppIcon name="arrow-left" size={18} />}
        >
          Back
        </Button>
        <Typography variant="h1" weight="bold" color="textPrimary">
          {headerTitle}
        </Typography>
      </div>

      {isError ? (
        <RetryErrorState
          title="Could not load conversation history"
          message={
            error instanceof Error && error.message
              ? error.message
              : 'Conversation messages are unavailable right now. Retry before sending a reply.'
          }
          isRetrying={isFetching}
          onRetry={() => void refetch()}
        />
      ) : (
        <Card variant="outlined" padding="md" className="space-y-4">
          {messages.length === 0 ? (
            <EmptyState
              icon="message-circle"
              title="Start Conversation"
              description="Send a message to begin coordinating reservation details."
            />
          ) : (
            <div className="space-y-3">
              {messages.map((msg) => {
                const isMine = isTraveler
                  ? msg.senderType === 'customer'
                  : msg.senderType === 'vendor';
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className="max-w-md rounded-2xl px-4 py-2.5 text-sm"
                      style={{
                        backgroundColor: isMine
                          ? 'var(--token-semantic-colors-accent)'
                          : 'var(--token-semantic-colors-surface-muted)',
                        color: isMine
                          ? 'var(--token-semantic-colors-accent-on)'
                          : 'var(--token-semantic-colors-text-primary)',
                      }}
                    >
                      <p>{msg.body}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <form onSubmit={handleSend} className="flex items-center gap-2 pt-2">
            <div className="flex-1">
              <Input
                placeholder="Write a message..."
                value={draft}
                onChangeText={setDraft}
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={sendMutation.isPending}
              leftIcon={<AppIcon name="send" size={14} />}
            >
              Send
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}
