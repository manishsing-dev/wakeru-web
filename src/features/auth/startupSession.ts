export type StartupPhase =
  | 'checking_session'
  | 'waiting_for_server'
  | 'verifying_session'
  | 'ready'
  | 'unauthenticated'
  | 'reauthentication_required'
  | 'error';

export type StartupFailedStep = 'readiness' | 'session';

export interface ReadinessProbeResult {
  ready: boolean;
  status: number;
  detail?: string;
}

export interface StartupTimeouts {
  profileTimeoutMs: number;
  readinessTimeoutMs: number;
  readinessWindowMs: number;
  readinessPollIntervalMs: number;
}

export const DEFAULT_STARTUP_TIMEOUTS: StartupTimeouts = {
  profileTimeoutMs: 8_000,
  readinessTimeoutMs: 4_000,
  readinessWindowMs: 28_000,
  readinessPollIntervalMs: 1_500,
};

export const MANUAL_RETRY_TIMEOUTS: StartupTimeouts = {
  profileTimeoutMs: 8_000,
  readinessTimeoutMs: 4_000,
  readinessWindowMs: 20_000,
  readinessPollIntervalMs: 1_000,
};

export type StartupSessionOutcome =
  | { kind: 'authenticated'; payload: Record<string, unknown> }
  | { kind: 'unauthenticated' }
  | { kind: 'reauthentication_required' }
  | { kind: 'aborted' }
  | { kind: 'error'; failedStep: StartupFailedStep; message: string };

export interface ResolveStartupSessionDeps {
  loadProfile: (signal: AbortSignal) => Promise<Record<string, unknown>>;
  probeReadiness: (signal: AbortSignal) => Promise<ReadinessProbeResult>;
  onPhaseChange?: (phase: StartupPhase, detail?: string) => void;
  signal?: AbortSignal;
  timeouts?: Partial<StartupTimeouts>;
}

function createScopedSignal(
  parentSignal: AbortSignal | undefined,
  timeoutMs: number,
) {
  const controller = new AbortController();
  let timedOut = false;

  const onParentAbort = () => {
    controller.abort(parentSignal?.reason);
  };

  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort(parentSignal.reason);
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    const timeoutErr = new Error(`Request timed out after ${timeoutMs}ms`);
    timeoutErr.name = 'TimeoutError';
    controller.abort(timeoutErr);
  }, timeoutMs);

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (parentSignal) {
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    },
  };
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) {
    return Promise.resolve(false);
  }
  if (ms <= 0) {
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isAuthRejectionError(err: unknown): boolean {
  if (err && typeof err === 'object' && 'status' in err) {
    const status = Number((err as { status?: unknown }).status);
    return status === 401 || status === 403;
  }
  return false;
}

// This exact server-side configuration response cannot recover by polling
// readiness. It is not proof that the user's existing session is revoked.
function isRefreshConfigurationUnavailable(err: unknown): boolean {
  return !!err && typeof err === 'object' && 'status' in err && 'code' in err &&
    Number(err.status) === 503 && err.code === 'REFRESH_COORDINATION_NOT_CONFIGURED';
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message?: unknown }).message || '').trim();
    if (msg) return msg;
  }
  return fallback;
}

async function runWithTimeout<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  parentSignal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<T> {
  const scoped = createScopedSignal(parentSignal, timeoutMs);
  try {
    return await fn(scoped.signal);
  } finally {
    scoped.cleanup();
  }
}

/**
 * Separates backend readiness probing from session loading within bounded timeouts
 * so warm starts stay single-hop, cold starts recover automatically without reloads,
 * and prolonged outages terminate cleanly in an actionable retry state.
 */
export async function resolveStartupSession(
  deps: ResolveStartupSessionDeps,
): Promise<StartupSessionOutcome> {
  const timeouts: StartupTimeouts = {
    ...DEFAULT_STARTUP_TIMEOUTS,
    ...deps.timeouts,
  };
  const { signal, loadProfile, probeReadiness, onPhaseChange } = deps;

  if (signal?.aborted) {
    return { kind: 'aborted' };
  }

  onPhaseChange?.('checking_session');
  try {
    const payload = await runWithTimeout(
      loadProfile,
      signal,
      timeouts.profileTimeoutMs,
    );
    if (signal?.aborted) {
      return { kind: 'aborted' };
    }
    return { kind: 'authenticated', payload };
  } catch (initialErr) {
    if (signal?.aborted) {
      return { kind: 'aborted' };
    }
    if (isAuthRejectionError(initialErr)) {
      return { kind: 'unauthenticated' };
    }
    if (isRefreshConfigurationUnavailable(initialErr)) {
      return { kind: 'reauthentication_required' };
    }
  }

  // Initial /auth/me hit a timeout, network error, or 5xx: wait on /api/readiness within a bounded window.
  onPhaseChange?.('waiting_for_server');
  const windowStart = Date.now();
  let serverReady = false;
  let lastReadinessDetail: string | undefined;

  while (!signal?.aborted) {
    const elapsed = Date.now() - windowStart;
    const remaining = timeouts.readinessWindowMs - elapsed;
    if (remaining < 1_000 && lastReadinessDetail) {
      break;
    }
    if (remaining <= 0) {
      break;
    }
    const probeTimeout = Math.min(
      timeouts.readinessTimeoutMs,
      Math.max(1_000, remaining),
    );
    try {
      const probe = await runWithTimeout(probeReadiness, signal, probeTimeout);
      if (probe.ready) {
        serverReady = true;
        break;
      }
      lastReadinessDetail =
        probe.detail || `Server responded with status ${probe.status}.`;
    } catch (probeErr) {
      if (signal?.aborted) {
        return { kind: 'aborted' };
      }
      const errMsg = extractErrorMessage(probeErr, 'Backend readiness check failed.');
      lastReadinessDetail = /timed out/i.test(errMsg)
        ? `Server readiness timed out after ${Math.round(timeouts.readinessWindowMs / 1000)}s.`
        : errMsg;
    }

    const postRemaining = timeouts.readinessWindowMs - (Date.now() - windowStart);
    if (postRemaining <= 0) {
      break;
    }
    const slept = await abortableSleep(
      Math.min(timeouts.readinessPollIntervalMs, postRemaining),
      signal,
    );
    if (!slept) {
      return { kind: 'aborted' };
    }
  }

  if (signal?.aborted) {
    return { kind: 'aborted' };
  }

  if (!serverReady) {
    return {
      kind: 'error',
      failedStep: 'readiness',
      message:
        lastReadinessDetail ||
        'The Wakeru server did not become ready in time. Select Check again to retry.',
    };
  }

  onPhaseChange?.('verifying_session');
  let lastSessionErr: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (signal?.aborted) {
      return { kind: 'aborted' };
    }
    try {
      const payload = await runWithTimeout(
        loadProfile,
        signal,
        timeouts.profileTimeoutMs,
      );
      if (signal?.aborted) {
        return { kind: 'aborted' };
      }
      return { kind: 'authenticated', payload };
    } catch (sessionErr) {
      if (signal?.aborted) {
        return { kind: 'aborted' };
      }
      if (isAuthRejectionError(sessionErr)) {
        return { kind: 'unauthenticated' };
      }
      if (isRefreshConfigurationUnavailable(sessionErr)) {
        return { kind: 'reauthentication_required' };
      }
      lastSessionErr = sessionErr;
      if (attempt === 0) {
        const slept = await abortableSleep(750, signal);
        if (!slept) {
          return { kind: 'aborted' };
        }
      }
    }
  }

  return {
    kind: 'error',
    failedStep: 'session',
    message: extractErrorMessage(
      lastSessionErr,
      'The server is awake, but we could not verify your session. Select Check again to retry.',
    ),
  };
}
