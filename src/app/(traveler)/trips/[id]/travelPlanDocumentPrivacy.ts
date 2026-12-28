import type { IDocumentDetail } from '@/types/travelPlan.types';

export function ownsTravelDocument(document: IDocumentDetail, requesterIds: ReadonlySet<string>): boolean {
  return Boolean(typeof document?.ownerUserId === 'string' && document.ownerUserId &&
    document.ownerUserId.trim() === document.ownerUserId && requesterIds.has(document.ownerUserId));
}
export function visibleTravelDocuments(documents: IDocumentDetail[] | undefined, requesterIds: ReadonlySet<string>): IDocumentDetail[] {
  if (!requesterIds.size || !Array.isArray(documents)) return [];
  return documents.filter(doc => ownsTravelDocument(doc, requesterIds) ||
    (typeof doc?.ownerUserId === 'string' && Boolean(doc.ownerUserId) && doc.ownerUserId.trim() === doc.ownerUserId &&
     doc.isPrivate === false && (doc.type === 'ticket' || doc.type === 'reservation')));
}
