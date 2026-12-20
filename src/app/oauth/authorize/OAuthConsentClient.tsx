'use client';

import React, { useEffect, useId, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, type ApiResponse } from '@/api/client';
import { useAuth } from '@/features/auth/AuthContext';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { Skeleton } from '@/design-system/components/Feedback';
import { Typography } from '@/design-system/components/Typography';

interface AuthorizeContextPayload {
  clientId: string;
  clientName: string;
  redirectUri: string;
  state?: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
  resource: string;
  requestedScopes: string[];
  allowedScopes: string[];
  writesEnabled: boolean;
  invitesEnabled: boolean;
}

interface ActiveGrantItem {
  id: string;
  clientId: string;
  clientName: string;
  scopes: string[];
  resource: string;
  lastUsedAt?: string | null;
  expiresAt: string;
  createdAt: string;
}

const SCOPE_LABELS: Record<string, { title: string; detail: string }> = {
  'expenses:read': {
    title: 'Read shared expenses and balances',
    detail: 'See shared trip spending, split amounts and your settlement balances. Preview splits without saving. Excludes private expenses and receipts.',
  },
  'bookings:read': {
    title: 'Read saved trip bookings',
    detail: 'See planner providers, dates and costs without booking references. Linking requires write access and approval.',
  },
  'budget:read': {
    title: 'Check shared trip budgets',
    detail: 'See budget, spending and remaining totals for authorized trips. Requires trip read access. Private expenses are excluded.',
  },
  'status:read': {
    title: 'Check privacy preferences and sync status',
    detail: 'See your email discoverability and spending insights choices, the latest server sync result and available tools. This cannot change your settings.',
  },
  'limits:read': {
    title: 'Check your usage and remaining limits',
    detail: 'See trip, export and scan quotas. With trip read access, check remaining capacity on trips you own. Billing details are excluded.',
  },
  'connections:read': {
    title: 'See your connected apps',
    detail: 'See the names of apps connected to your Wakeru account and the permissions you granted each one.',
  },
  'trips:read': {
    title: 'Read trips, stops & itineraries',
    detail:
      'List trips you belong to, inspect stop currencies/dates, view day-by-day itineraries, and preview un-saved trip drafts.',
  },
  'trips:write': {
    title: 'Create trips, stops & activities (with per-action approval)',
    detail:
      'Prepare trip, stop, and itinerary saves that only execute after you approve each exact preview.',
  },
  'trips:invite': {
    title: 'Prepare & send member-only trip invitations (with per-action approval)',
    detail:
      'Preview trip member invitations and dispatch them only after you approve the recipient list.',
  },
};

export function OAuthConsentClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const headingId = useId();
  const scopePrefix = useId();
  const statusId = useId();

  const { user, isAuthenticated, isInitialized } = useAuth();

  const [selectedScopesOverride, setSelectedScopesOverride] = useState<{ request: string; scopes: string[] } | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<'approve' | 'deny' | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const rawQuery = searchParams.toString();

  const authorizeParams = useMemo(
    () => ({
      client_id: searchParams.get('client_id') || '',
      redirect_uri: searchParams.get('redirect_uri') || undefined,
      response_type: searchParams.get('response_type') || 'code',
      code_challenge: searchParams.get('code_challenge') || '',
      code_challenge_method: searchParams.get('code_challenge_method') || 'S256',
      scope: searchParams.get('scope') || undefined,
      state: searchParams.get('state') || undefined,
      resource: searchParams.get('resource') || undefined,
    }),
    [searchParams],
  );

  const hasAuthorizeRequest = Boolean(
    authorizeParams.client_id && authorizeParams.code_challenge,
  );

  useEffect(() => {
    if (!isInitialized || isAuthenticated) return;
    const nextUrl = rawQuery ? `/oauth/authorize?${rawQuery}` : '/oauth/authorize';
    router.replace(`/login?next=${encodeURIComponent(nextUrl)}`);
  }, [isInitialized, isAuthenticated, rawQuery, router]);

  const grantsQuery = useQuery({
    queryKey: ['mcp', 'oauth', 'grants'],
    enabled: isInitialized && isAuthenticated,
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<{ grants: ActiveGrantItem[] }>>(
        '/mcp/oauth/grants',
        { skipRetry: true },
      );
      return res.data?.grants || [];
    },
  });

  const contextQuery = useQuery({
    queryKey: ['mcp', 'oauth', 'context', rawQuery],
    enabled: isInitialized && isAuthenticated && hasAuthorizeRequest,
    retry: false,
    queryFn: async () => {
      const query = new URLSearchParams();
      Object.entries(authorizeParams).forEach(([k, v]) => {
        if (typeof v === 'string' && v.length > 0) {
          query.set(k, v);
        }
      });
      const res = await apiClient.get<ApiResponse<AuthorizeContextPayload>>(
        `/mcp/oauth/context?${query.toString()}`,
        { skipRetry: true },
      );
      return res.data || null;
    },
  });

  const context = contextQuery.data ?? null;
  const grants = grantsQuery.data ?? [];
  const defaultScopes = context?.allowedScopes.filter(scope => scope !== 'connections:read' && scope !== 'limits:read' && scope !== 'status:read' && scope !== 'budget:read' && scope !== 'bookings:read' && scope !== 'expenses:read') ?? [];
  const selectedScopes = selectedScopesOverride?.request === rawQuery
    ? selectedScopesOverride.scopes.filter(scope => context?.allowedScopes.includes(scope))
    : defaultScopes;
  const loading = grantsQuery.isLoading || (hasAuthorizeRequest && contextQuery.isLoading);
  const queryError =
    contextQuery.error instanceof Error
      ? contextQuery.error.message
      : grantsQuery.error instanceof Error
        ? grantsQuery.error.message
        : null;
  const errorMsg = actionError || queryError;

  const handleToggleScope = (scope: string) => {
    const base = selectedScopes;
    setSelectedScopesOverride({
      request: rawQuery,
      scopes: base.includes(scope) ? base.filter((s) => s !== scope) : [...base, scope],
    });
  };

  const handleDecision = async (decision: 'approve' | 'deny') => {
    if (!context || submitting) return;
    if (decision === 'approve' && selectedScopes.length === 0) {
      setActionError('Select at least one permission scope to authorize access.');
      return;
    }

    if (decision === 'approve' && (selectedScopes.includes('budget:read') || selectedScopes.includes('bookings:read') || selectedScopes.includes('expenses:read')) && !selectedScopes.includes('trips:read')) {
      setActionError('Select trip read access or remove budget, booking and expense access.');
      return;
    }
    setSubmitting(decision);
    setActionError(null);
    try {
      const res = await apiClient.post<ApiResponse<{ redirectUrl: string }>>(
        '/mcp/oauth/decision',
        {
          decision,
          approvedScopes: selectedScopes,
          authorizeParams,
        },
        { skipRetry: true },
      );
      const redirectUrl = res.data?.redirectUrl;
      if (!redirectUrl) {
        throw new Error('Authorization server did not return a redirect URL.');
      }
      window.location.assign(redirectUrl);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Authorization decision failed.';
      setActionError(msg);
      showToast.error('Authorization Error', msg);
      setSubmitting(null);
    }
  };

  const handleRevokeGrant = async (grantId: string) => {
    if (revokingId) return;
    setRevokingId(grantId);
    try {
      await apiClient.post(`/mcp/oauth/grants/${encodeURIComponent(grantId)}/revoke`, {});
      await queryClient.invalidateQueries({ queryKey: ['mcp', 'oauth', 'grants'] });
      showToast.success('Access Revoked', 'The AI client session has been revoked.');
    } catch (err) {
      showToast.fromError(err, 'Could not revoke access');
    } finally {
      setRevokingId(null);
    }
  };

  if (!isInitialized || !isAuthenticated) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 space-y-4">
        <Skeleton height={48} />
        <Skeleton height={280} />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-10 space-y-6">
      <Card variant="outlined" padding="lg" className="space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <Badge variant="info" size="sm" label="Wakeru MCP OAuth 2.1" />
            <h1
              id={headingId}
              className="text-2xl font-bold tracking-tight"
              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
            >
              Connect AI Client to Wakeru
            </h1>
            <Typography variant="caption" color="textSecondary">
              Signed in as{' '}
              <span className="font-semibold">
                {user?.displayName || user?.email || 'Wakeru Traveler'}
              </span>
              {user?.email ? ` (${user.email})` : ''}
            </Typography>
          </div>
          <span
            className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl"
            style={{
              backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
              color: 'var(--token-semantic-colors-interaction-primary-default)',
            }}
            aria-hidden="true"
          >
            <AppIcon name="shield" size={20} />
          </span>
        </div>

        <div id={statusId} role="status" aria-live="polite">
          {errorMsg ? (
            <div
              className="rounded-xl border px-3.5 py-2.5 text-sm font-medium"
              style={{
                borderColor: 'var(--token-semantic-colors-feedback-danger-border)',
                backgroundColor:
                  'var(--token-semantic-colors-feedback-danger-background)',
                color: 'var(--token-semantic-colors-feedback-danger-text)',
              }}
            >
              {errorMsg}
            </div>
          ) : null}
        </div>

        {loading ? (
          <div className="space-y-3">
            <Skeleton height={64} />
            <Skeleton height={96} />
          </div>
        ) : context ? (
          <form
            method="POST"
            aria-labelledby={headingId}
            onSubmit={(e) => {
              e.preventDefault();
              void handleDecision('approve');
            }}
            className="space-y-5"
          >
            <div
              className="rounded-xl border p-3.5 space-y-1.5 text-xs"
              style={{
                borderColor: 'var(--token-semantic-colors-border-default)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                color: 'var(--token-semantic-colors-text-secondary)',
              }}
            >
              <p>
                <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                  Client:
                </strong>{' '}
                {context.clientName} (<code>{context.clientId}</code>)
              </p>
              <p className="break-all">
                <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                  Redirect URI:
                </strong>{' '}
                {context.redirectUri}
              </p>
              <p className="break-all">
                <strong style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                  MCP Resource:
                </strong>{' '}
                {context.resource}
              </p>
            </div>

            <fieldset className="space-y-3 border-0 p-0 m-0">
              <legend
                className="text-sm font-semibold mb-2"
                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
              >
                Requested Permissions
              </legend>
              <div className="space-y-2.5">
                {context.allowedScopes.map((scope) => {
                  const info = SCOPE_LABELS[scope] || {
                    title: scope,
                    detail: 'Scoped access to Wakeru MCP.',
                  };
                  const checkboxId = `${scopePrefix}-${scope}`;
                  const checked = selectedScopes.includes(scope);
                  return (
                    <div
                      key={scope}
                      className="flex min-h-12 items-start gap-3 rounded-xl border p-3"
                      style={{
                        borderColor:
                          'var(--token-semantic-colors-border-default)',
                        backgroundColor:
                          'var(--token-semantic-colors-surface-raised)',
                      }}
                    >
                      <input
                        id={checkboxId}
                        name="approvedScopes"
                        type="checkbox"
                        value={scope}
                        checked={checked}
                        onChange={() => handleToggleScope(scope)}
                        className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-emerald-600 focus-visible:outline-2 focus-visible:outline-offset-2"
                      />
                      <label
                        htmlFor={checkboxId}
                        className="flex-1 cursor-pointer space-y-0.5"
                      >
                        <span
                          className="block text-sm font-semibold"
                          style={{
                            color: 'var(--token-semantic-colors-text-primary)',
                          }}
                        >
                          {info.title}{' '}
                          <code className="text-xs font-mono opacity-80">
                            ({scope})
                          </code>
                        </span>
                        <span
                          className="block text-xs"
                          style={{
                            color: 'var(--token-semantic-colors-text-secondary)',
                          }}
                        >
                          {info.detail}
                        </span>
                      </label>
                    </div>
                  );
                })}
              </div>
            </fieldset>

            {!context.writesEnabled || !context.invitesEnabled ? (
              <p
                className="rounded-xl border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                {!context.writesEnabled && !context.invitesEnabled
                  ? 'Read-only & draft mode: writing trips/stops/activities and sending invitations are currently disabled on this server.'
                  : !context.writesEnabled
                    ? 'Trip write tools are currently disabled on this server.'
                    : 'Direct trip invitation tools are currently disabled on this server.'}
              </p>
            ) : (
              <p
                className="rounded-xl border px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                Write and invitation tools require your separate confirmation for each action before saving or notifying anyone.
              </p>
            )}

            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                size="md"
                disabled={submitting !== null}
                onClick={() => void handleDecision('deny')}
              >
                {submitting === 'deny' ? 'Denying...' : 'Deny'}
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={submitting === 'approve'}
                disabled={submitting !== null}
              >
                Approve access
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-2 text-sm" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
            <p>
              No pending OAuth authorization request parameters were provided in the
              URL. Connect via your MCP client pointing to{' '}
              <code>/mcp</code> to launch this consent screen automatically.
            </p>
          </div>
        )}
      </Card>

      <Card variant="outlined" padding="lg" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Typography variant="subtitle" weight="bold" color="textPrimary">
            Active MCP Connections ({grants.length})
          </Typography>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void grantsQuery.refetch()}
          >
            Refresh
          </Button>
        </div>
        {grants.length === 0 ? (
          <Typography variant="caption" color="textSecondary">
            No active AI client connections for this account.
          </Typography>
        ) : (
          <div className="space-y-2">
            {grants.map((g) => (
              <div
                key={g.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
                style={{ borderColor: 'var(--token-semantic-colors-border-default)' }}
              >
                <div className="min-w-0 space-y-0.5">
                  <Typography variant="bodySm" weight="semibold" color="textPrimary">
                    {g.clientName}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    Scopes: {g.scopes.join(', ')} · Expires{' '}
                    {new Date(g.expiresAt).toLocaleDateString()}
                  </Typography>
                </div>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  loading={revokingId === g.id}
                  onClick={() => void handleRevokeGrant(g.id)}
                >
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </main>
  );
}
