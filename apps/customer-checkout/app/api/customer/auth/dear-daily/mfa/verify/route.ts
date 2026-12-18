import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  const apiBase = process.env.ARAF_API_URL?.replace(/\\/+$/, '');
  if (!apiBase) return NextResponse.json({ error: 'AUTH_NOT_CONFIGURED' }, { status: 503 });

  const body = (await req.json().catch(() => ({}))) as { code?: unknown };
  if (typeof body.code !== 'string' || !/^\\d{6}$/.test(body.code)) {
    return NextResponse.json({ error: 'INVALID_CODE' }, { status: 400 });
  }

  const cookie = req.headers.get('cookie') ?? '';
  let upstream: Response;
  try {
    upstream = await fetch(`${apiBase}/api/customer/auth/dear-daily/mfa/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ code: body.code }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return NextResponse.json({ error: 'AUTH_FAILED' }, { status: 502 });
  }

  const data = await upstream.json().catch(() => ({})) as { csrf_token?: string };
  const response = NextResponse.json(data, { status: upstream.status });
  const headersWithGetSetCookie = upstream.headers as Headers & { getSetCookie?: () => string[] };
  for (const setCookie of headersWithGetSetCookie.getSetCookie?.() ?? []) {
    response.headers.append('set-cookie', setCookie);
  }
  if (upstream.ok && typeof data.csrf_token === 'string') {
    response.cookies.set('araf_customer_csrf', data.csrf_token, {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 12 * 60 * 60,
    });
  }
  return response;
}
