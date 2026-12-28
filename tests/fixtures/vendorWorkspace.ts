import type { SetupChecklistStep, VendorSetupChecklistSummary, CanonicalBusinessLifecycle } from '../../src/types/local.types';

/** Mirrors the six server checkpoints and exact editor links. Synthetic fixtures only. */
export function workspaceChecklist(
  businessId = 'biz_qa',
  businessName = 'Fixture Hotel',
  options: {
    stage?: CanonicalBusinessLifecycle;
    missingProfile?: string[];
    missingDocs?: boolean;
    missingServices?: boolean;
    blockedPayment?: boolean;
    missingContact?: boolean;
  } = {},
): VendorSetupChecklistSummary {
  const stage = options.stage ?? 'draft';
  const submitting = stage === 'under_review' || stage === 'submitted';
  const approved = stage === 'approved' || stage === 'live';
  const canReview = ['draft', 'changes_requested', 'suspended'].includes(stage);
  const base = `/vendor/businesses/${businessId}`;
  const profile = options.missingProfile ?? [];
  const step = (key: SetupChecklistStep['key'], title: string, href: string, ctaLabel: string, missingItems: string[]): SetupChecklistStep => ({
    key, title, description: title, href, ctaLabel, missingItems,
    status: missingItems.length ? 'action_required' : 'done', completed: missingItems.length === 0,
  });
  const steps = [
    step('account_verified', 'Contact', '/vendor/account#phone-otp', 'Verify contact', options.missingContact ? ['Contact'] : []),
    step('business_profile', 'Business Profile & Photos', base, 'Complete Profile', profile),
    step('documents', 'Verification Documents (KYC)', `${base}/verification`, 'Upload KYC Docs', options.missingDocs ? ['Identity proof'] : []),
    step('services', 'Service Setup', `${base}/services?create=1`, 'Add Service', options.missingServices ? ['Add at least 1 service'] : []),
    step('payout_details', 'Payment requirements', options.blockedPayment ? `${base}/verification` : '/vendor/payouts',
      options.blockedPayment ? 'Select Payment Mode' : 'View Payout Account', options.blockedPayment ? ['Choose payment mode'] : []),
  ];
  const allPrerequisitesReady = steps.every(checkpoint => checkpoint.completed);
  steps.push({
    key: 'submitted', title: submitting ? 'Under Admin Review' : 'Preview & Submit Listing',
    description: 'Submission is separate from approval', href: `${base}/preview`, ctaLabel: 'Preview Listing',
    status: submitting ? 'in_review' : approved ? 'done' : 'action_required',
    completed: submitting || approved, missingItems: submitting || approved || allPrerequisitesReady ? [] : ['Complete steps above first'],
  });
  const completedCount = steps.filter(checkpoint => checkpoint.completed).length;
  return {
    businessId, businessName,
    lifecycle: {
      stage, label: stage === 'draft' ? 'Draft' : stage === 'approved' ? 'Approved (Paused)' : stage === 'live' ? 'Live' : submitting ? 'Under Review' : stage,
      description: 'Current listing status', tone: approved ? 'success' : 'neutral',
      isPubliclyVisible: stage === 'live', canSubmitForReview: canReview, isLiveOrApproved: approved,
    },
    steps, completedCount, totalCount: 6, progressPercent: Math.round(completedCount / 6 * 100),
    allPrerequisitesReady, canSubmitForReview: canReview && allPrerequisitesReady,
    nextStep: steps.find(checkpoint => !checkpoint.completed) ?? null,
  };
}
