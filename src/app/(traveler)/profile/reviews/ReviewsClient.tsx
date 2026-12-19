'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { feedbackApi, type IFeedbackItem } from '@/api/feedback';
import { formatDate } from '@/lib/formatters';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

const REVIEW_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'bug', label: 'Bugs' },
  { key: 'feature', label: 'Features' },
  { key: 'love', label: 'Love' },
  { key: 'performance', label: 'Performance' },
  { key: 'design', label: 'Design' },
];

export function ReviewsClient() {
  const router = useRouter();
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['feedback', 'list'],
    queryFn: () => feedbackApi.list(),
  });

  const feedbacks = useMemo<IFeedbackItem[]>(
    () => data?.data?.feedbacks || [],
    [data],
  );

  const filtered = useMemo(() => {
    return feedbacks.filter((item) => {
      if (filter !== 'all' && item.category.toLowerCase() !== filter) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        item.feedback.toLowerCase().includes(q) ||
        item.displayName.toLowerCase().includes(q)
      );
    });
  }, [feedbacks, filter, search]);

  const hasCached = Boolean(data);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.back()}
            leftIcon={<AppIcon name="arrow-left" size={18} />}
          >
            Back
          </Button>
          <div>
            <Typography variant="h1" weight="bold" color="textPrimary">
              Submitted Reviews & Feedback
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Browse community and account feedback submissions.
            </Typography>
          </div>
        </div>

        <Button
          variant="primary"
          size="sm"
          onClick={() => router.push('/profile/feedback')}
          leftIcon={<AppIcon name="plus" size={16} />}
        >
          New Feedback
        </Button>
      </div>

      <div className="space-y-3">
        <Input
          placeholder="Search feedback..."
          value={search}
          onChangeText={setSearch}
        />
        <ScrollableTabs<string>
          tabs={REVIEW_FILTERS}
          activeKey={filter}
          onChange={setFilter}
        />
      </div>

      {isLoading && !hasCached ? (
        <div className="space-y-3">
          <Skeleton height={110} />
          <Skeleton height={110} />
        </div>
      ) : isError && !data ? (
        <RetryErrorState
          title="Unable to Load Feedback"
          message="Could not retrieve feedback submissions."
          onRetry={() => void refetch()}
        />
      ) : filtered.length === 0 ? (
        <Card variant="outlined" padding="lg">
          <EmptyState
            icon="message-circle"
            title="No Feedback Found"
            description="Submit feedback to help shape upcoming Wakeru features."
            actionLabel="Send Feedback"
            onAction={() => router.push('/profile/feedback')}
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <Card key={item._id} variant="outlined" padding="md">
              <button
                type="button"
                onClick={() =>
                  router.push(`/profile/review-detail?id=${encodeURIComponent(item._id)}`)
                }
                className="flex w-full items-start justify-between gap-4 text-left"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Typography variant="body" weight="bold" color="textPrimary">
                      {item.displayName}
                    </Typography>
                    <Badge variant="info" size="sm">
                      {item.category.toUpperCase()}
                    </Badge>
                    <Badge variant="success" size="sm">
                      {item.rating} / 5 ★
                    </Badge>
                  </div>
                  <Typography variant="body" color="textSecondary" className="line-clamp-2">
                    {item.feedback}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    {formatDate(item.createdAt)}
                  </Typography>
                </div>

                <AppIcon
                  name="chevron-right"
                  size={18}
                  color="var(--token-semantic-colors-text-tertiary)"
                />
              </button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
