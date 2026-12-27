interface TripMemberLike {
  userId?: string;
  _id?: string;
  id?: string;
  email?: string;
  role?: string;
  isActive?: boolean;
  totalPaidBase?: number;
  totalOwesBase?: number;
}

interface TripLike {
  title?: string;
  status?: string;
  isArchived?: boolean;
  createdBy?: string | { _id?: string; id?: string; userId?: string } | null;
  ownerId?: string;
  adminId?: string;
  totalSpentBase?: number;
  expenseCount?: number;
  hasFinancialHistory?: boolean;
  canDeletePermanent?: boolean;
  deleteBlockedReason?: string;
  stopCount?: number;
  stops?: Array<{
    name?: string;
    city?: string;
    country?: string;
    location?: { lat?: number; lng?: number; formattedAddress?: string };
  }>;
  members?: TripMemberLike[];
}

interface UserLike {
  _id?: string;
  id?: string;
  userId?: string;
  firebaseUid?: string;
  email?: string;
  role?: string;
}

function getCreatorId(trip?: TripLike | null): string | undefined {
  if (!trip) return undefined;
  return typeof trip.createdBy === 'object' && trip.createdBy !== null
    ? trip.createdBy._id || trip.createdBy.id || trip.createdBy.userId
    : trip.createdBy || undefined;
}

function userMatchesId(user: UserLike | null | undefined, targetId?: string): boolean {
  if (!user || !targetId) return false;
  const ids = [user._id, user.id, user.userId, user.firebaseUid].filter(Boolean);
  return ids.includes(targetId);
}

export function findTripMemberForUser(
  trip?: TripLike | null,
  user?: UserLike | null,
): TripMemberLike | undefined {
  if (!trip || !user || !Array.isArray(trip.members)) return undefined;
  return trip.members.find((m) => {
    if (m.isActive === false) return false;
    const mId = m.userId || m._id || m.id;
    return (
      userMatchesId(user, mId) ||
      Boolean(user.email && m.email && m.email.toLowerCase() === user.email.toLowerCase())
    );
  });
}

export function resolveMemberEffectiveRole(
  trip: TripLike | null | undefined,
  member: TripMemberLike,
): 'owner' | 'admin' | 'member' | 'viewer' {
  const mId = member.userId || member._id || member.id;
  if (member.role === 'owner') return 'owner';
  if (trip?.ownerId && mId && mId === trip.ownerId) return 'owner';
  const hasExplicitOwner = Boolean(
    trip?.members?.some((m) => m.isActive !== false && m.role === 'owner'),
  );
  const creatorId = getCreatorId(trip);
  if (!hasExplicitOwner && creatorId && mId && mId === creatorId) return 'owner';
  if (member.role === 'admin' || member.role === 'organizer') return 'admin';
  if (member.role === 'viewer') return 'viewer';
  return 'member';
}

export function isUserTripOwner(
  trip?: TripLike | null,
  user?: UserLike | null,
): boolean {
  if (!trip || !user) return false;
  if (trip.ownerId && userMatchesId(user, trip.ownerId)) return true;

  const member = findTripMemberForUser(trip, user);
  if (member) {
    return resolveMemberEffectiveRole(trip, member) === 'owner';
  }

  const hasExplicitOwner = Boolean(
    trip.members?.some((m) => m.isActive !== false && m.role === 'owner'),
  );
  const creatorId = getCreatorId(trip);
  return !hasExplicitOwner && userMatchesId(user, creatorId);
}

export function isUserTripAdmin(
  trip?: TripLike | null,
  user?: UserLike | null,
): boolean {
  if (!trip || !user) return false;
  if (isUserTripOwner(trip, user)) return true;

  if (userMatchesId(user, trip.adminId)) return true;

  const member = findTripMemberForUser(trip, user);
  if (member) {
    const effRole = resolveMemberEffectiveRole(trip, member);
    return effRole === 'owner' || effRole === 'admin';
  }

  return false;
}

export function isUserTripEditor(
  trip?: TripLike | null,
  user?: UserLike | null,
): boolean {
  if (!trip || !user) return false;
  if (isUserTripAdmin(trip, user)) return true;

  const member = findTripMemberForUser(trip, user);
  if (member) {
    return member.role !== 'viewer';
  }

  return false;
}

export function hasMemberOpenBalance(member: TripMemberLike): boolean {
  const paid = Number(member.totalPaidBase || 0);
  const owes = Number(member.totalOwesBase || 0);
  return Math.abs(paid - owes) > 0.01;
}

export function tripHasFinancialHistory(trip?: TripLike | null): boolean {
  if (!trip) return false;
  if (typeof trip.hasFinancialHistory === 'boolean') return trip.hasFinancialHistory;
  return Number(trip.expenseCount || 0) > 0 || Number(trip.totalSpentBase || 0) > 0;
}

const PLACEHOLDER_STOP_NAMES = new Set([
  'primary stop',
  'trip day',
  'default stop',
  'unnamed stop',
  'no destination yet',
  'general',
]);

export function getTripDeleteEligibility(trip?: TripLike | null): {
  canDelete: boolean;
  reason?: string;
  shortLabel?: string;
} {
  if (!trip) {
    return { canDelete: false, reason: 'Trip data is unavailable.', shortLabel: 'Delete Unavailable' };
  }
  if (tripHasFinancialHistory(trip)) {
    return {
      canDelete: false,
      reason: 'Trips with expenses or settlements cannot be permanently deleted. Archive the trip instead.',
      shortLabel: 'Delete Locked (Financial History)',
    };
  }
  if (trip.canDeletePermanent === false) {
    return {
      canDelete: false,
      reason:
        trip.deleteBlockedReason ||
        'Only empty, unpopulated drafts can be permanently deleted. Archive this trip instead.',
      shortLabel: 'Delete Locked (Active Trip)',
    };
  }
  if (trip.isArchived || trip.status === 'archived') {
    return {
      canDelete: false,
      reason: 'Archived trips cannot be permanently deleted. Keep the trip archived to preserve records.',
      shortLabel: 'Delete Locked (Archived)',
    };
  }
  if (trip.status === 'completed') {
    return {
      canDelete: false,
      reason: 'Completed trips cannot be permanently deleted. Archive the trip instead.',
      shortLabel: 'Delete Locked (Completed)',
    };
  }
  const activeMembers = Array.isArray(trip.members)
    ? trip.members.filter((m) => m.isActive !== false)
    : [];
  if (activeMembers.length > 1) {
    return {
      canDelete: false,
      reason: 'Trips with other travelers cannot be permanently deleted. Archive the trip instead.',
      shortLabel: 'Delete Locked (Shared Trip)',
    };
  }
  const stops = Array.isArray(trip.stops) ? trip.stops : [];
  const totalStops = Number(trip.stopCount ?? stops.length);
  const tripTitleLower = String(trip.title || '').trim().toLowerCase();
  const hasRealStop = stops.some((stop) => {
    if (stop.city?.trim() || stop.country?.trim() || stop.location?.formattedAddress?.trim()) {
      return true;
    }
    const lat = stop.location?.lat;
    const lng = stop.location?.lng;
    if (
      typeof lat === 'number' &&
      typeof lng === 'number' &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      (lat !== 0 || lng !== 0)
    ) {
      return true;
    }
    const stopName = String(stop.name || '').trim().toLowerCase();
    if (!stopName || PLACEHOLDER_STOP_NAMES.has(stopName)) return false;
    return !tripTitleLower || stopName !== tripTitleLower;
  });
  if (totalStops > 1 || hasRealStop) {
    return {
      canDelete: false,
      reason: 'Trips with destinations cannot be permanently deleted. Archive the trip instead.',
      shortLabel: 'Delete Locked (Has Destinations)',
    };
  }
  // Only the server can verify planner/booking/history data beyond the trip shape.
  if (trip.canDeletePermanent !== true) {
    return {
      canDelete: false,
      reason: 'Permanent deletion eligibility is unavailable. Refresh the trip or archive it instead.',
      shortLabel: 'Delete Unavailable',
    };
  }
  return { canDelete: true };
}
