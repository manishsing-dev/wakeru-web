'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { useCompareBusinesses } from '@/hooks/useLocal';
import { useWishlistStore } from '@/stores/wishlist.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, Skeleton } from '@/design-system/components/Feedback';
import { Typography } from '@/design-system/components/Typography';
import { WorkspaceHeaderPattern } from '@/design-system/components/WorkspaceHeaderPattern';

export default function SavedPage() {
  const router = useRouter();
  const favoriteIds = useWishlistStore((s) => s.favoriteIds);
  const toggleFavorite = useWishlistStore((s) => s.toggleFavorite);
  const idsQuery = favoriteIds.join(',');

  const { data: savedVenues = [], isLoading } = useCompareBusinesses(idsQuery);

  return (
    <div className="workspace-page space-y-6">
      <div data-workspace-pattern-header="" className="card-solid relative isolate flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-[var(--token-semantic-radii-card)] p-4 sm:p-5">
        <WorkspaceHeaderPattern />
        <div>
          <Typography variant="h1" weight="bold" color="textPrimary">
            Saved Venues & Bookmarks
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Compare shortlisted stays, eateries, and tours before adding to a trip.
          </Typography>
        </div>

        {savedVenues.length >= 2 && (
          <Button
            variant="primary"
            size="sm"
            onClick={() =>
              router.push(`/compare?ids=${encodeURIComponent(savedVenues.map((v) => v.id).join(','))}`)
            }
          >
            Compare All ({savedVenues.length})
          </Button>
        )}
      </div>

      {isLoading && favoriteIds.length > 0 ? (
        <Skeleton height={220} />
      ) : savedVenues.length === 0 ? (
        <Card variant="outlined" padding="lg">
          <EmptyState
            icon="heart"
            title="No Saved Venues"
            description="Bookmark places you like from Explore to compare or book later."
            actionLabel="Explore Venues"
            onAction={() => router.push('/discover')}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {savedVenues.map((biz) => (
            <Card key={biz.id} variant="outlined" padding="md" className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <Badge variant="default" size="sm">
                  {String(biz.category).toUpperCase()}
                </Badge>
                <button
                  type="button"
                  onClick={() => toggleFavorite(biz.id)}
                  aria-label="Remove saved venue"
                  style={{ color: 'var(--token-semantic-colors-negative)' }}
                >
                  <AppIcon name="x" size={16} />
                </button>
              </div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                {biz.businessName}
              </Typography>
              <Typography variant="caption" color="textSecondary">
                {biz.city}, {biz.country}
              </Typography>
              <Button
                variant="primary"
                size="sm"
                className="w-full"
                onClick={() => router.push(`/discover/business/${biz.id}`)}
              >
                Open Listing
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
