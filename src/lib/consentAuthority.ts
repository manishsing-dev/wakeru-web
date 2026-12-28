import { getActiveQueryScope, getActiveQueryScopeRevision } from './queryScope';
import type { IUpdateUserConsentPayload, IUserConsentState } from '../api/users';
import { OPTIONAL_CONSENT_DESCRIPTORS } from './consent';

/** A consent choice belongs to the exact verified account/session, never the device. */
export function captureConsentAuthority(userId: string | null | undefined) {
  const scope = getActiveQueryScope();
  const revision = getActiveQueryScopeRevision();
  const ready = Boolean(userId && scope.userId === userId && scope.userId !== 'anon');
  function assertCurrent() {
    const current = getActiveQueryScope();
    if (!ready || current.userId !== scope.userId || current.region !== scope.region ||
        getActiveQueryScopeRevision() !== revision) {
      throw new Error('Your account session changed. Reopen privacy settings before saving.');
    }
  }
  return { scope, revision, ready, assertCurrent };
}

/** No success UI on an empty, contradictory, or malformed server acknowledgment. */
export function requireConsentReceipt(consent: IUserConsentState | null | undefined, payload?: IUpdateUserConsentPayload): IUserConsentState {
  if (!consent || consent.essential !== true || typeof consent.hasRecordedDecision !== 'boolean' ||
      !['default', 'banner', 'settings'].includes(consent.source) ||
      OPTIONAL_CONSENT_DESCRIPTORS.some(({ key }) => typeof consent[key] !== 'boolean')) {
    throw new Error('Consent settings could not be verified. Please retry.');
  }
  if (payload && (!consent.hasRecordedDecision || (payload.source && consent.source !== payload.source) ||
      OPTIONAL_CONSENT_DESCRIPTORS.some(({ key }) => payload[key] !== undefined && payload[key] !== consent[key]))) {
    throw new Error('Consent save could not be confirmed. Refresh before retrying.');
  }
  return consent;
}
