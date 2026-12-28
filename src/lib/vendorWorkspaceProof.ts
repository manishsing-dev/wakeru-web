import type { SetupChecklistStep, VendorSetupChecklistSummary } from '../types/local.types';

type Row = Record<string, unknown>;
const record = (value: unknown): Row | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Row : null;
const nonblank = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(nonblank);
const STAGES = ['draft', 'submitted', 'under_review', 'changes_requested', 'approved', 'live', 'suspended', 'closed'];
const TONES = ['neutral', 'info', 'warning', 'success', 'danger'];

export function readWorkspaceEnvelope(raw: unknown, businessId: string, region: string): Row | null {
  const envelope = record(raw);
  const data = record(envelope?.data);
  if (envelope?.success !== true || !data || !/^[A-Za-z0-9_-]+$/.test(businessId)) return null;
  if ((data.businessId != null && data.businessId !== businessId) ||
      (data.id != null && data.id !== businessId) ||
      (data.regionCode != null && data.regionCode !== region)) return null;
  return data;
}

/** Metric receipts must explicitly identify the current business and region. */
export function readWorkspaceMetricEnvelope(raw: unknown, businessId: string, region: string): Row | null {
  const data = readWorkspaceEnvelope(raw, businessId, region);
  return data && (data.businessId === businessId || data.id === businessId) && data.regionCode === region ? data : null;
}

/** Every checkpoint route is constrained to the exact requested listing and known editor.
 * A malformed or stale response cannot imply review readiness or offer external navigation. */
export function verifiedLaunchChecklist(raw: unknown, businessId: string, region: string): VendorSetupChecklistSummary | null {
  const data = readWorkspaceEnvelope(raw, businessId, region);
  const lifecycle = record(data?.lifecycle);
  if (!data || data.businessId !== businessId || !nonblank(data.businessName) || !lifecycle ||
      !STAGES.includes(String(lifecycle.stage)) || !TONES.includes(String(lifecycle.tone)) ||
      !nonblank(lifecycle.label) || !nonblank(lifecycle.description) ||
      typeof lifecycle.isPubliclyVisible !== 'boolean' || typeof lifecycle.canSubmitForReview !== 'boolean' ||
      typeof lifecycle.isLiveOrApproved !== 'boolean' ||
      (lifecycle.isPubliclyVisible && (lifecycle.stage !== 'live' || !lifecycle.isLiveOrApproved)) ||
      (lifecycle.stage === 'live' && (!lifecycle.isPubliclyVisible || !lifecycle.isLiveOrApproved)) ||
      typeof data.allPrerequisitesReady !== 'boolean' || typeof data.canSubmitForReview !== 'boolean') return null;
  const base = `/vendor/businesses/${businessId}`;
  const allowedRoutes: Record<SetupChecklistStep['key'], readonly string[]> = {
    account_verified: ['/vendor/account#phone-otp'],
    business_profile: [base, `${base}/media`],
    documents: [`${base}/verification`],
    services: [`${base}/services?create=1`],
    payout_details: [`${base}/verification`, '/vendor/payouts'],
    submitted: [`${base}/preview`],
  };
  if (!Array.isArray(data.steps) || data.steps.length !== Object.keys(allowedRoutes).length) return null;
  const steps: SetupChecklistStep[] = [];
  const seen = new Set<string>();
  for (const value of data.steps) {
    const step = record(value);
    if (!step || !nonblank(step.key) || !Object.hasOwn(allowedRoutes, step.key) || seen.has(step.key) ||
        !nonblank(step.href) || !allowedRoutes[step.key as SetupChecklistStep['key']].includes(step.href) ||
        !nonblank(step.title) || !nonblank(step.description) || !nonblank(step.ctaLabel) ||
        !strings(step.missingItems) || typeof step.completed !== 'boolean' ||
        !['done', 'action_required', 'in_review', 'optional'].includes(String(step.status)) ||
        (step.status === 'done' && (!step.completed || step.missingItems.length > 0)) ||
        (step.status === 'action_required' && step.completed) ||
        (step.status === 'in_review' && (step.key !== 'submitted' || !step.completed))) return null;
    steps.push(step as unknown as SetupChecklistStep);
    seen.add(step.key);
  }
  const completed = steps.filter(step => step.completed).length;
  const prerequisites = steps.filter(step => step.key !== 'submitted').every(step => step.completed);
  if (data.completedCount !== completed || data.totalCount !== steps.length ||
      data.progressPercent !== Math.round(completed / steps.length * 100) ||
      data.allPrerequisitesReady !== prerequisites ||
      data.canSubmitForReview !== (prerequisites && lifecycle.canSubmitForReview)) return null;
  const next = steps.find(step => !step.completed) ?? null;
  if (next) {
    const nextValue = record(data.nextStep);
    if (!nextValue || nextValue.key !== next.key || nextValue.href !== next.href ||
        nextValue.ctaLabel !== next.ctaLabel || nextValue.completed !== false) return null;
  } else if (data.nextStep !== null) return null;
  return { ...data, steps, nextStep: next } as unknown as VendorSetupChecklistSummary;
}

export function workspaceCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
export function workspaceScore(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}

export function workspaceCompleteness(raw: unknown, businessId: string, region: string) {
  const data = readWorkspaceMetricEnvelope(raw, businessId, region);
  const score = workspaceScore(data?.score);
  return score !== null && strings(data?.missingFields) ? { score, missingFields: data.missingFields } : null;
}

export function workspaceFreshness(raw: unknown, businessId: string, region: string) {
  const data = readWorkspaceMetricEnvelope(raw, businessId, region);
  if (!data || typeof data.priceFresh !== 'boolean' || typeof data.availabilityFresh !== 'boolean' ||
      typeof data.verificationFresh !== 'boolean' || typeof data.needsUpdate !== 'boolean') return null;
  return { priceFresh: data.priceFresh, availabilityFresh: data.availabilityFresh,
    verificationFresh: data.verificationFresh, needsUpdate: data.needsUpdate };
}

const DRAFT_SETUP_ORDER: SetupChecklistStep['key'][] = [
  'account_verified', 'business_profile', 'services', 'documents', 'payout_details', 'submitted',
];
export function draftFirstChecklist(checklist: VendorSetupChecklistSummary) {
  const steps = [...checklist.steps].sort(
    (a, b) => DRAFT_SETUP_ORDER.indexOf(a.key) - DRAFT_SETUP_ORDER.indexOf(b.key),
  );
  const nextStep = checklist.lifecycle.stage === 'draft' || checklist.lifecycle.stage === 'changes_requested'
    ? steps.find(step => step.status === 'action_required') ?? checklist.nextStep
    : checklist.nextStep;
  return { steps, nextStep };
}
