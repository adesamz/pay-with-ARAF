import { NextRequest, NextResponse } from 'next/server';

const COOKIE = 'araf_dd_oauth';

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code') ?? '';
  const state = req.nextUrl.searchParams.get('state') ?? '';
  const raw = req.cookies.get(COOKIE)?.value;
  let tx: { state?: string; nonce?: string; returnTo?: string } | null = null;
  try { tx = raw ? JSON.parse(raw) : null; } catch { tx = null; }

  if (!code || !state || !tx?.state || !tx?.nonce || tx.state !== state) {
    const res = NextResponse.redirect(new URL('/account?error=dd_auth_failed', req.url));
    res.cookies.delete(COOKIE);
    return res;
  }

  const apiBase = process.env.ARAF_API_URL ?? 'http://localhost:4000';
  const callbackUrl = process.env.ARAF_DD_HANDOFF_CALLBACK_URL ?? '';
  const clientId = process.env.ARAF_DD_HANDOFF_CLIENT_ID ?? '';
  const r = await fetch(`${apiBase}/api/customer/auth/dear-daily/exchange`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, state, nonce: tx.nonce, redirect_uri: callbackUrl, client_id: clientId }),
  });

  const data = (await r.json().catch(() => ({}))) as { return_to?: string; ok?: boolean; error?: { code?: string } };
  if (!r.ok) {
    const err = (data as any)?.error?.code ?? 'dd_auth_failed';
    const to = (err === 'ACCOUNT_LINK_REQUIRED' || err === 'CONFLICT') ? '/account?error=link_required' : '/account?error=dd_auth_failed';
    const res = NextResponse.redirect(new URL(to, req.url));
    res.cookies.delete(COOKIE);
    return res;
  }

  const returnTo = typeof data.return_to === 'string' && data.return_to.startsWith('/') && !data.return_to.startsWith('//') ? data.return_to : '/account';
  const out = NextResponse.redirect(new URL(returnTo, req.url));
  const setCookies = (r.headers as any).getSetCookie?.() as string[] | undefined;
  if (setCookies) for (const c of setCookies) out.headers.append('set-cookie', c);
  out.cookies.delete(COOKIE);
  return out;
}
