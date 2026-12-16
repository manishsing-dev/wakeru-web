'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  type McpConnectionItem,
  type McpOperationDescriptor,
  type McpOperationRuleMap,
  type McpPermissionRuleMode,
  type McpPolicyDiffPreview,
  type McpPolicyExpiryOption,
  type McpPolicyOperation,
  type McpPolicyPreset,
  type McpPolicyUpdateInput,
  type McpTripScopeMode,
} from '@/api/mcpPermissions';
import {
  useMcpAuditLogs,
  useMcpConnections,
  usePreviewMcpPolicy,
  useRevokeMcpConnection,
  useUpdateMcpPolicy,
} from '@/hooks/useMcpPermissions';
import { useAuth } from '@/features/auth/AuthContext';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge, type BadgeVariant } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Modal } from '@/design-system/components/Modal';
import { PageHeroBanner } from '@/design-system/components/PageHeroBanner';
import { Typography } from '@/design-system/components/Typography';

const PRESET_DEFINITIONS: Array<{
  id: McpPolicyPreset;
  label: string;
  subtitle: string;
  rules?: McpOperationRuleMap;
}> = [
  {
    id: 'ask_first',
    label: 'Ask First (Default)',
    subtitle: 'Reads allowed; every write waits for your approval link.',
    rules: {
      read_trips: 'always_allow',
      add_itinerary: 'ask_first',
      add_stop: 'ask_first',
      create_trip: 'ask_first',
      invite_members: 'ask_first',
      manage_expenses: 'ask_first',
      delete_trip: 'ask_first',
      settlement_confirm: 'ask_first',
    },
  },
  {
    id: 'read_only',
    label: 'Read-only',
    subtitle: 'AI can read allowed trips & draft plans; all writes denied.',
    rules: {
      read_trips: 'always_allow',
      add_itinerary: 'deny',
      add_stop: 'deny',
      create_trip: 'deny',
      invite_members: 'deny',
      manage_expenses: 'deny',
      delete_trip: 'deny',
      settlement_confirm: 'deny',
    },
  },
  {
    id: 'planner',
    label: 'Planner Mode',
    subtitle: 'Auto-add stops & itinerary activities; trip creation & invites still ask.',
    rules: {
      read_trips: 'always_allow',
      add_itinerary: 'always_allow',
      add_stop: 'always_allow',
      create_trip: 'ask_first',
      invite_members: 'ask_first',
      manage_expenses: 'ask_first',
      delete_trip: 'ask_first',
      settlement_confirm: 'ask_first',
    },
  },
  {
    id: 'custom',
    label: 'Custom',
    subtitle: 'Fine-tune every low/medium-risk capability individually.',
  },
];

const EXPIRY_OPTIONS: Array<{ id: McpPolicyExpiryOption; label: string }> = [
  { id: '24h', label: '24 hours' },
  { id: '30d', label: '30 days' },
  { id: 'never', label: 'Until revoked' },
];

const DECISION_FILTER_OPTIONS = [
  { id: '', label: 'All events' },
  { id: 'executed', label: 'Executed' },
  { id: 'allowed_by_grant', label: 'Always-Allow Hit' },
  { id: 'approval_required', label: 'Approval Requested' },
  { id: 'denied_trip_scope', label: 'Blocked (Trip Scope)' },
  { id: 'denied_policy', label: 'Blocked (Policy)' },
  { id: 'denied_revoked', label: 'Revoked' },
  { id: 'denied_expired', label: 'Expired' },
  { id: 'failed', label: 'Failed' },
];

function getStatusBadgeVariant(status: McpConnectionItem['status']): BadgeVariant {
  if (status === 'active') return 'success';
  if (status === 'expired') return 'warning';
  return 'danger';
}

function getDecisionBadgeVariant(decision: string): BadgeVariant {
  if (decision === 'executed' || decision === 'allowed_by_grant') return 'success';
  if (decision === 'approval_required') return 'info';
  if (decision.startsWith('denied') || decision === 'failed') return 'danger';
  return 'neutral';
}

function getRiskBadgeVariant(risk: McpOperationDescriptor['riskLevel']): BadgeVariant {
  if (risk === 'high') return 'danger';
  if (risk === 'medium') return 'warning';
  return 'neutral';
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function serializeRulesEqual(a: McpOperationRuleMap, b: McpOperationRuleMap): boolean {
  return (Object.keys(a) as McpPolicyOperation[]).every((k) => a[k] === b[k]);
}

function arraysEqualAsSets(a: string[], b: string[]): boolean {
  const sa = new Set(a);
  const sb = new Set(b);
  if (sa.size !== sb.size) return false;
  for (const v of sa) if (!sb.has(v)) return false;
  return true;
}

export function McpAccessClient() {
  const router = useRouter();
  const { isAuthenticated, isInitialized } = useAuth();

  const connectionsQuery = useMcpConnections();
  const previewMutation = usePreviewMcpPolicy();
  const updateMutation = useUpdateMcpPolicy();
  const revokeMutation = useRevokeMcpConnection();

  const [selectedGrantId, setSelectedGrantId] = useState<string>('');
  const [draftPreset, setDraftPreset] = useState<McpPolicyPreset>('ask_first');
  const [draftRules, setDraftRules] = useState<McpOperationRuleMap>({
    read_trips: 'always_allow',
    add_itinerary: 'ask_first',
    add_stop: 'ask_first',
    create_trip: 'ask_first',
    invite_members: 'ask_first',
    manage_expenses: 'ask_first',
    delete_trip: 'ask_first',
    settlement_confirm: 'ask_first',
  });
  const [draftTripScopeMode, setDraftTripScopeMode] = useState<McpTripScopeMode>('all');
  const [draftSelectedTripIds, setDraftSelectedTripIds] = useState<string[]>([]);
  const [draftExpiryOption, setDraftExpiryOption] = useState<McpPolicyExpiryOption>('30d');
  const [tripFilter, setTripFilter] = useState('');

  const [auditGrantFilter, setAuditGrantFilter] = useState('');
  const [auditDecisionFilter, setAuditDecisionFilter] = useState('');
  const [auditPage, setAuditPage] = useState(1);

  const [confirmPreview, setConfirmPreview] = useState<{
    preview: McpPolicyDiffPreview;
    payload: McpPolicyUpdateInput;
  } | null>(null);

  useEffect(() => {
    if (!isInitialized || isAuthenticated) return;
    router.replace('/login?next=%2Fsettings%2Fintegrations%2Fmcp');
  }, [isInitialized, isAuthenticated, router]);

  const connections = useMemo(
    () => connectionsQuery.data?.connections ?? [],
    [connectionsQuery.data],
  );
  const availableTrips = useMemo(
    () => connectionsQuery.data?.availableTrips ?? [],
    [connectionsQuery.data],
  );
  const operationDescriptors = useMemo(
    () => connectionsQuery.data?.operationDescriptors ?? [],
    [connectionsQuery.data],
  );

  // Pick initial active connection cleanly
  useEffect(() => {
    if (connections.length === 0) return;
    if (selectedGrantId && connections.some((c) => c.grantId === selectedGrantId)) return;
    const firstActive = connections.find((c) => c.status === 'active') || connections[0];
    setSelectedGrantId(firstActive.grantId);
  }, [connections, selectedGrantId]);

  const selectedConn = useMemo(
    () => connections.find((c) => c.grantId === selectedGrantId) || null,
    [connections, selectedGrantId],
  );

  // Sync draft state when selected connection changes or finishes updating
  useEffect(() => {
    if (!selectedConn) return;
    setDraftPreset(selectedConn.policy.preset);
    setDraftRules({ ...selectedConn.policy.rules });
    setDraftTripScopeMode(selectedConn.policy.tripScopeMode);
    setDraftSelectedTripIds([...selectedConn.policy.selectedTripIds]);
    setDraftExpiryOption(selectedConn.policy.expiryOption);
  }, [selectedConn]);

  const auditLogsQuery = useMcpAuditLogs({
    grantId: auditGrantFilter || undefined,
    decision: auditDecisionFilter || undefined,
    page: auditPage,
    limit: 15,
  });

  const isDirty = useMemo(() => {
    if (!selectedConn) return false;
    return (
      draftPreset !== selectedConn.policy.preset ||
      draftTripScopeMode !== selectedConn.policy.tripScopeMode ||
      draftExpiryOption !== selectedConn.policy.expiryOption ||
      !serializeRulesEqual(draftRules, selectedConn.policy.rules) ||
      !arraysEqualAsSets(draftSelectedTripIds, selectedConn.policy.selectedTripIds)
    );
  }, [
    selectedConn,
    draftPreset,
    draftRules,
    draftTripScopeMode,
    draftSelectedTripIds,
    draftExpiryOption,
  ]);

  const activeCount = useMemo(
    () => connections.filter((c) => c.status === 'active').length,
    [connections],
  );

  const alwaysAllowCount = useMemo(() => {
    if (!selectedConn) return 0;
    return Object.values(selectedConn.policy.rules).filter((m) => m === 'always_allow').length;
  }, [selectedConn]);

  const filteredTrips = useMemo(() => {
    const q = tripFilter.trim().toLowerCase();
    if (!q) return availableTrips;
    return availableTrips.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.baseCurrency.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q),
    );
  }, [availableTrips, tripFilter]);

  const handleSelectPreset = (presetId: McpPolicyPreset) => {
    setDraftPreset(presetId);
    const def = PRESET_DEFINITIONS.find((p) => p.id === presetId);
    if (def?.rules) {
      setDraftRules({ ...def.rules });
    }
  };

  const handleRuleChange = (op: McpPolicyOperation, mode: McpPermissionRuleMode) => {
    setDraftPreset('custom');
    setDraftRules((prev) => ({
      ...prev,
      [op]: mode,
    }));
  };

  const toggleTripSelection = (tripId: string) => {
    setDraftSelectedTripIds((prev) =>
      prev.includes(tripId) ? prev.filter((id) => id !== tripId) : [...prev, tripId],
    );
  };

  const buildUpdatePayload = (): McpPolicyUpdateInput => ({
    preset: draftPreset,
    ...(draftPreset === 'custom' ? { rules: draftRules } : {}),
    tripScopeMode: draftTripScopeMode,
    selectedTripIds: draftTripScopeMode === 'selected' ? draftSelectedTripIds : [],
    expiryOption: draftExpiryOption,
  });

  const handleSavePermissions = async () => {
    if (!selectedConn || selectedConn.status !== 'active') return;
    if (draftTripScopeMode === 'selected' && draftSelectedTripIds.length === 0) {
      showToast.error(
        'Select at least one trip',
        'Choose one or more authorized trips or switch trip scope to All trips.',
      );
      return;
    }

    const payload = buildUpdatePayload();
    try {
      const preview = await previewMutation.mutateAsync({
        grantId: selectedConn.grantId,
        payload,
      });

      if (preview.requiresConfirmation) {
        setConfirmPreview({ preview, payload });
        return;
      }

      await updateMutation.mutateAsync({
        grantId: selectedConn.grantId,
        payload,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to preview permission changes.';
      showToast.error('Save Failed', msg);
    }
  };

  const handleConfirmBroadening = async () => {
    if (!confirmPreview || !selectedConn) return;
    await updateMutation.mutateAsync({
      grantId: selectedConn.grantId,
      payload: { ...confirmPreview.payload, confirmExpansion: true },
    });
    setConfirmPreview(null);
  };

  const handleRevoke = (conn: McpConnectionItem) => {
    showConfirmDialog({
      title: `Disconnect "${conn.clientName}"?`,
      message:
        'This immediately invalidates active OAuth tokens, revokes all MCP access permissions, and cancels any pending action approvals for this client.',
      confirmLabel: 'Disconnect Client',
      cancelLabel: 'Keep Connected',
      destructive: true,
      tone: 'destructive',
      onConfirm: async () => {
        await revokeMutation.mutateAsync(conn.grantId);
      },
    });
  };

  const descriptorLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of operationDescriptors) {
      map.set(d.operation, d.label);
    }
    return map;
  }, [operationDescriptors]);

  return (
    <div className="mx-auto w-full min-w-0 max-w-7xl space-y-6 overflow-x-hidden pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs">
          <Link
            href="/profile"
            className="hover:underline"
            style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
          >
            Settings
          </Link>
          <span style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>/</span>
          <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>Integrations</span>
          <span style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>/</span>
          <span
            className="font-semibold"
            style={{ color: 'var(--token-semantic-colors-text-primary)' }}
          >
            AI &amp; MCP Access
          </span>
        </nav>

        <Button
          variant="outline"
          size="sm"
          leftIcon={<AppIcon name="refresh-cw" size={14} />}
          onClick={() => {
            void connectionsQuery.refetch();
            void auditLogsQuery.refetch();
          }}
        >
          Refresh
        </Button>
      </div>

      <PageHeroBanner
        eyebrow="Security & Integrations"
        title="AI & MCP Access Controls"
        subtitle="Decide which connected AI assistants can inspect trips, auto-apply low-risk itinerary edits, or pause for confirmation. Sensitive invites and financial approvals always ask."
      />

      {/* Quick stats row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <GlassCard padding="md" className="flex items-center justify-between">
          <div>
            <Typography variant="caption" color="textSecondary">
              Active AI Clients
            </Typography>
            <Typography variant="h2" weight="bold" color="textPrimary">
              {activeCount}
            </Typography>
          </div>
          <Badge variant={activeCount > 0 ? 'success' : 'neutral'} label="OAuth 2.1" />
        </GlassCard>

        <GlassCard padding="md" className="flex items-center justify-between">
          <div>
            <Typography variant="caption" color="textSecondary">
              Always-Allow Rules (Selected)
            </Typography>
            <Typography variant="h2" weight="bold" color="textPrimary">
              {selectedConn ? alwaysAllowCount : 0}
            </Typography>
          </div>
          <Badge variant="info" label="Low/Medium Risk Only" />
        </GlassCard>

        <GlassCard padding="md" className="flex items-center justify-between">
          <div>
            <Typography variant="caption" color="textSecondary">
              High-Risk Floor
            </Typography>
            <Typography variant="h3" weight="bold" color="textPrimary">
              Always Ask / Deny
            </Typography>
          </div>
          <Badge variant="warning" label="Enforced Server-Side" />
        </GlassCard>
      </div>

      {connectionsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4">
            <Skeleton height={120} />
            <Skeleton height={120} />
          </div>
          <div className="space-y-4 lg:col-span-8">
            <Skeleton height={340} />
          </div>
        </div>
      ) : connections.length === 0 ? (
        <Card variant="outlined" padding="lg" className="space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border">
            <AppIcon name="sparkles" size={22} />
          </div>
          <div className="mx-auto max-w-lg space-y-1.5">
            <Typography variant="h3" weight="bold" color="textPrimary">
              No AI clients connected yet
            </Typography>
            <Typography variant="bodySm" color="textSecondary">
              When you sign in to Wakeru from an MCP client like Claude, ChatGPT, or Cursor via OAuth 2.1,
              the connection will appear here so you can restrict trips, customize auto-allow rules, or revoke access at any time.
            </Typography>
          </div>
          <div className="flex justify-center gap-3 pt-1">
            <Button variant="outline" size="sm" onClick={() => router.push('/privacy')}>
              Back to Privacy &amp; Security
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left rail: Connected AI clients */}
          <div className="min-w-0 space-y-3 lg:col-span-4">
            <Typography variant="overline" weight="bold" color="textTertiary">
              Connected Clients ({connections.length})
            </Typography>

            <div className="space-y-3">
              {connections.map((conn) => {
                const isSelected = conn.grantId === selectedConn?.grantId;
                return (
                  <Card
                    key={conn.grantId}
                    variant={isSelected ? 'medium' : 'outlined'}
                    padding="md"
                    className="cursor-pointer transition-all"
                    style={{
                      borderColor: isSelected
                        ? 'var(--token-semantic-colors-interaction-primary-default)'
                        : undefined,
                      boxShadow: isSelected
                        ? '0 0 0 1px var(--token-semantic-colors-interaction-primary-default)'
                        : undefined,
                    }}
                    onClick={() => setSelectedGrantId(conn.grantId)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Typography variant="bodySm" weight="bold" color="textPrimary" className="truncate">
                            {conn.clientName}
                          </Typography>
                          <Badge
                            size="sm"
                            variant={getStatusBadgeVariant(conn.status)}
                            label={conn.status.toUpperCase()}
                          />
                        </div>
                        <Typography variant="caption" color="textSecondary" className="block truncate">
                          Preset: {conn.policy.preset.replace('_', ' ')} ·{' '}
                          {conn.policy.tripScopeMode === 'all'
                            ? 'All trips'
                            : `${conn.policy.selectedTripIds.length} trip(s)`}
                        </Typography>
                      </div>

                      {conn.status === 'active' ? (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRevoke(conn);
                          }}
                          isLoading={revokeMutation.isPending}
                        >
                          Revoke
                        </Button>
                      ) : null}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {conn.scopes.map((s) => (
                        <Badge key={s} size="sm" variant="neutral" label={s} />
                      ))}
                    </div>

                    <div
                      className="mt-3 flex items-center justify-between border-t pt-2 text-[11px]"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        color: 'var(--token-semantic-colors-text-tertiary)',
                      }}
                    >
                      <span>Last used: {formatDateTime(conn.lastUsedAt)}</span>
                      <span>v{conn.policy.policyVersion}</span>
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>

          {/* Right pane: Selected client policy editor */}
          <div className="min-w-0 space-y-5 lg:col-span-8">
            {selectedConn ? (
              <Card variant="outlined" padding="lg" className="space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Typography variant="h3" weight="bold" color="textPrimary">
                        {selectedConn.clientName}
                      </Typography>
                      <Badge
                        variant={getStatusBadgeVariant(selectedConn.status)}
                        label={selectedConn.status.toUpperCase()}
                      />
                    </div>
                    <Typography variant="caption" color="textSecondary">
                      Grant ID: {selectedConn.grantId} · Token expires:{' '}
                      {formatDateTime(selectedConn.grantExpiresAt)} · Policy expiry:{' '}
                      {selectedConn.policy.expiresAt
                        ? formatDateTime(selectedConn.policy.expiresAt)
                        : 'Until revoked'}
                    </Typography>
                  </div>

                  {selectedConn.status === 'active' ? (
                    <Button
                      size="sm"
                      variant="danger"
                      leftIcon={<AppIcon name="x" size={14} />}
                      onClick={() => handleRevoke(selectedConn)}
                      isLoading={revokeMutation.isPending}
                    >
                      Disconnect Client
                    </Button>
                  ) : null}
                </div>

                {selectedConn.status !== 'active' ? (
                  <div
                    className="rounded-xl border p-3 text-sm"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-strong)',
                      backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      color: 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    This connection is <strong>{selectedConn.status}</strong>. Policy edits are locked; reconnect from your AI client to establish a new grant.
                  </div>
                ) : null}

                {/* Presets */}
                <div className="space-y-2.5">
                  <Typography variant="bodySm" weight="bold" color="textPrimary">
                    1. Access Mode Preset
                  </Typography>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {PRESET_DEFINITIONS.map((p) => {
                      const active = draftPreset === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={selectedConn.status !== 'active'}
                          onClick={() => handleSelectPreset(p.id)}
                          className="rounded-xl border p-3 text-left transition-all disabled:cursor-not-allowed disabled:opacity-60"
                          style={{
                            borderColor: active
                              ? 'var(--token-semantic-colors-interaction-primary-default)'
                              : 'var(--token-semantic-colors-border-default)',
                            backgroundColor: active
                              ? 'var(--token-semantic-colors-interaction-primary-soft)'
                              : 'var(--token-semantic-colors-surface-elevated)',
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="text-sm font-semibold"
                              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                            >
                              {p.label}
                            </span>
                            {active ? <AppIcon name="check-circle" size={16} /> : null}
                          </div>
                          <p
                            className="mt-1 text-xs"
                            style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                          >
                            {p.subtitle}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Per-operation permission matrix */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Typography variant="bodySm" weight="bold" color="textPrimary">
                      2. Operation Rules Matrix
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      High-risk operations never permit silent Always-Allow.
                    </Typography>
                  </div>

                  <div
                    className="divide-y rounded-xl border"
                    style={{ borderColor: 'var(--token-semantic-colors-border-default)' }}
                  >
                    {operationDescriptors.map((desc) => {
                      const currentMode = draftRules[desc.operation] ?? desc.defaultMode;
                      const alwaysAllowSupported = desc.allowedModes.includes('always_allow');

                      return (
                        <div
                          key={desc.operation}
                          className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <Typography variant="bodySm" weight="semibold" color="textPrimary">
                                {desc.label}
                              </Typography>
                              <Badge
                                size="sm"
                                variant={getRiskBadgeVariant(desc.riskLevel)}
                                label={`${desc.riskLevel} risk`}
                              />
                              {!alwaysAllowSupported ? (
                                <Badge size="sm" variant="outline" label="Always confirms" />
                              ) : null}
                            </div>
                            <Typography variant="caption" color="textSecondary" className="block">
                              {desc.description}
                            </Typography>
                          </div>

                          <div
                            role="group"
                            aria-label={`${desc.label} permission`}
                            className="inline-flex shrink-0 flex-wrap gap-1 rounded-lg border p-1"
                            style={{
                              borderColor: 'var(--token-semantic-colors-border-default)',
                              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                            }}
                          >
                            {(['always_allow', 'ask_first', 'deny'] as McpPermissionRuleMode[]).map(
                              (mode) => {
                                const allowed = desc.allowedModes.includes(mode);
                                const isSelectedMode = currentMode === mode;
                                const modeLabel =
                                  mode === 'always_allow'
                                    ? 'Always Allow'
                                    : mode === 'ask_first'
                                      ? 'Ask First'
                                      : 'Deny';

                                return (
                                  <button
                                    key={mode}
                                    type="button"
                                    disabled={!allowed || selectedConn.status !== 'active'}
                                    onClick={() => handleRuleChange(desc.operation, mode)}
                                    title={
                                      !allowed
                                        ? `${desc.label} cannot skip confirmation`
                                        : modeLabel
                                    }
                                    className="rounded-md px-2.5 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-35"
                                    style={{
                                      backgroundColor: isSelectedMode
                                        ? mode === 'deny'
                                          ? 'var(--token-semantic-colors-feedback-danger)'
                                          : mode === 'always_allow'
                                            ? 'var(--token-semantic-colors-feedback-success)'
                                            : 'var(--token-semantic-colors-interaction-primary-default)'
                                        : 'transparent',
                                      color: isSelectedMode
                                        ? '#ffffff'
                                        : 'var(--token-semantic-colors-text-secondary)',
                                    }}
                                  >
                                    {modeLabel}
                                  </button>
                                );
                              },
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Trip Scope */}
                <div className="space-y-3">
                  <Typography variant="bodySm" weight="bold" color="textPrimary">
                    3. Trip Scope
                  </Typography>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={draftTripScopeMode === 'all' ? 'primary' : 'outline'}
                      disabled={selectedConn.status !== 'active'}
                      onClick={() => setDraftTripScopeMode('all')}
                    >
                      All current &amp; future trips
                    </Button>
                    <Button
                      size="sm"
                      variant={draftTripScopeMode === 'selected' ? 'primary' : 'outline'}
                      disabled={selectedConn.status !== 'active'}
                      onClick={() => setDraftTripScopeMode('selected')}
                    >
                      Only selected trips ({draftSelectedTripIds.length})
                    </Button>
                  </div>

                  {draftTripScopeMode === 'selected' ? (
                    <div
                      className="space-y-2.5 rounded-xl border p-3.5"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-default)',
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      <input
                        type="search"
                        value={tripFilter}
                        onChange={(e) => setTripFilter(e.target.value)}
                        placeholder="Search your trips by title or currency..."
                        aria-label="Filter trips"
                        className="w-full rounded-lg border px-3 py-2 text-sm"
                        style={{
                          borderColor: 'var(--token-semantic-colors-border-default)',
                          backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                          color: 'var(--token-semantic-colors-text-primary)',
                        }}
                      />

                      {filteredTrips.length === 0 ? (
                        <Typography variant="caption" color="textSecondary">
                          No matching trips found.
                        </Typography>
                      ) : (
                        <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                          {filteredTrips.map((t) => {
                            const checked = draftSelectedTripIds.includes(t.id);
                            return (
                              <label
                                key={t.id}
                                className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                                style={{
                                  borderColor: checked
                                    ? 'var(--token-semantic-colors-interaction-primary-default)'
                                    : 'var(--token-semantic-colors-border-default)',
                                  backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                                }}
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={selectedConn.status !== 'active'}
                                    onChange={() => toggleTripSelection(t.id)}
                                  />
                                  <span
                                    className="truncate font-semibold"
                                    style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                                  >
                                    {t.title}
                                  </span>
                                </span>
                                <Badge size="sm" variant="neutral" label={t.baseCurrency} />
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>

                {/* Expiry duration */}
                <div className="space-y-2.5">
                  <Typography variant="bodySm" weight="bold" color="textPrimary">
                    4. Permission Expiration Window
                  </Typography>
                  <div className="flex flex-wrap gap-2">
                    {EXPIRY_OPTIONS.map((opt) => (
                      <Button
                        key={opt.id}
                        size="sm"
                        variant={draftExpiryOption === opt.id ? 'primary' : 'outline'}
                        disabled={selectedConn.status !== 'active'}
                        onClick={() => setDraftExpiryOption(opt.id)}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                </div>

                {/* Save footer */}
                {selectedConn.status === 'active' ? (
                  <div
                    className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
                    style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                  >
                    <Typography variant="caption" color="textSecondary">
                      {isDirty
                        ? 'You have unsaved permission changes.'
                        : 'Saved rules match active server policy.'}
                    </Typography>

                    <div className="flex flex-wrap gap-2">
                      {isDirty ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setDraftPreset(selectedConn.policy.preset);
                            setDraftRules({ ...selectedConn.policy.rules });
                            setDraftTripScopeMode(selectedConn.policy.tripScopeMode);
                            setDraftSelectedTripIds([...selectedConn.policy.selectedTripIds]);
                            setDraftExpiryOption(selectedConn.policy.expiryOption);
                          }}
                        >
                          Reset
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={!isDirty}
                        isLoading={previewMutation.isPending || updateMutation.isPending}
                        onClick={handleSavePermissions}
                      >
                        Save Permissions
                      </Button>
                    </div>
                  </div>
                ) : null}
              </Card>
            ) : null}
          </div>
        </div>
      )}

      {/* Audit log section */}
      <Card variant="outlined" padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Typography variant="h3" weight="bold" color="textPrimary">
              MCP Activity &amp; Security Audit Log
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Every tool check, auto-allowed mutation, blocked request, and policy change. Tokens and secrets are never recorded.
            </Typography>
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter by connected client"
              value={auditGrantFilter}
              onChange={(e) => {
                setAuditGrantFilter(e.target.value);
                setAuditPage(1);
              }}
              className="rounded-lg border px-2.5 py-1.5 text-xs"
              style={{
                borderColor: 'var(--token-semantic-colors-border-default)',
                backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              <option value="">All clients</option>
              {connections.map((c) => (
                <option key={c.grantId} value={c.grantId}>
                  {c.clientName} ({c.status})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by audit decision"
              value={auditDecisionFilter}
              onChange={(e) => {
                setAuditDecisionFilter(e.target.value);
                setAuditPage(1);
              }}
              className="rounded-lg border px-2.5 py-1.5 text-xs"
              style={{
                borderColor: 'var(--token-semantic-colors-border-default)',
                backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              {DECISION_FILTER_OPTIONS.map((opt) => (
                <option key={opt.id || 'all'} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {auditLogsQuery.isLoading ? (
          <Skeleton height={160} />
        ) : (auditLogsQuery.data?.logs?.length ?? 0) === 0 ? (
          <Typography variant="bodySm" color="textSecondary">
            No MCP permission or tool events recorded for the selected filter yet.
          </Typography>
        ) : (
          <>
            {/* Mobile card layout */}
            <div className="space-y-2.5 md:hidden">
              {auditLogsQuery.data!.logs.map((log) => (
                <div
                  key={log.id}
                  className="space-y-1.5 rounded-xl border p-3 text-xs"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                      {log.action}
                    </span>
                    <Badge size="sm" variant={getDecisionBadgeVariant(log.decision)} label={log.decision} />
                  </div>
                  <div style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                    {log.clientName || log.clientId} · {formatDateTime(log.createdAt)}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]" style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                    <span>Trip: {log.tripId || '—'}</span>
                    <span className="truncate">{log.correlationId || '—'}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead>
                  <tr
                    className="border-b"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      color: 'var(--token-semantic-colors-text-tertiary)',
                    }}
                  >
                    <th className="py-2 pr-3 font-semibold">Time</th>
                    <th className="py-2 pr-3 font-semibold">Client</th>
                    <th className="py-2 pr-3 font-semibold">Operation / Action</th>
                    <th className="py-2 pr-3 font-semibold">Trip</th>
                    <th className="py-2 pr-3 font-semibold">Decision</th>
                    <th className="py-2 font-semibold">Correlation ID</th>
                  </tr>
                </thead>
                <tbody
                  className="divide-y"
                  style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                >
                  {auditLogsQuery.data!.logs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 pr-3 whitespace-nowrap" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="py-2.5 pr-3" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                        {log.clientName || log.clientId}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                          {log.action}
                        </span>
                        <span className="ml-1.5" style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                          ({log.operation})
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px]" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                        {log.tripId || '—'}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          size="sm"
                          variant={getDecisionBadgeVariant(log.decision)}
                          label={log.decision}
                        />
                      </td>
                      <td className="py-2.5 font-mono text-[11px]" style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                        {log.correlationId || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {auditLogsQuery.data &&
            Math.ceil(auditLogsQuery.data.totalCount / Math.max(1, auditLogsQuery.data.limit)) >
              1 ? (
              <div className="flex items-center justify-between pt-2 text-xs">
                <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                  Page {auditLogsQuery.data.page} of{' '}
                  {Math.max(
                    1,
                    Math.ceil(
                      auditLogsQuery.data.totalCount / Math.max(1, auditLogsQuery.data.limit),
                    ),
                  )}{' '}
                  ({auditLogsQuery.data.totalCount} events)
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={auditPage <= 1}
                    onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={
                      auditPage >=
                      Math.max(
                        1,
                        Math.ceil(
                          auditLogsQuery.data.totalCount / Math.max(1, auditLogsQuery.data.limit),
                        ),
                      )
                    }
                    onClick={() => setAuditPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </Card>

      {/* Grant Expansion Confirmation Modal */}
      <Modal
        isOpen={Boolean(confirmPreview)}
        onClose={() => setConfirmPreview(null)}
        title="Confirm Expanded AI Access"
        description="You are broadening what this connected AI client can perform automatically."
        size="md"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setConfirmPreview(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={updateMutation.isPending}
              onClick={handleConfirmBroadening}
            >
              Confirm Expanded Access
            </Button>
          </div>
        }
      >
        {confirmPreview ? (
          <div className="space-y-3 text-sm">
            <Typography variant="bodySm" color="textSecondary">
              Review these broadened permissions for{' '}
              <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                {confirmPreview.preview.clientName}
              </strong>
              :
            </Typography>

            <ul className="space-y-2">
              {confirmPreview.preview.addedAlwaysAllow.map((op) => (
                <li
                  key={op}
                  className="flex items-center gap-2 rounded-lg border p-2.5 text-xs"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  }}
                >
                  <Badge size="sm" variant="warning" label="Always Allow" />
                  <span style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                    {descriptorLabelMap.get(op) || op} will run without per-action approval links.
                  </span>
                </li>
              ))}

              {confirmPreview.preview.widenedTripScope ? (
                <li
                  className="flex items-center gap-2 rounded-lg border p-2.5 text-xs"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  }}
                >
                  <Badge size="sm" variant="warning" label="Trip Scope" />
                  <span style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                    {confirmPreview.preview.proposedTripScopeMode === 'all'
                      ? 'Widening access to ALL current and future trips.'
                      : `Expanding selected trips to ${confirmPreview.preview.selectedTripIds.length} trip(s).`}
                  </span>
                </li>
              ) : null}

              {confirmPreview.preview.extendedExpiry ? (
                <li
                  className="flex items-center gap-2 rounded-lg border p-2.5 text-xs"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  }}
                >
                  <Badge size="sm" variant="info" label="Expiry" />
                  <span style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                    Extending permission duration ({confirmPreview.preview.proposedExpiresAt ? formatDateTime(confirmPreview.preview.proposedExpiresAt) : 'Until revoked'}).
                  </span>
                </li>
              ) : null}
            </ul>

            <Typography variant="caption" color="textTertiary" className="block">
              High-risk operations (member invites, expenses, deletions, and settlement confirmations) still require explicit approval every time.
            </Typography>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
