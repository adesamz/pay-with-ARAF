'use client';

import { supabaseAuthClient } from './supabase-auth';

/**
 * Customer email sign-in for ARAF's customer portal, through the Supabase Auth client. Supabase sends and checks
 * the one-time email code; ARAF then verifies the resulting Supabase access token on the server
 * (/api/customer/auth/supabase/exchange) and issues its own HttpOnly portal session. The Supabase session is used
 * for that single exchange and removed from the browser straight after. Merchant and staff sessions are not used.
 */

export class PortalAuthError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

const PORTAL_MESSAGES: Record<string, string> = {
  CODE_NOT_SENT: 'We could not send a sign-in code. Please try again.',
  CODE_INVALID: 'That code is not correct. Check the code and try again.',
  CUSTOMER_AUTH_FAILED: 'We could not sign you in with those details. Please try again.',
  SIGN_IN_UNAVAILABLE: 'Sign-in is temporarily unavailable. Please try again later.',
};

/** Customer-safe wording for sign-in failures; never includes provider or server detail. */
export function portalErrorMessage(err: unknown): string {
  if (err instanceof PortalAuthError) return PORTAL_MESSAGES[err.code] ?? 'Something went wrong. Please try again.';
  return err instanceof Error ? err.message : 'Something went wrong. Please try again.';
}

export interface PortalProfile {
  fullName?: string;
  phone?: string;
  acceptTerms?: boolean;
}

export async function sendEmailCode(email: string, profile: PortalProfile = {}): Promise<void> {
  let client;
  try {
    client = supabaseAuthClient();
  } catch {
    throw new PortalAuthError('SIGN_IN_UNAVAILABLE');
  }
  const { error } = await client.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, data: profile.fullName ? { full_name: profile.fullName } : undefined },
  });
  if (error) throw new PortalAuthError('CODE_NOT_SENT');
}

export async function verifyEmailCode(email: string, code: string, profile: PortalProfile = {}): Promise<{ csrf_token: string }> {
  let client;
  try {
    client = supabaseAuthClient();
  } catch {
    throw new PortalAuthError('SIGN_IN_UNAVAILABLE');
  }
  const { data, error } = await client.auth.verifyOtp({ email, token: code, type: 'email' });
  if (error || !data.session) throw new PortalAuthError('CODE_INVALID');
  try {
    const res = await fetch('/api/customer/auth/supabase/exchange', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${data.session.access_token}`,
      },
      body: JSON.stringify({
        full_name: profile.fullName || undefined,
        phone: profile.phone || undefined,
        accept_terms: profile.acceptTerms ?? undefined,
        accept_privacy: profile.acceptTerms ?? undefined,
      }),
    });
    const body = (await res.json().catch(() => null)) as { csrf_token?: string; error?: { code?: string } } | null;
    if (!res.ok || !body?.csrf_token) throw new PortalAuthError(body?.error?.code ?? 'CUSTOMER_AUTH_FAILED');
    return { csrf_token: body.csrf_token };
  } finally {
    await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }
}
