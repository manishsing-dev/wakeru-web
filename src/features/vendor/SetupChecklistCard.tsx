'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import type { VendorSetupChecklistSummary } from '@/types/local.types';
import { draftFirstChecklist } from '@/lib/vendorWorkspaceProof';
import { lifecycleToneToBadgeVariant } from './statusModel';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { Typography } from '@/design-system/components/Typography';

interface SetupChecklistCardProps {
  checklist: VendorSetupChecklistSummary;
  compact?: boolean;
}

export function SetupChecklistCard({ checklist, compact = false }: SetupChecklistCardProps) {
  const router = useRouter();
  const {
    completedCount,
    totalCount,
    progressPercent,
    lifecycle,
  } = checklist;
  // This viewing order does not change any server-side review requirement.
  const { steps, nextStep } = draftFirstChecklist(checklist);
  const base = `/vendor/businesses/${checklist.businessId}`;
  const profile = steps.find(step => step.key === 'business_profile');
  const profileActions = [
    { requirement: 'Map pin coordinates', label: 'Set map pin', href: `${base}#map-pin` },
    { requirement: 'At least 1 venue photo', label: 'Upload venue photo', href: `${base}/media` },
  ].filter(action => profile?.missingItems.includes(action.requirement));
  const nextAction = nextStep?.key === 'business_profile' ? profileActions[0] : undefined;

  return (
    <Card className="vendor-checklist-card" variant="outlined" padding="md">
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Typography variant="h3" weight="bold" color="textPrimary">
                Listing setup checklist
              </Typography>
              <Badge variant={lifecycleToneToBadgeVariant(lifecycle.tone)} size="sm">
                {lifecycle.label}
              </Badge>
              <Badge className="vendor-checklist-progress-badge" variant="neutral" size="sm">
                {completedCount} of {totalCount} checkpoints recorded
              </Badge>
            </div>
            <Typography variant="caption" color="textSecondary">
              {checklist.businessName} · {lifecycle.stage === 'under_review' || lifecycle.stage === 'submitted' ? 'Verification submitted; waiting for review.' : lifecycle.description}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Prepare the draft first. Review, publication and booking eligibility are separate checks.
            </Typography>
          </div>

          {nextStep ? (
            <Button
              size="sm"
              variant="primary"
              onClick={() => router.push(nextAction?.href ?? nextStep.href)}
            >
              {nextAction?.label ?? nextStep.ctaLabel}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={() => router.push(`/vendor/businesses/${checklist.businessId}/preview`)}
            >
              Preview Listing
            </Button>
          )}
        </div>
        {profileActions.length > 0 ? (
          <div className="flex flex-wrap gap-2" aria-label="Business profile requirements" role="group">
            {profileActions.map(action => (
              <Button key={action.href} size="sm" variant="outline" onClick={() => router.push(action.href)}>
                {action.label}
              </Button>
            ))}
          </div>
        ) : null}

        <div
          className="vendor-checklist-progress"
          role="progressbar"
          aria-label="Listing setup checkpoints recorded (not approval)"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          {steps.map((step) => (
            <span
              key={step.key}
              className={step.completed && step.status !== 'in_review' ? 'is-complete' : ''}
              aria-hidden="true"
            />
          ))}
        </div>

        <div className={compact ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5' : 'grid grid-cols-1 md:grid-cols-2 gap-3'}>
          {steps.map((step) => {
            const isNext = nextStep?.key === step.key;
            const needsAction = step.status === 'action_required';
            const checkpointRecorded = step.completed && step.status !== 'in_review';
            const profileAction = step.key === 'business_profile' ? profileActions[0] : undefined;
            return (
              <button
                key={step.key}
                type="button"
                onClick={() => router.push(profileAction?.href ?? step.href)}
                className={`vendor-checklist-step text-left rounded-xl border p-3 transition-colors hover:bg-surface-muted flex items-start justify-between gap-2.5 ${
                  checkpointRecorded ? 'is-complete' : needsAction ? 'needs-action' : 'is-pending'
                }`}
                style={{
                  borderColor: isNext
                    ? 'var(--token-semantic-colors-feedback-warning-border)'
                    : 'var(--token-semantic-colors-border-light)',
                }}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                    style={{
                      backgroundColor: checkpointRecorded
                        ? 'var(--token-semantic-colors-feedback-success-background)'
                        : needsAction
                          ? 'var(--token-semantic-colors-feedback-warning-background)'
                          : 'var(--token-semantic-colors-surface-sunken)',
                      color: checkpointRecorded
                        ? 'var(--token-semantic-colors-status-success-text)'
                        : needsAction
                          ? 'var(--token-semantic-colors-feedback-warning-text)'
                          : 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    {checkpointRecorded ? (
                      <AppIcon name="check" size={14} />
                    ) : needsAction ? (
                      <AppIcon name="alert-circle" size={14} />
                    ) : (
                      <AppIcon name="lock" size={13} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-primary break-words">{step.title}</p>
                    <p className="mt-0.5 text-[11px] text-secondary break-words">
                      {step.missingItems.length > 0
                        ? `Missing: ${step.missingItems.join(', ')}`
                        : step.status === 'in_review' ? 'Submitted · awaiting review' : step.description}
                    </p>
                  </div>
                </div>
                {needsAction ? (
                  <span className="vendor-checklist-step-action">{profileAction?.label ?? step.ctaLabel}</span>
                ) : (
                  <AppIcon name="chevron-right" size={14} color="var(--token-semantic-colors-text-tertiary)" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
