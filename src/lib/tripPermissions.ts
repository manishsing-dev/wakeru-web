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
  createdBy?: string | { _id?: string; id?: string; userId?: string } | null;
  ownerId?: string;
  adminId?: string;
  totalSpentBase?: number;
  expenseCount?: number;
  hasFinancialHistory?: boolean;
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
