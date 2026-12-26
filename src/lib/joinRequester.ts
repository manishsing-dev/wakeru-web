/** Both authorized join-request views render only an actual supplied display name.
 * Do not infer identities from user IDs, email addresses or generic role labels. */
export function joinRequesterName(request: {
  userName?: string | null;
  user?: { displayName?: string | null; name?: string | null };
}): string {
  for (const value of [request.userName, request.user?.displayName, request.user?.name]) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return 'Requester name unavailable';
}
