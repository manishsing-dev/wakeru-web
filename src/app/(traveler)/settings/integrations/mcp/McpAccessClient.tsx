'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  type McpAuditLogItem,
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
  useClearMcpAuditLogs,
  useDeleteMcpAuditLog,
  useMcpAuditLogs,
  useMcpConnections,
  useMcpConnectionNickname,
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
import { RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { PageHeroBanner } from '@/design-system/components/PageHeroBanner';
import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

function ConnectionNickname({ connection }: { connection: McpConnectionItem }) {
  const [value, setValue] = useState(connection.nickname ?? '');
  const save = useMcpConnectionNickname();
  const nickname = value.trim() || null;
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
      event.preventDefault();
      save.mutate({ grantId: connection.grantId, nickname });
    }}>
      <Input
        label="Connection nickname"
        value={value}
        onChangeText={setValue}
        maxLength={60}
        placeholder="Optional device or connection label"
        error={save.isError ? 'Could not save the nickname. Please retry.' : undefined}
      />
      <Button type="submit" size="sm" isLoading={save.isPending} disabled={nickname === (connection.nickname ?? null)}>
        Save nickname
      </Button>
    </form>
  );
}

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
      add_expense: 'ask_first',
      create_trip: 'ask_first',
      update_trip: 'ask_first',
      update_stop: 'ask_first',
      manage_trip_bookings: 'ask_first',
      link_booking_to_trip: 'ask_first',
      update_itinerary_activity: 'ask_first',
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
      add_expense: 'deny',
      create_trip: 'deny',
      update_trip: 'deny',
      update_stop: 'deny',
      manage_trip_bookings: 'deny',
      link_booking_to_trip: 'deny',
      update_itinerary_activity: 'deny',
      invite_members: 'deny',
      manage_expenses: 'deny',
      delete_trip: 'deny',
      settlement_confirm: 'deny',
    },
  },
  {
    id: 'planner',
    label: 'Planner Mode',
    subtitle: 'Auto-add stops & itinerary activities; trip creation, expenses & invites still ask.',
    rules: {
      read_trips: 'always_allow',
      add_itinerary: 'always_allow',
      add_stop: 'always_allow',
      add_expense: 'ask_first',
      create_trip: 'ask_first',
      update_trip: 'ask_first',
      update_stop: 'ask_first',
      manage_trip_bookings: 'ask_first',
      link_booking_to_trip: 'ask_first',
      update_itinerary_activity: 'ask_first',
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

function auditReason(code: unknown): string | null {
  switch (code) {
    case 'PLAN_LIMIT_REACHED':
    case 'PLAN_LIMIT_EXCEEDED': return 'Plan limit reached. No changes saved.';
    case 'VALIDATION_ERROR': return 'Input validation failed.';
    case 'TIMEOUT': return 'Request timed out. Check the trip before retrying.';
    default: return null;
  }
}

function getDecisionBadgeVariant(decision: string): BadgeVariant {
  if (decision === 'executed') return 'success';
  if (decision === 'allowed_by_grant') return 'info';
  if (decision === 'approval_required') return 'info';
  if (decision.startsWith('denied') || decision === 'failed') return 'danger';
  return 'neutral';
}

function getOutcomeBadgeVariant(outcome: string): BadgeVariant {
  if (outcome === 'success') return 'success';
  if (outcome === 'pending_approval') return 'info';
  if (outcome === 'blocked' || outcome === 'error') return 'danger';
  return 'neutral';
}

function formatGrantTag(grantId: string | null | undefined): string {
  if (!grantId) return '';
  return `#${grantId.slice(-6)}`;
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

const DEFAULT_OPERATION_RULES: McpOperationRuleMap = {
  read_trips: 'always_allow',
  add_itinerary: 'ask_first',
  add_stop: 'ask_first',
  add_expense: 'ask_first',
  create_trip: 'ask_first',
  update_trip: 'ask_first',
  update_stop: 'ask_first',
  manage_trip_bookings: 'ask_first',
  link_booking_to_trip: 'ask_first',
  update_itinerary_activity: 'ask_first',
  invite_members: 'ask_first',
  manage_expenses: 'ask_first',
  delete_trip: 'ask_first',
  settlement_confirm: 'ask_first',
};

interface PolicyDraftState {
  syncKey: string;
  preset: McpPolicyPreset;
  rules: McpOperationRuleMap;
  tripScopeMode: McpTripScopeMode;
  selectedTripIds: string[];
  expiryOption: McpPolicyExpiryOption;
}

export function McpAccessClient() {
  const router = useRouter();
  const { isAuthenticated, isInitialized } = useAuth();

  const connectionsQuery = useMcpConnections();
  const previewMutation = usePreviewMcpPolicy();
  const updateMutation = useUpdateMcpPolicy();
  const revokeMutation = useRevokeMcpConnection();
  const deleteAuditLogMutation = useDeleteMcpAuditLog();
  const clearAuditLogsMutation = useClearMcpAuditLogs();

  const [activeTab, setActiveTab] = useState<'permissions' | 'audit'>('permissions');
  const [selectedGrantId, setSelectedGrantId] = useState<string>('');
  const [draftOverride, setDraftOverride] = useState<PolicyDraftState | null>(null);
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

  const selectedConn = useMemo(() => {
    if (connections.length === 0) return null;
    const explicit = selectedGrantId
      ? connections.find((c) => c.grantId === selectedGrantId)
      : undefined;
    if (explicit) return explicit;
    return connections.find((c) => c.status === 'active') || connections[0];
  }, [connections, selectedGrantId]);

  const activeSyncKey = selectedConn
    ? `${selectedConn.grantId}:${selectedConn.policy.policyVersion}`
    : '';

  const currentDraft = useMemo((): PolicyDraftState => {
    if (draftOverride && draftOverride.syncKey === activeSyncKey) {
      return draftOverride;
    }
    if (selectedConn) {
      return {
        syncKey: activeSyncKey,
        preset: selectedConn.policy.preset,
        rules: { ...selectedConn.policy.rules },
        tripScopeMode: selectedConn.policy.tripScopeMode,
        selectedTripIds: [...selectedConn.policy.selectedTripIds],
        expiryOption: selectedConn.policy.expiryOption,
      };
    }
    return {
      syncKey: '',
      preset: 'ask_first',
      rules: { ...DEFAULT_OPERATION_RULES },
      tripScopeMode: 'all',
      selectedTripIds: [],
      expiryOption: '30d',
    };
  }, [draftOverride, activeSyncKey, selectedConn]);

  const draftPreset = currentDraft.preset;
  const draftRules = currentDraft.rules;
  const draftTripScopeMode = currentDraft.tripScopeMode;
  const draftSelectedTripIds = currentDraft.selectedTripIds;
  const draftExpiryOption = currentDraft.expiryOption;

  const updateDraft = (updater: (prev: PolicyDraftState) => PolicyDraftState) => {
    setDraftOverride((prev) => {
      const base = prev && prev.syncKey === activeSyncKey ? prev : currentDraft;
      return {
        ...updater(base),
        syncKey: activeSyncKey,
      };
    });
  };

  const auditLogsQuery = useMcpAuditLogs(
    {
      grantId: auditGrantFilter || undefined,
      decision: auditDecisionFilter || undefined,
      page: auditPage,
      limit: 15,
    },
    { enabled: activeTab === 'audit' },
  );

  const tripTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const trip of availableTrips) {
      map.set(trip.id, trip.title);
    }
    return map;
  }, [availableTrips]);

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
    const def = PRESET_DEFINITIONS.find((p) => p.id === presetId);
    updateDraft((prev) => ({
      ...prev,
      preset: presetId,
      rules: def?.rules ? { ...def.rules } : prev.rules,
    }));
  };

  const handleRuleChange = (op: McpPolicyOperation, mode: McpPermissionRuleMode) => {
    updateDraft((prev) => ({
      ...prev,
      preset: 'custom',
      rules: {
        ...prev.rules,
        [op]: mode,
      },
    }));
  };

  const toggleTripSelection = (tripId: string) => {
    updateDraft((prev) => ({
      ...prev,
      selectedTripIds: prev.selectedTripIds.includes(tripId)
        ? prev.selectedTripIds.filter((id) => id !== tripId)
        : [...prev.selectedTripIds, tripId],
    }));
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

  const handleDeleteAuditLog = (log: McpAuditLogItem) => {
    showConfirmDialog({
      title: 'Delete audit entry?',
      message: `Remove "${log.action}" (${log.clientName || log.clientId}) from your MCP audit history? This cannot be undone.`,
      confirmLabel: 'Delete Entry',
      cancelLabel: 'Cancel',
      destructive: true,
      tone: 'destructive',
      onConfirm: async () => {
        const currentCount = auditLogsQuery.data?.logs?.length ?? 0;
        await deleteAuditLogMutation.mutateAsync(log.id);
        if (currentCount <= 1 && auditPage > 1) {
          setAuditPage((p) => Math.max(1, p - 1));
        }
      },
    });
  };

  const handleClearAuditLogs = () => {
    const hasFilter = Boolean(auditGrantFilter || auditDecisionFilter);
    showConfirmDialog({
      title: hasFilter ? 'Clear filtered audit logs?' : 'Clear all MCP audit history?',
      message: hasFilter
        ? 'All MCP audit entries matching the active client/decision filters will be permanently deleted.'
        : 'All recorded MCP activity and security audit entries for your account will be permanently deleted.',
      confirmLabel: hasFilter ? 'Clear Filtered' : 'Clear All',
      cancelLabel: 'Cancel',
      destructive: true,
      tone: 'destructive',
      onConfirm: async () => {
        await clearAuditLogsMutation.mutateAsync({
          grantId: auditGrantFilter || undefined,
          decision: auditDecisionFilter || undefined,
        });
        setAuditPage(1);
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
    <div className="workspace-page space-y-4 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-1.5 text-xs" style={{ backgroundColor: 'var(--token-semantic-colors-surface-elevated)' }}>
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

      </div>

      <PageHeroBanner
        eyebrow="Security & Integrations"
        title="Manage AI & MCP access"
        subtitle="Manage connected assistants, choose which trips they can access, and review their activity. Sensitive operations always require approval."
        actions={
          <Button
            variant="outline"
            size="sm"
            leftIcon={<AppIcon name="refresh-cw" size={14} />}
            isLoading={activeTab === 'audit' ? auditLogsQuery.isFetching : connectionsQuery.isFetching}
            onClick={() => {
              if (activeTab === 'audit') {
                void auditLogsQuery.refetch();
              } else {
                void connectionsQuery.refetch();
              }
            }}
          >
            Refresh
          </Button>
        }
      />

      {/* Compact verified security overview */}
      <GlassCard padding="sm" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="flex min-w-0 items-center gap-3 rounded-xl p-2" style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}>
          <div className="shrink-0 rounded-lg p-2" style={{ color: 'var(--token-semantic-colors-interaction-primary-default)', backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)' }}>
            <AppIcon name="shield-check" size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <Typography variant="caption" color="textSecondary">Active AI clients</Typography>
            <Typography variant="h3" color="textPrimary" weight="bold">
              {connectionsQuery.isLoading || connectionsQuery.isError ? '—' : activeCount}
            </Typography>
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-3 rounded-xl p-2" style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}>
          <div className="shrink-0 rounded-lg p-2" style={{ color: 'var(--token-semantic-colors-interaction-primary-default)', backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)' }}>
            <AppIcon name="check-circle" size={18} />
          </div>
          <div className="min-w-0">
            <Typography variant="caption" color="textSecondary">Always-allow · selected client</Typography>
            <Typography variant="h3" color="textPrimary" weight="bold">
              {selectedConn && !connectionsQuery.isError ? alwaysAllowCount : '—'}
            </Typography>
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-3 rounded-xl p-2" style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}>
          <div className="shrink-0 rounded-lg p-2" style={{ color: 'var(--token-semantic-colors-interaction-primary-default)', backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)' }}>
            <AppIcon name="shield-check" size={18} />
          </div>
          <div className="min-w-0">
            <Typography variant="caption" color="textSecondary">High-risk safeguards</Typography>
            <Typography variant="bodySm" weight="bold" color="textPrimary">Always ask or deny</Typography>
          </div>
        </div>
      </GlassCard>

      <SegmentedTabs<'permissions' | 'audit'>
        ariaLabel="AI and MCP access views"
        appearance="primary"
        size="md"
        activeKey={activeTab}
        onChange={(nextTab) => setActiveTab(nextTab)}
        tabs={[
          {
            key: 'permissions',
            label: 'Permissions & Clients',
            count: connections.length,
            icon: 'shield-check',
          },
          {
            key: 'audit',
            label: 'Audit History',
            icon: 'clock',
          },
        ]}
      />

      {activeTab === 'permissions' && connectionsQuery.isError && connections.length > 0 ? (
        <GlassCard padding="sm" role="status">
          <Typography variant="bodySm" color="textSecondary">Latest connection status could not be refreshed. Displayed records may be stale; refresh to verify.</Typography>
        </GlassCard>
      ) : null}
      {activeTab === 'audit' && auditLogsQuery.isError && (auditLogsQuery.data?.logs?.length ?? 0) > 0 ? (
        <GlassCard padding="sm" role="status">
          <Typography variant="bodySm" color="textSecondary">Latest audit activity could not be refreshed. Displayed records may be stale.</Typography>
        </GlassCard>
      ) : null}

      {activeTab === 'permissions' ? (
        connectionsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="space-y-3 xl:col-span-4">
            <Skeleton height={120} />
            <Skeleton height={120} />
          </div>
          <div className="space-y-4 xl:col-span-8">
            <Skeleton height={340} />
          </div>
        </div>
      ) : connectionsQuery.isError && connections.length === 0 ? (
        <RetryErrorState
          title="Unable to Load AI Clients"
          message="Could not verify your connected MCP clients and permission rules."
          onRetry={() => void connectionsQuery.refetch()}
        />
      ) : connections.length === 0 ? (
        <GlassCard variant="medium" padding="lg" className="space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl" style={{ color: 'var(--token-semantic-colors-interaction-primary-default)', backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)' }}>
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
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Left rail: Connected AI clients */}
          <GlassCard padding="sm" className="min-w-0 self-start space-y-2 xl:col-span-4">
            <div className="flex items-center justify-between px-1 py-1">
              <Typography variant="h3" weight="bold" color="textPrimary">Connected clients</Typography>
              <Badge label={String(connections.length)} variant="neutral" />
            </div>
            <Typography variant="caption" color="textSecondary" className="px-1 block">Select a client to review its access.</Typography>

            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1 xl:max-h-[600px] xl:overflow-y-auto xl:pr-1">
              {connections.map((conn) => {
                const isSelected = conn.grantId === selectedConn?.grantId;
                return (
                  <GlassCard
                    key={conn.grantId}
                    variant={isSelected ? 'prominent' : 'medium'}
                    padding="md"
                    className="min-w-0 transition-colors"
                    style={{
                      borderColor: isSelected
                        ? 'var(--token-semantic-colors-interaction-primary-default)'
                        : undefined,
                      boxShadow: isSelected
                        ? '0 0 0 1px var(--token-semantic-colors-interaction-primary-default)'
                        : undefined,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          aria-label={'Manage permissions for ' + (conn.nickname || conn.clientName) + ' (' + formatGrantTag(conn.grantId) + ')'}
                          onClick={() => setSelectedGrantId(conn.grantId)}
                          className="flex min-w-0 w-full items-center gap-2 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                          <span className="shrink-0 rounded-lg p-2" style={{ backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)', color: 'var(--token-semantic-colors-interaction-primary-default)' }}><AppIcon name="shield-check" size={16} /></span>
                          <Typography as="span" variant="bodySm" weight="bold" color="textPrimary" className="min-w-0 [overflow-wrap:anywhere]">
                            {conn.nickname || conn.clientName}
                          </Typography>
                          {isSelected && <span className="ml-auto shrink-0" style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}><AppIcon name="check-circle" size={16} /></span>}
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="font-mono text-[11px]"
                            style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                          >
                            {formatGrantTag(conn.grantId)}
                          </span>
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


                    </div>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {conn.scopes.map((s) => (
                        <Badge key={s} size="sm" variant="neutral" label={s} />
                      ))}
                    </div>

                    <div
                      className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-[11px]"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        color: 'var(--token-semantic-colors-text-tertiary)',
                      }}
                    >
                      <span>Last used: {formatDateTime(conn.lastUsedAt)}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setAuditGrantFilter(conn.grantId);
                            setAuditPage(1);
                            setActiveTab('audit');
                          }}
                          className="font-semibold hover:underline"
                          style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}
                        >
                          View audit
                        </button>
                        <span>v{conn.policy.policyVersion}</span>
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
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          </GlassCard>

          {/* Right pane: Selected client policy editor */}
          <div className="min-w-0 space-y-3 xl:col-span-8">
            {selectedConn ? (
              <GlassCard variant="medium" padding="md" className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Typography variant="h3" weight="bold" color="textPrimary" className="[overflow-wrap:anywhere]">
                        {selectedConn.nickname ? `${selectedConn.nickname} · ${selectedConn.clientName}` : selectedConn.clientName}
                      </Typography>
                      <span
                        className="font-mono text-xs"
                        style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                      >
                        {formatGrantTag(selectedConn.grantId)}
                      </span>
                      <Badge
                        variant={getStatusBadgeVariant(selectedConn.status)}
                        label={selectedConn.status.toUpperCase()}
                      />
                    </div>
                    <Typography variant="caption" color="textSecondary" className="block break-all">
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
                {selectedConn.status === 'active' ? (
                  <details className="rounded-xl border px-3 py-2" style={{ borderColor: 'var(--token-semantic-colors-border-default)', backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}>
                    <summary className="cursor-pointer text-sm font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>Connection nickname</summary>
                    <div className="pt-3">
                      <ConnectionNickname key={`${selectedConn.grantId}:${selectedConn.nickname ?? ''}`} connection={selectedConn} />
                    </div>
                  </details>
                ) : null}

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
                          aria-pressed={active}
                          className="rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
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
                <details className="space-y-3 rounded-xl border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-default)' }}>
                  <summary className="cursor-pointer rounded-md">
                    <span className="inline-flex flex-wrap items-center gap-2">
                    <Typography as="span" variant="bodySm" weight="bold" color="textPrimary">
                      2. Individual operation rules
                    </Typography>
                    <Typography as="span" variant="caption" color="textSecondary">
                      {operationDescriptors.length} operations · Sensitive actions always confirm or deny
                    </Typography>
                    </span>
                  </summary>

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
                          className="flex flex-col gap-2.5 p-3 2xl:flex-row 2xl:items-center 2xl:justify-between"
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
                            className="grid shrink-0 grid-cols-3 gap-1 rounded-lg border p-1"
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
                                    aria-pressed={isSelectedMode}
                                    className="min-h-9 rounded-md px-1.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-35"
                                    style={{
                                      backgroundColor: isSelectedMode
                                        ? mode === 'deny'
                                          ? 'var(--token-semantic-colors-feedback-danger)'
                                          : mode === 'always_allow'
                                            ? 'var(--token-semantic-colors-feedback-success)'
                                            : 'var(--token-semantic-colors-interaction-primary-default)'
                                        : 'transparent',
                                      color: isSelectedMode
                                        ? 'var(--token-semantic-colors-interaction-primary-foreground)'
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
                </details>

                {/* Trip Scope */}
                <div className="space-y-3">
                  <Typography variant="bodySm" weight="bold" color="textPrimary">
                    3. Trip Scope
                  </Typography>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      aria-pressed={draftTripScopeMode === 'all'}
                      variant={draftTripScopeMode === 'all' ? 'primary' : 'outline'}
                      disabled={selectedConn.status !== 'active'}
                      onClick={() => updateDraft((prev) => ({ ...prev, tripScopeMode: 'all' }))}
                    >
                      All current &amp; future trips
                    </Button>
                    <Button
                      size="sm"
                      aria-pressed={draftTripScopeMode === 'selected'}
                      variant={draftTripScopeMode === 'selected' ? 'primary' : 'outline'}
                      disabled={selectedConn.status !== 'active'}
                      onClick={() => updateDraft((prev) => ({ ...prev, tripScopeMode: 'selected' }))}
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
                        aria-pressed={draftExpiryOption === opt.id}
                        variant={draftExpiryOption === opt.id ? 'primary' : 'outline'}
                        disabled={selectedConn.status !== 'active'}
                        onClick={() => updateDraft((prev) => ({ ...prev, expiryOption: opt.id }))}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                </div>

                {/* Save footer */}
                {selectedConn.status === 'active' ? (
                  <div
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
                    style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                  >
                    <Typography variant="caption" color="textSecondary" role="status">
                      {isDirty
                        ? 'You have unsaved permission changes.'
                        : 'Saved rules match active server policy.'}
                    </Typography>

                    <div className="flex flex-wrap gap-2">
                      {isDirty ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setDraftOverride(null)}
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
              </GlassCard>
            ) : null}
          </div>
        </div>
      )
      ) : (
      /* Audit log tab */
      <GlassCard variant="medium" padding="md" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Typography variant="h3" weight="bold" color="textPrimary">
              Activity &amp; security history
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Every tool check, auto-allowed mutation, blocked request, and policy change. Tokens and secrets are never recorded.
            </Typography>
          </div>

          <div className="flex w-full min-w-0 flex-wrap gap-2 xl:w-auto">
            <select
              aria-label="Filter by connected client"
              value={auditGrantFilter}
              onChange={(e) => {
                setAuditGrantFilter(e.target.value);
                setAuditPage(1);
              }}
              className="min-h-10 min-w-0 max-w-full rounded-lg border px-2.5 py-1.5 text-xs focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{
                borderColor: 'var(--token-semantic-colors-border-default)',
                backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              <option value="">All clients</option>
              {connections.map((c) => (
                <option key={c.grantId} value={c.grantId}>
                  {c.clientName} ({formatGrantTag(c.grantId)} · {c.status})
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
              className="min-h-10 min-w-0 max-w-full rounded-lg border px-2.5 py-1.5 text-xs focus-visible:outline-2 focus-visible:outline-offset-2"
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

            {(auditLogsQuery.data?.logs?.length ?? 0) > 0 ? (
              <Button
                variant="danger"
                size="sm"
                leftIcon={<AppIcon name="trash-2" size={13} />}
                loading={clearAuditLogsMutation.isPending}
                onClick={handleClearAuditLogs}
              >
                {auditGrantFilter || auditDecisionFilter ? 'Clear Filtered' : 'Clear History'}
              </Button>
            ) : null}
          </div>
        </div>

        {auditLogsQuery.isLoading ? (
          <Skeleton height={160} />
        ) : auditLogsQuery.isError && (auditLogsQuery.data?.logs?.length ?? 0) === 0 ? (
          <RetryErrorState
            title="Unable to Load Audit History"
            message="Could not retrieve recent MCP permission and tool events."
            onRetry={() => void auditLogsQuery.refetch()}
          />
        ) : (auditLogsQuery.data?.logs?.length ?? 0) === 0 ? (
          <div className="rounded-xl border py-8 text-center" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)', backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}>
            <div className="mx-auto mb-2 w-fit rounded-lg p-2" style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}><AppIcon name="clock" size={24} /></div>
            <Typography variant="bodySm" weight="bold" color="textPrimary">No activity to show</Typography>
            <Typography variant="caption" color="textSecondary">No MCP permission or tool events match the selected filters.</Typography>
          </div>
        ) : (
          <>
            {/* Mobile card layout */}
            <div className="space-y-2.5 xl:hidden">
              {auditLogsQuery.data!.logs.map((log) => {
                const tripLabel = log.tripId ? tripTitleMap.get(log.tripId) || log.tripId : '—';
                const errMessage = auditReason(log.metadata?.code);
                return (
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
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge size="sm" variant={getDecisionBadgeVariant(log.decision)} label={log.decision === 'allowed_by_grant' ? 'Authorized' : log.decision.replaceAll('_', ' ')} />
                        {log.decision === 'allowed_by_grant' ? (<span>Permission check only</span>) : log.outcome ? (
                          <Badge size="sm" variant={getOutcomeBadgeVariant(log.outcome)} label={log.outcome} />
                        ) : null}
                      </div>
                    </div>
                    <div style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                      {log.clientName || log.clientId}
                      {log.grantId ? ` (${formatGrantTag(log.grantId)})` : ''} · {formatDateTime(log.createdAt)}
                    </div>
                    {errMessage ? (
                      <div className="text-[11px]" style={{ color: 'var(--token-semantic-colors-feedback-danger-text)' }}>
                        {errMessage}
                      </div>
                    ) : null}
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]" style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                      <span className="truncate">Trip: {tripLabel}</span>
                      <div className="flex items-center gap-2">
                        <span className="truncate">{log.correlationId || '—'}</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete audit log ${log.action}`}
                          disabled={deleteAuditLogMutation.isPending}
                          onClick={() => handleDeleteAuditLog(log)}
                          leftIcon={<AppIcon name="trash-2" size={13} />}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden max-h-[540px] overflow-auto xl:block">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="sticky top-0" style={{ backgroundColor: 'var(--token-semantic-colors-surface-elevated)' }}>
                  <tr
                    className="border-b"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-subtle)',
                      color: 'var(--token-semantic-colors-text-tertiary)',
                    }}
                  >
                    <th className="py-2 pr-2.5 font-semibold">Time</th>
                    <th className="py-2 pr-2.5 font-semibold">Client</th>
                    <th className="py-2 pr-2.5 font-semibold">Operation / Action</th>
                    <th className="py-2 pr-2.5 font-semibold">Trip</th>
                    <th className="py-2 pr-2.5 font-semibold">Decision</th>
                    <th className="py-2 pr-2.5 font-semibold">Outcome</th>
                    <th className="py-2 pr-2.5 font-semibold">Correlation ID</th>
                    <th className="py-2 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody
                  className="divide-y"
                  style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                >
                  {auditLogsQuery.data!.logs.map((log) => {
                    const tripLabel = log.tripId ? tripTitleMap.get(log.tripId) : undefined;
                    const errMessage = auditReason(log.metadata?.code);
                    return (
                      <tr key={log.id}>
                        <td className="py-2.5 pr-3 whitespace-nowrap" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className="py-2.5 pr-3" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                          <span>{log.clientName || log.clientId}</span>
                          {log.grantId ? (
                            <span
                              className="ml-1.5 font-mono text-[11px]"
                              style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                            >
                              {formatGrantTag(log.grantId)}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                            {log.action}
                          </span>
                          <span className="ml-1.5" style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                            ({log.operation})
                          </span>
                          {errMessage ? (
                            <span
                              className="block text-[11px]"
                              style={{ color: 'var(--token-semantic-colors-feedback-danger-text)' }}
                            >
                              {errMessage}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-3 text-[11px]" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                          {tripLabel ? (
                            <span title={log.tripId || undefined} className="font-medium">
                              {tripLabel}
                            </span>
                          ) : (
                            <span className="font-mono">{log.tripId || '—'}</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge
                            size="sm"
                            variant={getDecisionBadgeVariant(log.decision)}
                            label={log.decision === 'allowed_by_grant' ? 'Authorized' : log.decision.replaceAll('_', ' ')}
                          />
                        </td>
                        <td className="py-2.5 pr-3">
                          {log.decision === 'allowed_by_grant' ? (<span>Permission check only</span>) : log.outcome ? (
                            <Badge
                              size="sm"
                              variant={getOutcomeBadgeVariant(log.outcome)}
                              label={log.outcome}
                            />
                          ) : (
                            <span style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>—</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px]" style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                          {log.correlationId || '—'}
                        </td>
                        <td className="py-2.5 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Delete audit log ${log.action}`}
                            disabled={deleteAuditLogMutation.isPending}
                            onClick={() => handleDeleteAuditLog(log)}
                            leftIcon={<AppIcon name="trash-2" size={13} />}
                          >
                            Delete
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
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
      </GlassCard>
      )}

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
              High-risk operations (member invites, modifying/deleting existing expenses, deletions, and settlement confirmations) still require explicit approval every time.
            </Typography>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
