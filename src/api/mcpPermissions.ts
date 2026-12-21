import apiClient, { type ApiResponse } from './client';

export type McpPolicyOperation =
  | 'read_trips'
  | 'add_itinerary'
  | 'add_stop'
  | 'add_expense'
  | 'manage_trip_bookings'
  | 'link_booking_to_trip'
  | 'update_itinerary_activity'
  | 'update_stop'
  | 'update_trip'
  | 'create_trip'
  | 'invite_members'
  | 'manage_expenses'
  | 'delete_trip'
  | 'settlement_confirm';

export type McpPermissionRuleMode = 'always_allow' | 'ask_first' | 'deny';
export type McpPolicyPreset = 'ask_first' | 'read_only' | 'planner' | 'custom';
export type McpTripScopeMode = 'all' | 'selected';
export type McpPolicyExpiryOption = '24h' | '30d' | 'never';

export type McpOperationRuleMap = Record<McpPolicyOperation, McpPermissionRuleMode>;

export interface McpOperationDescriptor {
  operation: McpPolicyOperation;
  label: string;
  description: string;
  defaultMode: McpPermissionRuleMode;
  allowedModes: readonly McpPermissionRuleMode[];
  riskLevel: 'low' | 'medium' | 'high';
}

export interface McpTripSummary {
  id: string;
  title: string;
  status: string;
  baseCurrency: string;
  myRole: string;
}

export interface McpConnectionPolicy {
  preset: McpPolicyPreset;
  tripScopeMode: McpTripScopeMode;
  selectedTripIds: string[];
  rules: McpOperationRuleMap;
  policyVersion: number;
  expiresAt: string | null;
  expiryOption: McpPolicyExpiryOption;
}

export interface McpConnectionItem {
  grantId: string;
  clientId: string;
  clientName: string;
  nickname?: string | null;
  status: 'active' | 'expired' | 'revoked';
  scopes: string[];
  resource: string;
  lastUsedAt: string | null;
  grantExpiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  policy: McpConnectionPolicy;
}

export interface McpAuditLogItem {
  id: string;
  clientId: string;
  clientName: string;
  grantId: string | null;
  operation: string;
  action: string;
  tripId: string | null;
  targetId: string | null;
  decision: string;
  outcome: string;
  correlationId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface McpConnectionsPayload {
  connections: McpConnectionItem[];
  availableTrips: McpTripSummary[];
  operationDescriptors: McpOperationDescriptor[];
}

export interface McpConnectionDetailPayload {
  connection: McpConnectionItem;
  availableTrips: McpTripSummary[];
  operationDescriptors: McpOperationDescriptor[];
  auditLogs: McpAuditLogItem[];
}

export interface McpPolicyUpdateInput {
  preset: McpPolicyPreset;
  rules?: Partial<McpOperationRuleMap>;
  tripScopeMode: McpTripScopeMode;
  selectedTripIds?: string[];
  expiryOption: McpPolicyExpiryOption;
  confirmExpansion?: boolean;
}

export interface McpPolicyDiffPreview {
  grantId: string;
  clientName: string;
  currentPreset: McpPolicyPreset;
  proposedPreset: McpPolicyPreset;
  currentTripScopeMode: McpTripScopeMode;
  proposedTripScopeMode: McpTripScopeMode;
  addedAlwaysAllow: McpPolicyOperation[];
  narrowedOperations: McpPolicyOperation[];
  widenedTripScope: boolean;
  extendedExpiry: boolean;
  requiresConfirmation: boolean;
  effectiveRules: McpOperationRuleMap;
  selectedTripIds: string[];
  proposedExpiresAt: string | null;
}

export interface McpAuditLogsPayload {
  logs: McpAuditLogItem[];
  totalCount: number;
  page: number;
  limit: number;
}

export const mcpPermissionsApi = {
  setConnectionNickname: (grantId: string, nickname: string | null): Promise<ApiResponse<{ nickname: string | null }>> =>
    apiClient.patch(`/mcp/connections/${encodeURIComponent(grantId)}/nickname`, { nickname }, { skipRetry: true }),

  listConnections: (): Promise<ApiResponse<McpConnectionsPayload>> =>
    apiClient.get('/mcp/connections', { skipRetry: true }),

  getConnectionDetail: (grantId: string): Promise<ApiResponse<McpConnectionDetailPayload>> =>
    apiClient.get(`/mcp/connections/${encodeURIComponent(grantId)}`, { skipRetry: true }),

  previewPolicyUpdate: (
    grantId: string,
    payload: McpPolicyUpdateInput,
  ): Promise<ApiResponse<McpPolicyDiffPreview>> =>
    apiClient.post(`/mcp/connections/${encodeURIComponent(grantId)}/permissions/preview`, payload, {
      skipRetry: true,
    }),

  updatePolicy: (
    grantId: string,
    payload: McpPolicyUpdateInput,
  ): Promise<ApiResponse<McpConnectionPolicy>> =>
    apiClient.put(`/mcp/connections/${encodeURIComponent(grantId)}/permissions`, payload, {
      skipRetry: true,
    }),

  revokeConnection: (grantId: string): Promise<ApiResponse<null>> =>
    apiClient.post(`/mcp/connections/${encodeURIComponent(grantId)}/revoke`, {}, { skipRetry: true }),

  listAuditLogs: (params?: {
    grantId?: string;
    decision?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiResponse<McpAuditLogsPayload>> =>
    apiClient.get('/mcp/audit-logs', {
      params: {
        ...(params?.grantId ? { grantId: params.grantId } : {}),
        ...(params?.decision ? { decision: params.decision } : {}),
        page: params?.page ?? 1,
        limit: params?.limit ?? 20,
      },
      skipRetry: true,
    }),

  deleteAuditLog: (logId: string): Promise<ApiResponse<{ deleted: boolean }>> =>
    apiClient.delete(`/mcp/audit-logs/${encodeURIComponent(logId)}`, { skipRetry: true }),

  clearAuditLogs: (params?: {
    grantId?: string;
    decision?: string;
  }): Promise<ApiResponse<{ deletedCount: number }>> =>
    apiClient.delete('/mcp/audit-logs', {
      params: {
        ...(params?.grantId ? { grantId: params.grantId } : {}),
        ...(params?.decision ? { decision: params.decision } : {}),
      },
      skipRetry: true,
    }),
};
