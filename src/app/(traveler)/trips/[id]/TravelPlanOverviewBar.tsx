'use client';

import React, { useId, useMemo, useState } from 'react';
import {
  useActivateTrip,
  useBudgetAnalysis,
  useCompleteTrip,
  usePlanSummary,
  usePlanningProgress,
  useUpdateBudget,
  useUpdatePlanSection,
  useUpdateTravelPlan,
  useValidateActivation,
} from '@/hooks/useTravelPlan';
import { formatCurrency } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { IBudgetOverview, ITravelPlan } from '@/types/travelPlan.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';

interface TravelPlanOverviewBarProps {
  tripId: string;
  tripStatus?: string;
  baseCurrency: string;
  plan: ITravelPlan;
  canEdit: boolean;
}

type BudgetCategoryKey = keyof Pick<
  IBudgetOverview,
  | 'flights'
  | 'accommodation'
  | 'transport'
  | 'food'
  | 'activities'
  | 'shopping'
  | 'miscellaneous'
>;

const TRAVEL_STYLES: Array<{
  value: NonNullable<ITravelPlan['travelStyle']>;
  label: string;
}> = [
  { value: 'budget', label: 'Budget' },
  { value: 'comfort', label: 'Comfort' },
  { value: 'luxury', label: 'Luxury' },
  { value: 'backpacking', label: 'Backpacking' },
  { value: 'business', label: 'Business' },
];

const BUDGET_CATEGORY_FIELDS: Array<{
  key: BudgetCategoryKey;
  label: string;
}> = [
  { key: 'flights', label: 'Flights' },
  { key: 'accommodation', label: 'Accommodation' },
  { key: 'transport', label: 'Local Transport' },
  { key: 'food', label: 'Food & Dining' },
  { key: 'activities', label: 'Activities' },
  { key: 'shopping', label: 'Shopping' },
  { key: 'miscellaneous', label: 'Miscellaneous' },
];

const TOKEN_SELECT_STYLE: React.CSSProperties = {
  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
  borderRadius: 'var(--token-semantic-radii-control)',
  borderColor: 'var(--token-component-colors-input-border)',
  backgroundColor: 'var(--token-component-colors-input-background)',
  color: 'var(--token-component-colors-input-text)',
  fontSize: 'var(--token-semantic-typography-body-size)',
  outlineColor: 'var(--token-component-colors-input-focus)',
};

const TOKEN_TEXTAREA_STYLE: React.CSSProperties = {
  borderRadius: 'var(--token-semantic-radii-control)',
  borderColor: 'var(--token-component-colors-input-border)',
  backgroundColor: 'var(--token-component-colors-input-background)',
  color: 'var(--token-component-colors-input-text)',
  fontSize: 'var(--token-semantic-typography-body-size)',
  outlineColor: 'var(--token-component-colors-input-focus)',
};

const NUMERIC_STYLE: React.CSSProperties = {
  fontFamily: 'var(--token-semantic-typography-numeric-family)',
  fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
};

function parseNonNegative(val: string): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function TravelPlanOverviewBar({
  tripId,
  tripStatus,
  baseCurrency,
  plan,
  canEdit,
}: TravelPlanOverviewBarProps) {
  const travelStyleId = useId();
  const sharedNotesId = useId();

  const { data: budgetAnalysis } = useBudgetAnalysis(tripId);
  const { data: planningProgress } = usePlanningProgress(tripId);
  const { data: planSummary } = usePlanSummary(tripId);
  const { data: activationValidation } = useValidateActivation(tripId);

  const updatePlanMutation = useUpdateTravelPlan(tripId);
  const updateSectionMutation = useUpdatePlanSection(tripId);
  const updateBudgetMutation = useUpdateBudget(tripId);
  const activateTripMutation = useActivateTrip(tripId);
  const completeTripMutation = useCompleteTrip(tripId);

  const [overviewModalOpen, setOverviewModalOpen] = useState(false);
  const [purpose, setPurpose] = useState(plan.purpose ?? '');
  const [travelStyle, setTravelStyle] = useState<
    NonNullable<ITravelPlan['travelStyle']>
  >(plan.travelStyle ?? 'comfort');
  const [groupSize, setGroupSize] = useState(String(plan.groupSize ?? 1));
  const [goalsText, setGoalsText] = useState((plan.travelGoals ?? []).join(', '));
  const [notes, setNotes] = useState(plan.notes ?? '');

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState({
    total: String(plan.budgetOverview?.total ?? 0),
    currency: plan.budgetOverview?.currency ?? baseCurrency,
    flights: String(plan.budgetOverview?.flights ?? 0),
    accommodation: String(plan.budgetOverview?.accommodation ?? 0),
    transport: String(plan.budgetOverview?.transport ?? 0),
    food: String(plan.budgetOverview?.food ?? 0),
    activities: String(plan.budgetOverview?.activities ?? 0),
    shopping: String(plan.budgetOverview?.shopping ?? 0),
    miscellaneous: String(plan.budgetOverview?.miscellaneous ?? 0),
  });

  const draftCategorySum = useMemo(
    () =>
      BUDGET_CATEGORY_FIELDS.reduce(
        (sum, field) => sum + parseNonNegative(budgetDraft[field.key]),
        0,
      ),
    [budgetDraft],
  );
  const draftTotalNum = parseNonNegative(budgetDraft.total);
  const draftCurrency = (budgetDraft.currency || baseCurrency)
    .trim()
    .toUpperCase()
    .slice(0, 3);

  const openOverviewModal = () => {
    setPurpose(plan.purpose ?? '');
    setTravelStyle(plan.travelStyle ?? 'comfort');
    setGroupSize(String(plan.groupSize ?? 1));
    setGoalsText((plan.travelGoals ?? []).join(', '));
    setNotes(plan.notes ?? '');
    setOverviewModalOpen(true);
  };

  const openBudgetModal = () => {
    setBudgetDraft({
      total: String(plan.budgetOverview?.total ?? 0),
      currency: plan.budgetOverview?.currency ?? baseCurrency,
      flights: String(plan.budgetOverview?.flights ?? 0),
      accommodation: String(plan.budgetOverview?.accommodation ?? 0),
      transport: String(plan.budgetOverview?.transport ?? 0),
      food: String(plan.budgetOverview?.food ?? 0),
      activities: String(plan.budgetOverview?.activities ?? 0),
      shopping: String(plan.budgetOverview?.shopping ?? 0),
      miscellaneous: String(plan.budgetOverview?.miscellaneous ?? 0),
    });
    setBudgetModalOpen(true);
  };

  const handleSaveOverview = async (event: React.FormEvent) => {
    event.preventDefault();
    if (updatePlanMutation.isPending || updateSectionMutation.isPending) return;

    const parsedGroupSize = Math.max(1, Number.parseInt(groupSize, 10) || 1);
    const parsedGoals = goalsText
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    try {
      await updatePlanMutation.mutateAsync({
        purpose: purpose.trim(),
        travelStyle,
        groupSize: parsedGroupSize,
        travelGoals: parsedGoals,
      });
      if (notes.trim() !== (plan.notes ?? '').trim()) {
        await updateSectionMutation.mutateAsync({
          section: 'notes',
          data: { notes: notes.trim() },
        });
      }
      setOverviewModalOpen(false);
      showToast.success('Plan overview saved', 'Trip planning preferences updated.');
    } catch (err) {
      showToast.fromError(err, 'Could not update travel plan');
    }
  };

  const handleSaveBudget = async (event: React.FormEvent) => {
    event.preventDefault();
    if (updateBudgetMutation.isPending) return;

    const flights = parseNonNegative(budgetDraft.flights);
    const accommodation = parseNonNegative(budgetDraft.accommodation);
    const transport = parseNonNegative(budgetDraft.transport);
    const food = parseNonNegative(budgetDraft.food);
    const activities = parseNonNegative(budgetDraft.activities);
    const shopping = parseNonNegative(budgetDraft.shopping);
    const miscellaneous = parseNonNegative(budgetDraft.miscellaneous);
    const categorySum =
      flights + accommodation + transport + food + activities + shopping + miscellaneous;
    const total = parseNonNegative(budgetDraft.total) || categorySum;

    try {
      await updateBudgetMutation.mutateAsync({
        total,
        currency: draftCurrency || baseCurrency,
        flights,
        accommodation,
        transport,
        food,
        activities,
        shopping,
        miscellaneous,
      });
      setBudgetModalOpen(false);
      showToast.success('Budget updated', 'Trip budget allocation saved.');
    } catch (err) {
      showToast.fromError(err, 'Could not update budget');
    }
  };

  const handleActivateTrip = () => {
    showConfirmDialog({
      title: 'Activate trip',
      message:
        activationValidation?.warnings?.length
          ? `Ready to go active. Note: ${activationValidation.warnings.join('; ')}.`
          : 'Mark this trip as active and move into active trip mode?',
      confirmLabel: 'Activate Trip',
      onConfirm: () => {
        void activateTripMutation
          .mutateAsync()
          .then(() => {
            showToast.success('Trip activated', 'Have a great journey!');
          })
          .catch((err) => {
            showToast.fromError(err, 'Could not activate trip');
          });
      },
    });
  };

  const handleCompleteTrip = () => {
    showConfirmDialog({
      title: 'Complete trip',
      message:
        'Mark this trip as completed? You can still review expenses and settlements.',
      confirmLabel: 'Complete Trip',
      onConfirm: () => {
        void completeTripMutation
          .mutateAsync()
          .then(() => {
            showToast.success('Trip completed', 'Trip summary finalized.');
          })
          .catch((err) => {
            showToast.fromError(err, 'Could not complete trip');
          });
      },
    });
  };

  const effectiveStatus = (
    planningProgress?.tripStatus ||
    tripStatus ||
    plan.tripStatus ||
    'planning'
  ).toLowerCase();

  const overallProgress = Math.min(
    Math.max(
      planningProgress?.progress?.overall ??
        planningProgress?.overall ??
        planSummary?.plan?.progress ??
        plan.planningProgress?.overall ??
        0,
      0,
    ),
    100,
  );

  const analysisOverview = budgetAnalysis?.overview;
  const displayCurrency =
    analysisOverview?.currency || plan.budgetOverview?.currency || baseCurrency;
  const totalBudget = analysisOverview?.totalBudget ?? plan.budgetOverview?.total ?? 0;
  const totalSpent = analysisOverview?.totalSpent ?? plan.budgetOverview?.spent ?? 0;
  const utilization = Math.min(
    Math.max(analysisOverview?.utilizationPercentage ?? 0, 0),
    100,
  );
  const remainingBudget =
    analysisOverview?.remaining ?? Math.max(totalBudget - totalSpent, 0);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {/* 1. Plan Overview Card */}
        <Card
          variant="outlined"
          padding="sm"
          pattern="header"
          patternDensity="minimal"
          className="flex min-w-0 flex-col justify-between gap-2.5"
        >
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="grid h-8 w-8 shrink-0 place-items-center border"
                  style={{
                    borderRadius: 'var(--token-semantic-radii-control)',
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor:
                      'var(--token-semantic-colors-interaction-primary-soft)',
                    color:
                      'var(--token-semantic-colors-interaction-primary-default)',
                  }}
                >
                  <AppIcon name="compass" size={16} />
                </span>
                <div className="min-w-0">
                  <Typography
                    variant="subtitle"
                    weight="bold"
                    color="textPrimary"
                    truncate
                  >
                    Plan Overview
                  </Typography>
                  <Typography
                    variant="caption"
                    color="textSecondary"
                    truncate
                  >
                    Style, purpose, group size &amp; shared goals
                  </Typography>
                </div>
              </div>

              {canEdit ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={openOverviewModal}
                  leftIcon={<AppIcon name="pencil" size={13} />}
                >
                  Edit
                </Button>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-1.5">
              <Badge
                variant="info"
                size="sm"
                label={`Style: ${plan.travelStyle || 'comfort'}`}
              />
              <Badge
                variant="neutral"
                size="sm"
                label={`Group: ${plan.groupSize ?? 1}`}
              />
              {typeof planningProgress?.daysUntilTrip === 'number' ? (
                <Badge
                  variant={planningProgress.daysUntilTrip >= 0 ? 'success' : 'neutral'}
                  size="sm"
                  label={
                    planningProgress.daysUntilTrip >= 0
                      ? `${planningProgress.daysUntilTrip}d left`
                      : 'In progress / past'
                  }
                />
              ) : null}
            </div>

            {plan.purpose ? (
              <p
                className="text-sm font-medium leading-snug"
                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
              >
                {plan.purpose}
              </p>
            ) : (
              <p
                className="text-xs"
                style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
              >
                No trip purpose recorded yet.
              </p>
            )}

            {(plan.travelGoals ?? []).length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {(plan.travelGoals ?? []).map((goal) => (
                  <span
                    key={goal}
                    className="rounded-full border px-2.5 py-0.5 text-xs font-medium"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      color: 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    #{goal}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          {plan.notes ? (
            <div
              className="border p-2.5 text-xs leading-relaxed"
              style={{
                borderRadius: 'var(--token-semantic-radii-control)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                color: 'var(--token-semantic-colors-text-secondary)',
              }}
            >
              {plan.notes}
            </div>
          ) : null}
        </Card>

        {/* 2. Plan Budget Card */}
        <Card
          variant="outlined"
          padding="sm"
          className="flex min-w-0 flex-col justify-between gap-2.5"
        >
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="grid h-8 w-8 shrink-0 place-items-center border"
                  style={{
                    borderRadius: 'var(--token-semantic-radii-control)',
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    color:
                      'var(--token-semantic-colors-interaction-primary-default)',
                  }}
                >
                  <AppIcon name="wallet" size={16} />
                </span>
                <div className="min-w-0">
                  <Typography
                    variant="subtitle"
                    weight="bold"
                    color="textPrimary"
                    truncate
                  >
                    Plan Budget
                  </Typography>
                  <Typography
                    variant="caption"
                    color="textSecondary"
                    className="tabular-nums"
                    truncate
                    style={NUMERIC_STYLE}
                  >
                    {formatCurrency(totalSpent, displayCurrency)} of{' '}
                    {formatCurrency(totalBudget, displayCurrency)}
                  </Typography>
                </div>
              </div>

              {canEdit ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={openBudgetModal}
                  leftIcon={<AppIcon name="sliders" size={13} />}
                >
                  Allocate
                </Button>
              ) : null}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                  Utilization
                </span>
                <span
                  className="font-bold tabular-nums"
                  style={{
                    ...NUMERIC_STYLE,
                    color:
                      utilization >= 90
                        ? 'var(--token-semantic-colors-feedback-error-text)'
                        : 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  {Math.round(utilization)}%
                </span>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                }}
                role="progressbar"
                aria-label="Budget utilization"
                aria-valuenow={utilization}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${utilization}%`,
                    backgroundColor:
                      utilization >= 90
                        ? 'var(--token-semantic-colors-feedback-danger)'
                        : 'var(--token-semantic-colors-interaction-primary-default)',
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div
                className="border p-2.5"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                }}
              >
                <span
                  className="block"
                  style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                >
                  Estimated
                </span>
                <p
                  className="mt-0.5 truncate font-bold tabular-nums"
                  style={{
                    ...NUMERIC_STYLE,
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  {formatCurrency(
                    analysisOverview?.totalEstimated ?? 0,
                    displayCurrency,
                  )}
                </p>
              </div>
              <div
                className="border p-2.5"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                }}
              >
                <span
                  className="block"
                  style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                >
                  Remaining
                </span>
                <p
                  className="mt-0.5 truncate font-bold tabular-nums"
                  style={{
                    ...NUMERIC_STYLE,
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  {formatCurrency(remainingBudget, displayCurrency)}
                </p>
              </div>
            </div>
          </div>

          {(budgetAnalysis?.alerts ?? []).length > 0 ? (
            <div className="space-y-1.5">
              {(budgetAnalysis?.alerts ?? []).slice(0, 2).map((alert, idx) => {
                const isCritical = alert.type === 'critical';
                return (
                  <div
                    key={`${alert.type}-${idx}`}
                    className="flex items-start gap-2 border px-2.5 py-1.5 text-xs font-medium"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: isCritical
                        ? 'var(--token-semantic-colors-feedback-error-border)'
                        : 'var(--token-semantic-colors-feedback-warning-border)',
                      backgroundColor: isCritical
                        ? 'var(--token-semantic-colors-feedback-error-background)'
                        : 'var(--token-semantic-colors-feedback-warning-background)',
                      color: isCritical
                        ? 'var(--token-semantic-colors-feedback-error-text)'
                        : 'var(--token-semantic-colors-feedback-warning-text)',
                    }}
                  >
                    <AppIcon
                      name="alert-triangle"
                      size={14}
                      className="mt-0.5 shrink-0"
                    />
                    <span>{alert.message}</span>
                  </div>
                );
              })}
            </div>
          ) : null}
        </Card>

        {/* 3. Readiness & Lifecycle Card */}
        <Card
          variant="outlined"
          padding="sm"
          className="flex min-w-0 flex-col justify-between gap-2.5 md:col-span-2 lg:col-span-1"
        >
          <div className="space-y-2.5">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <Typography variant="subtitle" weight="bold" color="textPrimary" truncate>
                Readiness
              </Typography>
              <Badge
                variant={
                  effectiveStatus === 'active'
                    ? 'success'
                    : effectiveStatus === 'completed'
                      ? 'info'
                      : 'warning'
                }
                size="sm"
                className="shrink-0 capitalize"
                label={effectiveStatus}
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                  Overall progress
                </span>
                <span
                  className="font-bold tabular-nums"
                  style={{
                    ...NUMERIC_STYLE,
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  {Math.round(overallProgress)}%
                </span>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                }}
              >
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${overallProgress}%`,
                    backgroundColor: 'var(--token-semantic-colors-feedback-success)',
                  }}
                />
              </div>
            </div>

            {activationValidation ? (
              <div className="space-y-1.5 text-xs">
                {activationValidation.issues.map((issue) => (
                  <div
                    key={issue}
                    className="flex items-start gap-1.5 font-medium"
                    style={{
                      color: 'var(--token-semantic-colors-feedback-error-text)',
                    }}
                  >
                    <AppIcon
                      name="circle-alert"
                      size={13}
                      className="mt-0.5 shrink-0"
                    />
                    <span>{issue}</span>
                  </div>
                ))}
                {activationValidation.warnings.slice(0, 2).map((warning) => (
                  <div
                    key={warning}
                    className="flex items-start gap-1.5"
                    style={{
                      color: 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    <AppIcon
                      name="info"
                      size={13}
                      className="mt-0.5 shrink-0"
                    />
                    <span>{warning}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          {canEdit ? (
            <div className="flex flex-wrap gap-2 border-t pt-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              {effectiveStatus === 'planning' ? (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={
                    activationValidation ? !activationValidation.ready : false
                  }
                  isLoading={activateTripMutation.isPending}
                  onClick={handleActivateTrip}
                  leftIcon={<AppIcon name="zap" size={14} />}
                >
                  Activate Trip
                </Button>
              ) : null}
              {effectiveStatus === 'active' ? (
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={completeTripMutation.isPending}
                  onClick={handleCompleteTrip}
                  leftIcon={<AppIcon name="check" size={14} />}
                >
                  Complete Trip
                </Button>
              ) : null}
            </div>
          ) : null}
        </Card>
      </div>

      {/* Edit Overview Modal */}
      <Modal
        isOpen={overviewModalOpen}
        onClose={() => setOverviewModalOpen(false)}
        title="Edit travel plan overview"
        description="Update trip style, purpose, group size, and planning notes."
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setOverviewModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="plan-overview-form"
              variant="primary"
              size="sm"
              isLoading={
                updatePlanMutation.isPending || updateSectionMutation.isPending
              }
            >
              Save overview
            </Button>
          </div>
        }
      >
        <form
          id="plan-overview-form"
          onSubmit={(e) => void handleSaveOverview(e)}
          className="space-y-3"
        >
          <Input
            label="Trip purpose"
            placeholder="e.g. Friends autumn roadtrip"
            value={purpose}
            onChangeText={setPurpose}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label
              htmlFor={travelStyleId}
              className="flex flex-col gap-1.5 text-xs font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              Travel style
              <select
                id={travelStyleId}
                value={travelStyle}
                onChange={(e) =>
                  setTravelStyle(
                    e.target.value as NonNullable<ITravelPlan['travelStyle']>,
                  )
                }
                className="w-full border px-3 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                style={TOKEN_SELECT_STYLE}
              >
                {TRAVEL_STYLES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <Input
              label="Group size"
              type="number"
              min={1}
              value={groupSize}
              onChangeText={setGroupSize}
              required
            />
          </div>
          <Input
            label="Travel goals (comma separated)"
            placeholder="e.g. Food tour, National parks, Sunset photography"
            value={goalsText}
            onChangeText={setGoalsText}
          />
          <label
            htmlFor={sharedNotesId}
            className="flex flex-col gap-1.5 text-xs font-semibold"
            style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
          >
            Shared planning notes
            <textarea
              id={sharedNotesId}
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Important reminders for the group..."
              className="w-full border px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2"
              style={TOKEN_TEXTAREA_STYLE}
            />
          </label>
        </form>
      </Modal>

      {/* Edit Budget Modal */}
      <Modal
        isOpen={budgetModalOpen}
        onClose={() => setBudgetModalOpen(false)}
        title="Plan budget allocation"
        description="Set overall budget and estimated category breakdown."
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBudgetModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="plan-budget-form"
              variant="primary"
              size="sm"
              isLoading={updateBudgetMutation.isPending}
            >
              Save budget
            </Button>
          </div>
        }
      >
        <form
          id="plan-budget-form"
          onSubmit={(e) => void handleSaveBudget(e)}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Total budget"
              type="number"
              min={0}
              step="0.01"
              value={budgetDraft.total}
              onChangeText={(value) =>
                setBudgetDraft((prev) => ({ ...prev, total: value }))
              }
            />
            <Input
              label="Currency (3-letter code)"
              maxLength={3}
              value={budgetDraft.currency}
              onChangeText={(value) =>
                setBudgetDraft((prev) => ({
                  ...prev,
                  currency: value.toUpperCase(),
                }))
              }
            />
          </div>

          {/* Live Category Sum vs Total Hint */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 border px-3 py-2 text-xs tabular-nums"
            style={{
              ...NUMERIC_STYLE,
              borderRadius: 'var(--token-semantic-radii-control)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              color: 'var(--token-semantic-colors-text-secondary)',
            }}
          >
            <span>
              Category sum:{' '}
              <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                {formatCurrency(draftCategorySum, draftCurrency || baseCurrency)}
              </strong>
            </span>
            {draftTotalNum > 0 &&
            Math.abs(draftCategorySum - draftTotalNum) > 0.01 ? (
              <button
                type="button"
                onClick={() =>
                  setBudgetDraft((prev) => ({
                    ...prev,
                    total: String(draftCategorySum),
                  }))
                }
                className="cursor-pointer font-semibold hover:underline"
                style={{ color: 'var(--token-semantic-colors-text-link)' }}
              >
                Match total ({formatCurrency(draftCategorySum, draftCurrency || baseCurrency)})
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {BUDGET_CATEGORY_FIELDS.map((field) => (
              <Input
                key={field.key}
                label={field.label}
                type="number"
                min={0}
                step="0.01"
                value={budgetDraft[field.key]}
                onChangeText={(value) =>
                  setBudgetDraft((prev) => ({ ...prev, [field.key]: value }))
                }
              />
            ))}
          </div>
        </form>
      </Modal>
    </div>
  );
}// 'use client';

// import React, { useState } from 'react';
// import {
//   useActivateTrip,
//   useBudgetAnalysis,
//   useCompleteTrip,
//   usePlanSummary,
//   usePlanningProgress,
//   useUpdateBudget,
//   useUpdatePlanSection,
//   useUpdateTravelPlan,
//   useValidateActivation,
// } from '@/hooks/useTravelPlan';
// import { formatCurrency } from '@/lib/formatters';
// import { showConfirmDialog } from '@/stores/dialog.store';
// import { showToast } from '@/stores/toast.store';
// import type { IBudgetOverview, ITravelPlan } from '@/types/travelPlan.types';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { GlassCard } from '@/design-system/components/GlassCard';
// import { Input } from '@/design-system/components/Input';
// import { Modal } from '@/design-system/components/Modal';
// import { Typography } from '@/design-system/components/Typography';

// interface TravelPlanOverviewBarProps {
//   tripId: string;
//   tripStatus?: string;
//   baseCurrency: string;
//   plan: ITravelPlan;
//   canEdit: boolean;
// }

// const TRAVEL_STYLES: Array<{
//   value: NonNullable<ITravelPlan['travelStyle']>;
//   label: string;
// }> = [
//   { value: 'budget', label: 'Budget' },
//   { value: 'comfort', label: 'Comfort' },
//   { value: 'luxury', label: 'Luxury' },
//   { value: 'backpacking', label: 'Backpacking' },
//   { value: 'business', label: 'Business' },
// ];

// const BUDGET_CATEGORY_FIELDS: Array<{
//   key: keyof Pick<
//     IBudgetOverview,
//     'flights' | 'accommodation' | 'transport' | 'food' | 'activities' | 'shopping' | 'miscellaneous'
//   >;
//   label: string;
// }> = [
//   { key: 'flights', label: 'Flights' },
//   { key: 'accommodation', label: 'Accommodation' },
//   { key: 'transport', label: 'Local Transport' },
//   { key: 'food', label: 'Food & Dining' },
//   { key: 'activities', label: 'Activities' },
//   { key: 'shopping', label: 'Shopping' },
//   { key: 'miscellaneous', label: 'Miscellaneous' },
// ];

// export function TravelPlanOverviewBar({
//   tripId,
//   tripStatus,
//   baseCurrency,
//   plan,
//   canEdit,
// }: TravelPlanOverviewBarProps) {
//   const { data: budgetAnalysis } = useBudgetAnalysis(tripId);
//   const { data: planningProgress } = usePlanningProgress(tripId);
//   const { data: planSummary } = usePlanSummary(tripId);
//   const { data: activationValidation } = useValidateActivation(tripId);

//   const updatePlanMutation = useUpdateTravelPlan(tripId);
//   const updateSectionMutation = useUpdatePlanSection(tripId);
//   const updateBudgetMutation = useUpdateBudget(tripId);
//   const activateTripMutation = useActivateTrip(tripId);
//   const completeTripMutation = useCompleteTrip(tripId);

//   const [overviewModalOpen, setOverviewModalOpen] = useState(false);
//   const [purpose, setPurpose] = useState(plan.purpose ?? '');
//   const [travelStyle, setTravelStyle] = useState<
//     NonNullable<ITravelPlan['travelStyle']>
//   >(plan.travelStyle ?? 'comfort');
//   const [groupSize, setGroupSize] = useState(String(plan.groupSize ?? 1));
//   const [goalsText, setGoalsText] = useState((plan.travelGoals ?? []).join(', '));
//   const [notes, setNotes] = useState(plan.notes ?? '');

//   const [budgetModalOpen, setBudgetModalOpen] = useState(false);
//   const [budgetDraft, setBudgetDraft] = useState({
//     total: String(plan.budgetOverview?.total ?? 0),
//     currency: plan.budgetOverview?.currency ?? baseCurrency,
//     flights: String(plan.budgetOverview?.flights ?? 0),
//     accommodation: String(plan.budgetOverview?.accommodation ?? 0),
//     transport: String(plan.budgetOverview?.transport ?? 0),
//     food: String(plan.budgetOverview?.food ?? 0),
//     activities: String(plan.budgetOverview?.activities ?? 0),
//     shopping: String(plan.budgetOverview?.shopping ?? 0),
//     miscellaneous: String(plan.budgetOverview?.miscellaneous ?? 0),
//   });

//   const openOverviewModal = () => {
//     setPurpose(plan.purpose ?? '');
//     setTravelStyle(plan.travelStyle ?? 'comfort');
//     setGroupSize(String(plan.groupSize ?? 1));
//     setGoalsText((plan.travelGoals ?? []).join(', '));
//     setNotes(plan.notes ?? '');
//     setOverviewModalOpen(true);
//   };

//   const openBudgetModal = () => {
//     setBudgetDraft({
//       total: String(plan.budgetOverview?.total ?? 0),
//       currency: plan.budgetOverview?.currency ?? baseCurrency,
//       flights: String(plan.budgetOverview?.flights ?? 0),
//       accommodation: String(plan.budgetOverview?.accommodation ?? 0),
//       transport: String(plan.budgetOverview?.transport ?? 0),
//       food: String(plan.budgetOverview?.food ?? 0),
//       activities: String(plan.budgetOverview?.activities ?? 0),
//       shopping: String(plan.budgetOverview?.shopping ?? 0),
//       miscellaneous: String(plan.budgetOverview?.miscellaneous ?? 0),
//     });
//     setBudgetModalOpen(true);
//   };

//   const handleSaveOverview = async (event: React.FormEvent) => {
//     event.preventDefault();
//     const parsedGroupSize = Math.max(1, Number.parseInt(groupSize, 10) || 1);
//     const parsedGoals = goalsText
//       .split(',')
//       .map((item) => item.trim())
//       .filter(Boolean);

//     try {
//       await updatePlanMutation.mutateAsync({
//         purpose: purpose.trim(),
//         travelStyle,
//         groupSize: parsedGroupSize,
//         travelGoals: parsedGoals,
//       });
//       if (notes.trim() !== (plan.notes ?? '').trim()) {
//         await updateSectionMutation.mutateAsync({
//           section: 'notes',
//           data: { notes: notes.trim() },
//         });
//       }
//       setOverviewModalOpen(false);
//       showToast.success('Plan overview saved', 'Trip planning preferences updated.');
//     } catch (err) {
//       showToast.fromError(err, 'Could not update travel plan');
//     }
//   };

//   const handleSaveBudget = async (event: React.FormEvent) => {
//     event.preventDefault();
//     const toNum = (val: string) => {
//       const n = Number(val);
//       return Number.isFinite(n) && n >= 0 ? n : 0;
//     };
//     const flights = toNum(budgetDraft.flights);
//     const accommodation = toNum(budgetDraft.accommodation);
//     const transport = toNum(budgetDraft.transport);
//     const food = toNum(budgetDraft.food);
//     const activities = toNum(budgetDraft.activities);
//     const shopping = toNum(budgetDraft.shopping);
//     const miscellaneous = toNum(budgetDraft.miscellaneous);
//     const categorySum =
//       flights + accommodation + transport + food + activities + shopping + miscellaneous;
//     const total = toNum(budgetDraft.total) || categorySum;

//     try {
//       await updateBudgetMutation.mutateAsync({
//         total,
//         currency: (budgetDraft.currency || baseCurrency).trim().toUpperCase().slice(0, 3),
//         flights,
//         accommodation,
//         transport,
//         food,
//         activities,
//         shopping,
//         miscellaneous,
//       });
//       setBudgetModalOpen(false);
//       showToast.success('Budget updated', 'Trip budget allocation saved.');
//     } catch (err) {
//       showToast.fromError(err, 'Could not update budget');
//     }
//   };

//   const handleActivateTrip = () => {
//     showConfirmDialog({
//       title: 'Activate trip',
//       message:
//         activationValidation?.warnings?.length
//           ? `Ready to go active. Note: ${activationValidation.warnings.join('; ')}.`
//           : 'Mark this trip as active and move into active trip mode?',
//       confirmLabel: 'Activate Trip',
//       onConfirm: () => {
//         void activateTripMutation
//           .mutateAsync()
//           .then(() => {
//             showToast.success('Trip activated', 'Have a great journey!');
//           })
//           .catch((err) => {
//             showToast.fromError(err, 'Could not activate trip');
//           });
//       },
//     });
//   };

//   const handleCompleteTrip = () => {
//     showConfirmDialog({
//       title: 'Complete trip',
//       message: 'Mark this trip as completed? You can still review expenses and settlements.',
//       confirmLabel: 'Complete Trip',
//       onConfirm: () => {
//         void completeTripMutation
//           .mutateAsync()
//           .then(() => {
//             showToast.success('Trip completed', 'Trip summary finalized.');
//           })
//           .catch((err) => {
//             showToast.fromError(err, 'Could not complete trip');
//           });
//       },
//     });
//   };

//   const effectiveStatus = (
//     planningProgress?.tripStatus ||
//     tripStatus ||
//     plan.tripStatus ||
//     'planning'
//   ).toLowerCase();

//   const overallProgress =
//     planningProgress?.progress?.overall ??
//     planningProgress?.overall ??
//     planSummary?.plan?.progress ??
//     plan.planningProgress?.overall ??
//     0;

//   const analysisOverview = budgetAnalysis?.overview;
//   const displayCurrency = analysisOverview?.currency || plan.budgetOverview?.currency || baseCurrency;
//   const totalBudget = analysisOverview?.totalBudget ?? plan.budgetOverview?.total ?? 0;
//   const totalSpent = analysisOverview?.totalSpent ?? plan.budgetOverview?.spent ?? 0;
//   const utilization = analysisOverview?.utilizationPercentage ?? 0;

//   return (
//     <div className="space-y-4">
//       <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
//         {/* Plan Overview Card */}
//         <GlassCard padding="md" pattern="card" patternDensity="subtle" className="space-y-3 lg:col-span-5">
//           <div className="flex items-start justify-between gap-2">
//             <div>
//               <Typography variant="subtitle" weight="bold" color="textPrimary">
//                 Plan Overview
//               </Typography>
//               <Typography variant="caption" color="textSecondary">
//                 Style, purpose, group size &amp; shared goals
//               </Typography>
//             </div>
//             {canEdit ? (
//               <Button
//                 variant="outline"
//                 size="sm"
//                 onClick={openOverviewModal}
//                 leftIcon={<AppIcon name="pencil" size={14} />}
//               >
//                 Edit
//               </Button>
//             ) : null}
//           </div>

//           <div className="flex flex-wrap gap-2">
//             <Badge
//               variant="secondary"
//               label={`Style: ${plan.travelStyle || 'comfort'}`}
//             />
//             <Badge
//               variant="neutral"
//               label={`Group size: ${plan.groupSize ?? 1}`}
//             />
//             {typeof planningProgress?.daysUntilTrip === 'number' ? (
//               <Badge
//                 variant="info"
//                 label={
//                   planningProgress.daysUntilTrip >= 0
//                     ? `${planningProgress.daysUntilTrip}d until trip`
//                     : 'Trip underway / past'
//                 }
//               />
//             ) : null}
//           </div>

//           {plan.purpose ? (
//             <p
//               className="text-sm"
//               style={{ color: 'var(--token-semantic-colors-text-primary)' }}
//             >
//               {plan.purpose}
//             </p>
//           ) : (
//             <p
//               className="text-xs"
//               style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
//             >
//               No trip purpose recorded yet.
//             </p>
//           )}

//           {(plan.travelGoals ?? []).length > 0 ? (
//             <div className="flex flex-wrap gap-1.5">
//               {(plan.travelGoals ?? []).map((goal) => (
//                 <Badge key={goal} variant="outline" size="sm" label={goal} />
//               ))}
//             </div>
//           ) : null}

//           {plan.notes ? (
//             <div
//               className="rounded-xl border p-2.5 text-xs"
//               style={{
//                 borderColor: 'var(--token-semantic-colors-border-subtle)',
//                 color: 'var(--token-semantic-colors-text-secondary)',
//               }}
//             >
//               {plan.notes}
//             </div>
//           ) : null}
//         </GlassCard>

//         {/* Budget Analysis Card */}
//         <GlassCard padding="md" className="space-y-3 lg:col-span-4">
//           <div className="flex items-start justify-between gap-2">
//             <div>
//               <Typography variant="subtitle" weight="bold" color="textPrimary">
//                 Plan Budget
//               </Typography>
//               <Typography variant="caption" color="textSecondary">
//                 {formatCurrency(totalSpent, displayCurrency)} spent of{' '}
//                 {formatCurrency(totalBudget, displayCurrency)}
//               </Typography>
//             </div>
//             {canEdit ? (
//               <Button
//                 variant="outline"
//                 size="sm"
//                 onClick={openBudgetModal}
//                 leftIcon={<AppIcon name="sliders" size={14} />}
//               >
//                 Allocate
//               </Button>
//             ) : null}
//           </div>

//           <div
//             className="h-2 overflow-hidden rounded-full"
//             style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
//             role="progressbar"
//             aria-label="Budget utilization"
//             aria-valuenow={Math.min(utilization, 100)}
//             aria-valuemin={0}
//             aria-valuemax={100}
//           >
//             <div
//               className="h-full rounded-full transition-all"
//               style={{
//                 width: `${Math.min(Math.max(utilization, 0), 100)}%`,
//                 backgroundColor:
//                   utilization >= 90
//                     ? 'var(--token-semantic-colors-feedback-danger)'
//                     : 'var(--token-semantic-colors-interaction-primary-default)',
//               }}
//             />
//           </div>

//           <div className="grid grid-cols-2 gap-2 text-xs">
//             <div
//               className="rounded-xl border p-2"
//               style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
//             >
//               <span style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
//                 Estimated categories
//               </span>
//               <p
//                 className="font-bold"
//                 style={{ color: 'var(--token-semantic-colors-text-primary)' }}
//               >
//                 {formatCurrency(
//                   analysisOverview?.totalEstimated ?? 0,
//                   displayCurrency,
//                 )}
//               </p>
//             </div>
//             <div
//               className="rounded-xl border p-2"
//               style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
//             >
//               <span style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
//                 Remaining
//               </span>
//               <p
//                 className="font-bold"
//                 style={{ color: 'var(--token-semantic-colors-text-primary)' }}
//               >
//                 {formatCurrency(
//                   analysisOverview?.remaining ?? Math.max(totalBudget - totalSpent, 0),
//                   displayCurrency,
//                 )}
//               </p>
//             </div>
//           </div>

//           {(budgetAnalysis?.alerts ?? []).slice(0, 2).map((alert, idx) => (
//             <div
//               key={`${alert.type}-${idx}`}
//               className="flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs"
//               style={{
//                 borderColor: 'var(--token-semantic-colors-border-subtle)',
//                 color:
//                   alert.type === 'critical'
//                     ? 'var(--token-semantic-colors-feedback-danger)'
//                     : 'var(--token-semantic-colors-text-secondary)',
//               }}
//             >
//               <AppIcon name="triangle-alert" size={14} />
//               <span>{alert.message}</span>
//             </div>
//           ))}
//         </GlassCard>

//         {/* Readiness & Lifecycle Card */}
//         <GlassCard padding="md" className="space-y-3 lg:col-span-3">
//           <div className="flex items-center justify-between gap-2">
//             <Typography variant="subtitle" weight="bold" color="textPrimary">
//               Readiness
//             </Typography>
//             <Badge
//               variant={
//                 effectiveStatus === 'active'
//                   ? 'success'
//                   : effectiveStatus === 'completed'
//                     ? 'info'
//                     : 'warning'
//               }
//               label={effectiveStatus}
//             />
//           </div>

//           <div className="space-y-1">
//             <div className="flex justify-between text-xs">
//               <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
//                 Overall plan progress
//               </span>
//               <span
//                 className="font-bold"
//                 style={{ color: 'var(--token-semantic-colors-text-primary)' }}
//               >
//                 {Math.min(Math.max(overallProgress, 0), 100)}%
//               </span>
//             </div>
//             <div
//               className="h-2 overflow-hidden rounded-full"
//               style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
//             >
//               <div
//                 className="h-full rounded-full transition-all"
//                 style={{
//                   width: `${Math.min(Math.max(overallProgress, 0), 100)}%`,
//                   backgroundColor: 'var(--token-semantic-colors-feedback-success)',
//                 }}
//               />
//             </div>
//           </div>

//           {activationValidation ? (
//             <div className="space-y-1.5 text-xs">
//               {activationValidation.issues.map((issue) => (
//                 <div
//                   key={issue}
//                   className="flex items-start gap-1.5"
//                   style={{ color: 'var(--token-semantic-colors-feedback-danger)' }}
//                 >
//                   <AppIcon name="circle-x" size={13} />
//                   <span>{issue}</span>
//                 </div>
//               ))}
//               {activationValidation.warnings.slice(0, 2).map((warning) => (
//                 <div
//                   key={warning}
//                   className="flex items-start gap-1.5"
//                   style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//                 >
//                   <AppIcon name="alert-circle" size={13} />
//                   <span>{warning}</span>
//                 </div>
//               ))}
//             </div>
//           ) : null}

//           {canEdit ? (
//             <div className="flex flex-wrap gap-2 pt-1">
//               {effectiveStatus === 'planning' ? (
//                 <Button
//                   variant="primary"
//                   size="sm"
//                   disabled={activationValidation ? !activationValidation.ready : false}
//                   loading={activateTripMutation.isPending}
//                   onClick={handleActivateTrip}
//                   leftIcon={<AppIcon name="zap" size={14} />}
//                 >
//                   Activate Trip
//                 </Button>
//               ) : null}
//               {effectiveStatus === 'active' ? (
//                 <Button
//                   variant="outline"
//                   size="sm"
//                   loading={completeTripMutation.isPending}
//                   onClick={handleCompleteTrip}
//                   leftIcon={<AppIcon name="check-circle" size={14} />}
//                 >
//                   Complete Trip
//                 </Button>
//               ) : null}
//             </div>
//           ) : null}
//         </GlassCard>
//       </div>

//       {/* Edit Overview Modal */}
//       <Modal
//         isOpen={overviewModalOpen}
//         onClose={() => setOverviewModalOpen(false)}
//         title="Edit travel plan overview"
//         description="Update trip style, purpose, group size, and planning notes."
//         footer={
//           <>
//             <Button
//               variant="outline"
//               size="sm"
//               onClick={() => setOverviewModalOpen(false)}
//             >
//               Cancel
//             </Button>
//             <Button
//               type="submit"
//               form="plan-overview-form"
//               variant="primary"
//               size="sm"
//               loading={
//                 updatePlanMutation.isPending || updateSectionMutation.isPending
//               }
//             >
//               Save overview
//             </Button>
//           </>
//         }
//       >
//         <form
//           id="plan-overview-form"
//           onSubmit={(e) => void handleSaveOverview(e)}
//           className="space-y-3"
//         >
//           <Input
//             label="Trip purpose"
//             placeholder="e.g. Friends autumn roadtrip"
//             value={purpose}
//             onChangeText={setPurpose}
//           />
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             <label
//               className="flex flex-col gap-1.5 text-sm font-semibold"
//               style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//             >
//               Travel style
//               <select
//                 value={travelStyle}
//                 onChange={(e) =>
//                   setTravelStyle(
//                     e.target.value as NonNullable<ITravelPlan['travelStyle']>,
//                   )
//                 }
//                 className="min-h-11 rounded-xl border bg-transparent px-3 text-sm"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border-default)',
//                   color: 'var(--token-semantic-colors-text-primary)',
//                 }}
//               >
//                 {TRAVEL_STYLES.map((opt) => (
//                   <option key={opt.value} value={opt.value}>
//                     {opt.label}
//                   </option>
//                 ))}
//               </select>
//             </label>
//             <Input
//               label="Group size"
//               type="number"
//               min={1}
//               value={groupSize}
//               onChangeText={setGroupSize}
//               required
//             />
//           </div>
//           <Input
//             label="Travel goals (comma separated)"
//             placeholder="e.g. Food tour, National parks, Sunset photography"
//             value={goalsText}
//             onChangeText={setGoalsText}
//           />
//           <label
//             className="flex flex-col gap-1.5 text-sm font-semibold"
//             style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//           >
//             Shared planning notes
//             <textarea
//               rows={3}
//               value={notes}
//               onChange={(e) => setNotes(e.target.value)}
//               placeholder="Important reminders for the group..."
//               className="rounded-xl border bg-transparent px-3 py-2 text-sm"
//               style={{
//                 borderColor: 'var(--token-semantic-colors-border-default)',
//                 color: 'var(--token-semantic-colors-text-primary)',
//               }}
//             />
//           </label>
//         </form>
//       </Modal>

//       {/* Edit Budget Modal */}
//       <Modal
//         isOpen={budgetModalOpen}
//         onClose={() => setBudgetModalOpen(false)}
//         title="Plan budget allocation"
//         description="Set overall budget and estimated category breakdown."
//         footer={
//           <>
//             <Button
//               variant="outline"
//               size="sm"
//               onClick={() => setBudgetModalOpen(false)}
//             >
//               Cancel
//             </Button>
//             <Button
//               type="submit"
//               form="plan-budget-form"
//               variant="primary"
//               size="sm"
//               loading={updateBudgetMutation.isPending}
//             >
//               Save budget
//             </Button>
//           </>
//         }
//       >
//         <form
//           id="plan-budget-form"
//           onSubmit={(e) => void handleSaveBudget(e)}
//           className="space-y-3"
//         >
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             <Input
//               label="Total budget"
//               type="number"
//               min={0}
//               step="0.01"
//               value={budgetDraft.total}
//               onChangeText={(value) =>
//                 setBudgetDraft((prev) => ({ ...prev, total: value }))
//               }
//             />
//             <Input
//               label="Currency (3-letter code)"
//               maxLength={3}
//               value={budgetDraft.currency}
//               onChangeText={(value) =>
//                 setBudgetDraft((prev) => ({
//                   ...prev,
//                   currency: value.toUpperCase(),
//                 }))
//               }
//             />
//           </div>
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             {BUDGET_CATEGORY_FIELDS.map((field) => (
//               <Input
//                 key={field.key}
//                 label={field.label}
//                 type="number"
//                 min={0}
//                 step="0.01"
//                 value={budgetDraft[field.key]}
//                 onChangeText={(value) =>
//                   setBudgetDraft((prev) => ({ ...prev, [field.key]: value }))
//                 }
//               />
//             ))}
//           </div>
//         </form>
//       </Modal>
//     </div>
//   );
// }
