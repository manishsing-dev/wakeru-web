import { getUpstreamApiBaseUrl } from './wakeruApiClient';

export type PublicHealthEndpoint = '/health' | '/readiness' | '/ws-health';
const headers = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

function publicRevision(value: unknown): string | null {
  // Expose only a public Git object identifier, never arbitrary env text.
  return typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value) ? value.toLowerCase() : null;
}

function unavailable(endpoint: PublicHealthEndpoint, frontendRevision: string | null) {
  return new Response(JSON.stringify({
    success: false, status: endpoint === '/readiness' ? 'not_ready' : 'unreachable',
    error: { code: 'UPSTREAM_UNAVAILABLE', message: 'The Wakeru backend is not ready yet.' },
    frontendRevision, backendRevision: null,
  }), { status: 503, headers });
}

/** Public backend probe. Never forwards cookies/authorization or raw upstream
 * loading HTML; a 200 from a hosting splash page is NOT a readiness signal. */
export async function proxyPublicHealthCheck(endpoint: PublicHealthEndpoint): Promise<Response> {
  const frontendRevision = publicRevision(process.env.VERCEL_GIT_COMMIT_SHA);
  try {
    const origin = new URL(getUpstreamApiBaseUrl()).origin;
    const upstream = await fetch(`${origin}${endpoint}`, {
      method: 'GET', headers: { Accept: 'application/json' }, cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
    const payload: unknown = await upstream.json().catch(() => null);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return unavailable(endpoint, frontendRevision);
    const record = payload as Record<string, unknown>;
    const expected = endpoint === '/readiness' ? 'ready' : 'healthy';
    if (upstream.ok && record.status !== expected) return unavailable(endpoint, frontendRevision);
    // Only server probe contracts and validated public revisions are needed by
    // clients. Do not expose hosting error bodies, headers, or environment data.
    const dependencies: Record<string, string> = {};
    if (record.dependencies && typeof record.dependencies === 'object' && !Array.isArray(record.dependencies)) {
      for (const key of ['coreDb', 'marketplaceDb', 'redis']) {
        const state = (record.dependencies as Record<string, unknown>)[key];
        if (typeof state === 'string' && ['ready','degraded','unavailable'].includes(state)) dependencies[key] = state;
      }
    }
    return new Response(JSON.stringify({
      status: upstream.ok ? expected : (endpoint === '/readiness' ? 'not_ready' : 'unreachable'),
      ...(Object.keys(dependencies).length ? { dependencies } : {}),
      ...(typeof record.uptime === 'number' && Number.isFinite(record.uptime) ? { uptime: record.uptime } : {}),
      ...(typeof record.onlineUsers === 'number' && Number.isFinite(record.onlineUsers) ? { onlineUsers: record.onlineUsers } : {}),
      ...(typeof record.version === 'string' && /^\d+\.\d+\.\d+$/.test(record.version) ? { version: record.version } : {}),
      frontendRevision, backendRevision: publicRevision(record.revision),
    }), { status: upstream.ok ? upstream.status : 503, headers });
  } catch {
    return unavailable(endpoint, frontendRevision);
  }
}
