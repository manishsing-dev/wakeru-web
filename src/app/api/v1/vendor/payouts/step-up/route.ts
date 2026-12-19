import { NextRequest } from 'next/server';
import {
  PAYOUT_STEPUP_COOKIE,
  buildCookieHeader,
  getSessionTokensFromRequest,
  signStepUpToken,
} from '@/server/auth';
import { callWakeruUpstream, getUpstreamPayload, isRecord } from '@/server/wakeruApiClient';
import { jsonError } from '@/server/response';

/**
 * POST /api/v1/vendor/payouts/step-up
 * Server-side step-up verification prior to mutating VendorPayoutAccount.
 * Requires either:
 *  - `password` re-verified upstream against `/vendor/login` for the current vendor email, OR
 *  - `idToken` re-verified upstream against `/auth/login` matching the current user email, OR
 *  - when passwordless SSO is active, exact `confirmEmail` match against live upstream identity + `confirmPhrase === 'CONFIRM'`.
 */
export async function POST(req: NextRequest) {
  const { accessToken, vendorToken, regionCode } = getSessionTokensFromRequest(req);
  if (!accessToken && !vendorToken) {
    return jsonError('UNAUTHORIZED', 'Authentication required for payout step-up verification', 401);
  }

  const vendorRes = await callWakeruUpstream('/vendor/me', {
    method: 'GET',
    accessToken,
    vendorToken,
    regionCode,
  });

  if (vendorRes.status >= 400 || !vendorRes.data?.success) {
    return jsonError('UNAUTHORIZED', 'Valid vendor session required for step-up verification', 401);
  }

  const rawProfile = getUpstreamPayload(vendorRes.data);
  const vendorProfile = isRecord(rawProfile.vendor) ? rawProfile.vendor : rawProfile;
  const vendorId = vendorProfile?.id || vendorProfile?.vendorId;
  const vendorEmail = typeof vendorProfile.email === 'string'
    ? vendorProfile.email.trim().toLowerCase()
    : '';
  const vendorMongoUserId = typeof vendorProfile.mongoUserId === 'string'
    ? vendorProfile.mongoUserId.trim()
    : '';
  const isLinkedAccount = Boolean(vendorMongoUserId);

  if (typeof vendorId !== 'string' || !vendorId) {
    return jsonError('UNAUTHORIZED', 'Vendor identity could not be verified', 401);
  }

  const body = await req.json().catch(() => ({}));
  let verified = false;
  let failureMessage =
    'Step-up verification failed. Verify with your Wakeru account, confirm your registered vendor email and type CONFIRM, or provide your standalone partner password.';

  if (body.idToken) {
    const authRes = await callWakeruUpstream('/auth/login', {
      method: 'POST',
      body: { idToken: body.idToken },
      regionCode,
    });
    const authPayload = getUpstreamPayload(authRes.data);
    if (authRes.status < 400 && authRes.data?.success && authPayload.requires2FA === true) {
      failureMessage =
        'Two-factor authentication is enabled on this account. Confirm your registered email and type CONFIRM below to finish payout step-up.';
    } else {
      const authUser = authPayload.user;
      const authEmail =
        isRecord(authUser) && typeof authUser.email === 'string'
          ? authUser.email.trim().toLowerCase()
          : '';
      const authUid =
        isRecord(authUser)
          ? String(authUser._id || authUser.id || authUser.firebaseUid || '').trim()
          : '';
      const emailMatches = !vendorEmail || (Boolean(authEmail) && authEmail === vendorEmail);
      const uidMatches = Boolean(vendorMongoUserId && authUid && authUid === vendorMongoUserId);
      if (
        authRes.status < 400 &&
        authRes.data?.success &&
        isRecord(authUser) &&
        (emailMatches || uidMatches)
      ) {
        verified = true;
      } else if (authRes.status < 400 && authRes.data?.success && isRecord(authUser)) {
        failureMessage = 'The verified account does not match this partner account.';
      }
    }
  } else if (body.password && vendorEmail) {
    const loginRes = await callWakeruUpstream('/vendor/login', {
      method: 'POST',
      body: { email: vendorEmail, password: String(body.password) },
      regionCode,
    });
    if (loginRes.status < 400 && loginRes.data?.success) {
      verified = true;
    } else if (isLinkedAccount) {
      failureMessage =
        'This partner account is linked to your Wakeru traveler/Google login and does not use a separate partner password. Verify with your Wakeru account password, Google sign-in, or confirm your registered email and type CONFIRM.';
    } else {
      failureMessage = 'Invalid partner password. Try again or use another verification method.';
    }
  } else if (
    body.confirmEmail &&
    String(body.confirmEmail).trim().toLowerCase() === vendorEmail &&
    String(body.confirmPhrase || '').trim().toUpperCase() === 'CONFIRM'
  ) {
    verified = true;
  }

  if (!verified) {
    return jsonError('STEP_UP_FAILED', failureMessage, 403);
  }

  const signed = signStepUpToken(String(vendorId));
  const headers = new Headers({
    'Content-Type': 'application/json',
    'X-Region-Code': regionCode,
  });
  for (const c of vendorRes.setCookieHeaders) {
    headers.append('Set-Cookie', c);
  }
  headers.append('Set-Cookie', buildCookieHeader(PAYOUT_STEPUP_COOKIE, signed, 5 * 60, true));

  return new Response(
    JSON.stringify({
      success: true,
      data: { verified: true, expiresInSeconds: 300 },
    }),
    { status: 200, headers },
  );
}
