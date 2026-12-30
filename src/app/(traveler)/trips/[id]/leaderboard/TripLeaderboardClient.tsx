'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { achievementsApi } from '@/api/achievements';
import { useTrip } from '@/hooks/useTrips';
import { formatCurrency } from '@/lib/formatters';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  EmptyState,
  RetryErrorState,
  Skeleton,
} from '@/design-system/components/Feedback';
import { Avatar } from '@/design-system/components/Primitives';
import { Typography } from '@/design-system/components/Typography';

interface LeaderboardPlayer {
  userId?: string;
  _id?: string;
  displayName?: string;
  name?: string;
  photoURL?: string;
  avatar?: string;
  points?: number;
  score?: number;
  totalPaid?: number;
  expenseCount?: number;
}

export function TripLeaderboardClient({ tripId }: { tripId: string }) {
  const router = useRouter();
  const { data: trip, isLoading: loadingTrip } = useTrip(tripId);
  const {
    data: leaderboard = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['trip-leaderboard', tripId],
    queryFn: async () => {
      const res = await achievementsApi.getLeaderboard(tripId);
      const raw = res.data as
        | { leaderboard?: LeaderboardPlayer[] }
        | undefined;
      return Array.isArray(raw?.leaderboard) ? raw.leaderboard : [];
    },
    enabled: Boolean(tripId),
  });

  const baseCurrency = trip?.baseCurrency || 'INR';

  return (
    <div className="workspace-page space-y-6">
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push(`/trips/${tripId}`)}
          leftIcon={<AppIcon name="arrow-left" size={18} />}
        >
          Back to Trip
        </Button>
        <div>
          <Typography variant="h1" weight="bold" color="textPrimary">
            Trip Leaderboard
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Top contributors for {trip?.title || 'this trip'}
          </Typography>
        </div>
      </div>

      {loadingTrip || isLoading ? (
        <div className="space-y-3">
          <Skeleton height={140} />
          <Skeleton height={76} />
          <Skeleton height={76} />
        </div>
      ) : isError ? (
        <RetryErrorState
          title="Failed to load leaderboard"
          message={
            error instanceof Error
              ? error.message
              : 'Please try again in a moment.'
          }
          onRetry={() => void refetch()}
        />
      ) : leaderboard.length === 0 ? (
        <EmptyState
          icon="award"
          title="No leaderboard rankings yet"
          description="Log and settle expenses on this trip to unlock podium rankings."
        />
      ) : (
        <div className="space-y-5">
          {/* Top 3 Podium */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {leaderboard.slice(0, 3).map((player, idx) => {
              const name = player.displayName || player.name || 'Traveler';
              return (
                <Card
                  key={player.userId || player._id || idx}
                  variant="outlined"
                  padding="lg"
                  className="flex flex-col items-center text-center space-y-2.5"
                >
                  <Badge
                    variant={idx === 0 ? 'gold' : 'neutral'}
                    label={`#${idx + 1} Rank`}
                  />
                  <Avatar
                    url={player.photoURL || player.avatar}
                    fallback={name.charAt(0).toUpperCase()}
                    size="lg"
                  />
                  <Typography variant="subtitle" weight="bold" color="textPrimary" truncate>
                    {name}
                  </Typography>
                  <Typography variant="bodySm" weight="bold" color="primary">
                    {player.points ?? player.score ?? 0} pts
                  </Typography>
                  {typeof player.totalPaid === 'number' ? (
                    <Typography variant="caption" color="textSecondary">
                      Paid {formatCurrency(player.totalPaid, baseCurrency)}
                    </Typography>
                  ) : null}
                </Card>
              );
            })}
          </div>

          {/* Remaining Players */}
          {leaderboard.length > 3 ? (
            <div className="space-y-2.5">
              {leaderboard.slice(3).map((player, offset) => {
                const rank = offset + 4;
                const name = player.displayName || player.name || 'Traveler';
                return (
                  <Card
                    key={player.userId || player._id || rank}
                    variant="outlined"
                    padding="md"
                    className="flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Typography variant="bodySm" weight="bold" color="textTertiary">
                        #{rank}
                      </Typography>
                      <Avatar
                        url={player.photoURL || player.avatar}
                        fallback={name.charAt(0).toUpperCase()}
                        size="sm"
                      />
                      <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                        {name}
                      </Typography>
                    </div>
                    <Typography variant="bodySm" weight="bold" color="textPrimary">
                      {player.points ?? player.score ?? 0} pts
                    </Typography>
                  </Card>
                );
              })}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
