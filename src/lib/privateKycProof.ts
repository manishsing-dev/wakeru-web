type DocumentEvidence = {
  id?: unknown;
  documentType?: unknown;
  documentUrl?: unknown;
  metadataJson?: unknown;
  verificationId?: unknown;
  issuedAt?: unknown;
  expiresAt?: unknown;
  status?: unknown;
  updatedAt?: unknown;
  privateUploadProvenance?: unknown;
};

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}
function exactSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 40);
}

function expectedStorageKey(document: DocumentEvidence, businessId: string) {
  if (!text(document.documentUrl)) return null;
  const prefix = exactSlug(businessId);
  if (document.documentUrl.startsWith('private-kyc://')) {
    const key = document.documentUrl.slice('private-kyc://'.length);
    if (!key.startsWith(prefix + '/') || !/^[a-z0-9_-]+\/[a-z0-9_.-]+$/i.test(key) || key.includes('..')) return null;
    return { provider: 'local' as const, key };
  }
  const meta = record(document.metadataJson) ? document.metadataJson : null;
  if (meta?.provider !== 'cloudinary' || !text(meta.publicId)) return null;
  const key = meta.publicId;
  if (!key.startsWith('wakeru/kyc/' + prefix + '/') || !/^[a-z0-9_./-]+$/i.test(key) || key.includes('..')) return null;
  try {
    const stored = new URL(document.documentUrl);
    if (stored.protocol !== 'https:' || stored.hostname !== 'res.cloudinary.com' ||
        !stored.pathname.includes('/authenticated/') || stored.username || stored.password) return null;
  } catch {
    return null;
  }
  return { provider: 'cloudinary' as const, key };
}

export function validRetainedKycDocument(document: DocumentEvidence, businessId: string): boolean {
  const storage = expectedStorageKey(document,businessId);
  return Boolean(storage && document.privateUploadProvenance === 'verified_private_receipt' &&
    record(document.metadataJson) && document.metadataJson.isPrivate === true &&
    document.metadataJson.publicId === storage.key &&
    (storage.provider === 'local' ? document.metadataJson.provider === 'local_private' : document.metadataJson.provider === 'cloudinary'));
}

/** A preview or decision belongs to the evidence version reviewed, not just its row ID. */
export function privateKycReviewIdentity(document: DocumentEvidence, businessId: string): string | null {
  if (!text(document.id) || !text(document.verificationId) || !text(document.documentType) ||
      !validRetainedKycDocument(document, businessId)) return null;
  const storage = expectedStorageKey(document, businessId);
  if (!storage) return null;
  return JSON.stringify([businessId, document.verificationId, document.id, document.documentType,
    storage.provider, storage.key, document.documentUrl, document.status ?? null,
    document.issuedAt ?? null, document.expiresAt ?? null, document.updatedAt ?? null]);
}

/**
 * Never open an unsigned/public fallback. Only the backend's short-lived
 * same-origin HMAC endpoint or signed Cloudinary authenticated asset for
 * this exact recorded document key may be opened.
 */
export function verifiedPrivateKycUrl(
  response: unknown,
  document: DocumentEvidence,
  businessId: string,
  origin: string,
  now = Date.now(),
): string {
  const fail = () => { throw Error('A current private access link for this exact document could not be verified.'); };
  if (!record(response) || response.success !== true || !record(response.data)) return fail();
  const data = response.data;
  if (data.isPrivate !== true || !text(data.signedUrl) || !text(data.expiresAt) ||
      (data.documentId !== undefined && data.documentId !== document.id) ||
      (data.businessId !== undefined && data.businessId !== businessId)) return fail();
  const expires = Date.parse(data.expiresAt);
  if (!Number.isFinite(expires) || expires <= now || expires - now > 660_000) return fail();
  if (!validRetainedKycDocument(document,businessId)) return fail();
  const expected = expectedStorageKey(document, businessId);
  if (!expected) return fail();
  try {
    const url = new URL(data.signedUrl, origin);
    if (url.username || url.password || url.hash) return fail();
    if (expected.provider === 'local') {
      if (!data.signedUrl.startsWith('/api/v1/vendor/assets/kyc/download?') ||
          url.origin !== new URL(origin).origin || url.pathname !== '/api/v1/vendor/assets/kyc/download') return fail();
      const key = url.searchParams.get('key');
      const exp = url.searchParams.get('expires');
      const signature = url.searchParams.get('sig');
      if ([...url.searchParams.keys()].length !== 3 ||
          ['key', 'expires', 'sig'].some(param => url.searchParams.getAll(param).length !== 1) ||
          key !== expected.key || !exp || !/^\d+$/.test(exp) || Number(exp) * 1000 !== expires ||
          !signature || !/^[a-f0-9]{64}$/i.test(signature)) return fail();
    } else {
      if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com' || url.port ||
          !/^\/[a-z0-9_-]+\/(?:raw|image)\/authenticated\/s--[a-z0-9_-]+--\//i.test(url.pathname)) return fail();
      const path = decodeURIComponent(url.pathname);
      const identity = path.slice(path.indexOf('/authenticated/') + '/authenticated/'.length);
      if (!identity.endsWith('/' + expected.key) &&
          !['.pdf', '.jpg', '.jpeg', '.png', '.webp'].some(ext => identity.endsWith('/' + expected.key + ext))) return fail();
    }
    return url.href;
  } catch {
    return fail();
  }
}

export function validPrivateKycUpload(response: unknown, businessId: string, documentType: string): boolean {
  if (!record(response) || response.success !== true || !record(response.data)) return false;
  const data = response.data;
  if (data.documentType !== documentType || !record(data.metadataJson) || data.metadataJson.isPrivate !== true ||
      !text(data.uploadReceipt) || data.uploadReceipt.length > 8192 || /[\s\x00-\x1f]/.test(data.uploadReceipt) ||
      data.metadataJson.uploadReceipt !== data.uploadReceipt ||
      !['application/pdf','image/jpeg','image/png','image/webp'].includes(String(data.metadataJson.mimeType)) ||
      typeof data.metadataJson.fileSizeBytes !== 'number' || !Number.isSafeInteger(data.metadataJson.fileSizeBytes) ||
      data.metadataJson.fileSizeBytes <= 0 || data.metadataJson.fileSizeBytes > 10*1024*1024 ||
      !text(data.metadataJson.originalName)) return false;
  const storage = expectedStorageKey(data, businessId);
  return Boolean(storage && data.metadataJson.publicId === storage.key &&
    (storage.provider === 'local' ? data.metadataJson.provider === 'local_private' : data.metadataJson.provider === 'cloudinary'));
}

function verifiedDocumentRows(value: unknown, verificationId: string): boolean {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  for (const doc of value) {
    if (!record(doc) || !text(doc.id) || ids.has(doc.id) || !text(doc.documentType) || !text(doc.status) ||
        doc.verificationId !== verificationId || 'uploadReceipt' in doc ||
        (record(doc.metadataJson) && ['uploadReceipt','receiptId','version'].some(key => key in (doc.metadataJson as Record<string,unknown>)))) return false;
    ids.add(doc.id);
  }
  return true;
}

export function verifiedVendorKycRead(response: unknown, businessId: string, region?: string): boolean {
  if (!record(response) || response.success !== true || !record(response.data)) return false;
  const data = response.data;
  if (data.businessId !== businessId || (data.regionCode != null && data.regionCode !== region) ||
      !text(data.status) || !Array.isArray(data.requiredDocuments)) return false;
  const keys = new Set<string>();
  for (const req of data.requiredDocuments) {
    if (!record(req) || !text(req.key) || keys.has(req.key) || !text(req.label) || typeof req.isRequired !== 'boolean') return false;
    keys.add(req.key);
  }
  if (data.verificationRecord === null) return true;
  const verification = data.verificationRecord;
  return record(verification) && verification.businessId === businessId && text(verification.id) &&
    verifiedDocumentRows(verification.documents, verification.id);
}

export function verifiedAdminKycRows(response: unknown, businessId: string, page: number, limit: number): boolean {
  if (!record(response) || response.success !== true || !Array.isArray(response.data) || !record(response.pagination)) return false;
  const meta = response.pagination;
  if (meta.page !== page || meta.limit !== limit || typeof meta.total !== 'number' || !Number.isSafeInteger(meta.total) || meta.total < 0 ||
      (typeof meta.totalPages !== 'number' || ![Math.ceil(meta.total / limit), Math.max(1, Math.ceil(meta.total / limit))].includes(meta.totalPages)) ||
      response.data.length !== Math.min(limit, Math.max(0, meta.total - (page - 1) * limit))) return false;
  const ids = new Set<string>();
  const docIds = new Set<string>();
  return response.data.every(row => {
    if (!record(row) || !text(row.id) || ids.has(row.id) || row.businessId !== businessId ||
        !verifiedDocumentRows(row.documents, row.id)) return false;
    ids.add(row.id);
    for (const doc of row.documents as Record<string, unknown>[]) {
      if (docIds.has(String(doc.id))) return false;
      docIds.add(String(doc.id));
    }
    return true;
  });
}

export function exactKycSubmission(response: unknown, businessId: string): boolean {
  return record(response) && response.success === true && record(response.data) &&
    response.data.businessId === businessId && text(response.data.verificationId) &&
    String(response.data.status || '').toLowerCase() === 'under_review';
}
export function exactKycDocumentReview(response: unknown, documentId: string, verificationId: string, status: string): boolean {
  return record(response) && response.success === true && record(response.data) &&
    response.data.id === documentId && response.data.verificationId === verificationId &&
    String(response.data.status || '').toLowerCase() === status;
}

export function exactKycAuditReview(response: unknown, verificationId: string, businessId: string, status: string): boolean {
  return record(response) && response.success === true && record(response.data) &&
    response.data.id === verificationId && response.data.businessId === businessId &&
    String(response.data.status || '').toLowerCase() === status;
}
