import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Checkout ownership decisions. Pure functions: the API calls them inside its transactions, and they are
 * tested here without a database.
 *
 * A checkout session created with a `customer_reference` is "linked". It is visible and openable only by a
 * visitor who has consumed the single-use link token for that exact session, partner and environment, and
 * who is authenticated as the customer account. Until a customer account layer exists, no link can be
 * consumed, so linked sessions fail closed.
 */

function sha256Of(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Only the hash of a link token is stored. The raw token is never persisted. */
export function linkTokenHash(token: string): string {
  return sha256Of(token);
}

function hexEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

export type LinkRefusal = 'SIGN_IN_REQUIRED' | 'LINK_TOKEN_INVALID' | 'LINK_TOKEN_EXPIRED' | 'LINK_TOKEN_USED' | 'WRONG_SESSION';

export interface LinkState {
  id: string;
  partnerId: string;
  environment: string;
  customerReference: string | null;
  linkTokenHash: string | null;
  linkTokenExpiresAt: Date | null;
  linkConsumedAt: Date | null;
}

export interface LinkAttempt {
  sessionId: string;
  partnerId: string;
  environment: string;
  token: string | null;
  accountAuthenticated: boolean;
  now: Date;
}

/** Decide whether a link token may be consumed. Order matters: authentication is checked first. */
export function decideLinkConsumption(state: LinkState, attempt: LinkAttempt): { ok: true } | { ok: false; reason: LinkRefusal } {
  if (!attempt.accountAuthenticated) return { ok: false, reason: 'SIGN_IN_REQUIRED' };
  if (state.id !== attempt.sessionId || state.partnerId !== attempt.partnerId || state.environment !== attempt.environment) {
    return { ok: false, reason: 'WRONG_SESSION' };
  }
  if (!state.customerReference || !state.linkTokenHash || !attempt.token) return { ok: false, reason: 'LINK_TOKEN_INVALID' };
  if (!hexEqual(linkTokenHash(attempt.token), state.linkTokenHash)) return { ok: false, reason: 'LINK_TOKEN_INVALID' };
  if (state.linkConsumedAt) return { ok: false, reason: 'LINK_TOKEN_USED' };
  if (!state.linkTokenExpiresAt || state.linkTokenExpiresAt.getTime() <= attempt.now.getTime()) return { ok: false, reason: 'LINK_TOKEN_EXPIRED' };
  return { ok: true };
}

export type OpenDecision = 'allow' | 'sign_in_required' | 'session_in_use';

/**
 * Opening a checkout issues a browser session. Only the holder of that browser session may re-open it.
 * An unauthenticated visitor must never revoke another visitor's active session.
 */
export function decideOpen(input: { linked: boolean; cookieMatchesSession: boolean; activeSessionExists: boolean }): OpenDecision {
  if (input.linked && !input.cookieMatchesSession) return 'sign_in_required';
  if (!input.linked && input.activeSessionExists && !input.cookieMatchesSession) return 'session_in_use';
  return 'allow';
}

/** Linked sessions reveal nothing (not even the order reference) to a visitor without the session cookie. */
export function summaryVisibility(input: { linked: boolean; cookieMatchesSession: boolean }): 'full' | 'generic' {
  return input.linked && !input.cookieMatchesSession ? 'generic' : 'full';
}

