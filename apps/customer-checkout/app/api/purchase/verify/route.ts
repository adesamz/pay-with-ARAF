import { NextRequest, NextResponse } from 'next/server';
import { createPublicKey, verify } from 'node:crypto';

function unb64url(input: string) { return Buffer.from(input, 'base64url'); }
function getPublicKey() {
  const pem = process.env.DD_ARAF_HANDOFF_PUBLIC_KEY;
  if (!pem) throw new Error('DD_ARAF_HANDOFF_PUBLIC_KEY is not configured');
  return createPublicKey(pem.replace(/\n/g, '\n'));
}

export async function POST(req: NextRequest) {
  let body: { token?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ ok:false, error:'invalid_request' }, { status: 400 }); }
  const token = body.token ?? '';
  const [payloadPart, sigPart] = token.split('.');
  if (!payloadPart || !sigPart) return NextResponse.json({ ok:false, error:'invalid_token' }, { status: 400 });
  try {
    const ok = verify(null, Buffer.from(payloadPart), getPublicKey(), unb64url(sigPart));
    if (!ok) return NextResponse.json({ ok:false, error:'invalid_signature' }, { status: 400 });
    const payload = JSON.parse(unb64url(payloadPart).toString('utf8')) as any;
    const now = Math.floor(Date.now()/1000);
    if (payload.currency !== 'NGN' || !Number.isInteger(payload.amount_kobo) || payload.amount_kobo <= 0) return NextResponse.json({ ok:false, error:'invalid_claims' }, { status: 400 });
    if (typeof payload.exp !== 'number' || now > payload.exp) return NextResponse.json({ ok:false, error:'expired' }, { status: 400 });
    return NextResponse.json({ ok:true, merchant_id: payload.merchant_id, order_reference: payload.order_reference, amount_kobo: payload.amount_kobo, currency: payload.currency, transaction_id: payload.transaction_id, issued_at: payload.iat, expires_at: payload.exp });
  } catch (e) {
    return NextResponse.json({ ok:false, error:'invalid_token' }, { status: 400 });
  }
}
