import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  mcpPermissionsApi,
  type McpPolicyUpdateInput,
} from '@/api/mcpPermissions';
import { useAuth } from '@/features/auth/AuthContext';
import { showToast } from '@/stores/toast.store';
import { queryKeys } from './queryKeys';

export function useMcpConnections() {
  const { isAuthenticated, isInitialized } = useAuth();
  return useQuery({
    queryKey: queryKeys.mcp.connections(),
    enabled: isInitialized && isAuthenticated,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
    retry: false,
    queryFn: async () => {
      const res = await mcpPermissionsApi.listConnections();
      return (
        res.data || {
          connections: [],
          availableTrips: [],
          operationDescriptors: [],
        }
      );
    },
  });
}

export function useMcpAuditLogs(
  filters: {
    grantId?: string;
    decision?: string;
    page?: number;
    limit?: number;
  },
  options?: { enabled?: boolean },
) {
  const { isAuthenticated, isInitialized } = useAuth();
  return useQuery({
    queryKey: queryKeys.mcp.auditLogs(filters),
    enabled: isInitialized && isAuthenticated && (options?.enabled ?? true),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
    retry: false,
    queryFn: async () => {
      const res = await mcpPermissionsApi.listAuditLogs(filters);
      return (
        res.data || {
          logs: [],
          totalCount: 0,
          page: 1,
          limit: 20,
        }
      );
    },
  });
}

export function usePreviewMcpPolicy() {
  return useMutation({
    mutationFn: async ({
      grantId,
      payload,
    }: {
      grantId: string;
      payload: McpPolicyUpdateInput;
    }) => {
      const res = await mcpPermissionsApi.previewPolicyUpdate(grantId, payload);
      return res.data!;
    },
  });
}

export function useUpdateMcpPolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      grantId,
      payload,
    }: {
      grantId: string;
      payload: McpPolicyUpdateInput;
    }) => {
      const res = await mcpPermissionsApi.updatePolicy(grantId, payload);
      return res.data!;
    },
    onSuccess: async (_data, vars) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.mcp.connections() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.mcp.connectionDetail(vars.grantId) }),
        queryClient.invalidateQueries({ queryKey: ['mcp', 'auditLogs'] }),
      ]);
      showToast.success('Permissions Updated', 'AI & MCP access rules have been saved.');
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Unable to save MCP policy.';
      showToast.error('Update Failed', msg);
    },
  });
}

export function useRevokeMcpConnection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (grantId: string) => {
      await mcpPermissionsApi.revokeConnection(grantId);
      return grantId;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.mcp.connections() }),
        queryClient.invalidateQueries({ queryKey: ['mcp', 'auditLogs'] }),
      ]);
      showToast.success(
        'AI Client Disconnected',
        'Access revoked immediately. Any pending actions were cancelled.',
      );
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Failed to revoke connection.';
      showToast.error('Revoke Failed', msg);
    },
  });
}
