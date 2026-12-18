import { NextResponse, type NextRequest } from "next/server";
import { createPublicKey, createVerify, createHash } from "node:crypto";

type Claims = { iss: string; aud: string; merchant_id: string; order_reference: string; amount_kobo: number; currency: "NGN"; transaction_id: string; iat: number; exp: number };

function verifySignature(token: string): Claims {
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) throw new Error("invalid_format");
  const header = JSON.parse(Buffer.from(h, "base64url").toString("utf8"));
  if (header.alg !== "EdDSA" || header.typ !== "DD-ARAF-PURCHASE") throw new Error("invalid_header");
  const pub = process.env.DD_ARAF_HANDOFF_PUBLIC_KEY;
  if (!pub) throw new Error("missing_public_key");
  const key = createPublicKey({ key: Buffer.from(pub, "base64"), format: "der", type: "spki" });
  const verifier = createVerify("ed25519");
  verifier.update(h + "." + p);
  verifier.end();
  if (!verifier.verify(key, Buffer.from(s, "base64url"))) throw new Error("bad_signature");
  const claims = JSON.parse(Buffer.from(p, "base64url").toString("utf8")) as Claims;
  const now = Math.floor(Date.now() / 1000);
  if (claims.exp < now) throw new Error("expired");
  if (claims.iat > now + 60) throw new Error("invalid_iat");
  if (claims.currency !== "NGN" || !Number.isInteger(claims.amount_kobo) || claims.amount_kobo <= 0) throw new Error("invalid_claims");
  const aud = process.env.DD_ARAF_HANDOFF_AUDIENCE ?? "pay-with-araf";
  const iss = process.env.DD_ARAF_HANDOFF_ISSUER ?? "dear-daily";
  if (claims.aud !== aud || claims.iss !== iss) throw new Error("claim_mismatch");
  return claims;
}

async function fetchTokenFromDD(orderReference: string): Promise<string | null> {
  const base = process.env.DD_APP_URL || process.env.NEXT_PUBLIC_DD_APP_URL;
  const secret = process.env.DD_ARAF_HANDOFF_SECRET;
  if (!base || !secret) return null;
  const res = await fetch(base.replace(/\/$/,"") + "/api/araf/purchase/token?order_reference=" + encodeURIComponent(orderReference), {
    headers: { "x-araf-handoff-secret": secret },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null) as { token?: string } | null;
  return data?.token ?? null;
}

async function consumeInDD(orderReference: string): Promise<{ ok: boolean; error?: string }> {
  const base = process.env.DD_APP_URL || process.env.NEXT_PUBLIC_DD_APP_URL;
  const secret = process.env.DD_ARAF_HANDOFF_SECRET;
  if (!base || !secret) return { ok: false, error: "dd_verify_not_configured" };
  const res = await fetch(base.replace(/\/$/,"") + "/api/araf/purchase/verify", {
    method: "POST",
    headers: { "content-type": "application/json", "x-araf-handoff-secret": secret },
    body: JSON.stringify({ order_reference: orderReference, consume: true }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({ ok: false, error: "invalid_response" })) as { ok: boolean; error?: string };
  return data;
}

export async function POST(request: NextRequest) {
  let body: { token?: string; order_reference?: string; consume?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: "invalid_request" }, { status: 400 }); }

  let token = body.token ?? "";
  if (!token && body.order_reference) {
    token = await fetchTokenFromDD(body.order_reference) ?? "";
  }
  if (!token) return NextResponse.json({ ok: false, error: "invalid_request" }, { status: 400 });

  try {
    const claims = verifySignature(token);
    const tokenHash = createHash("sha256").update(token).digest("hex");
    // Replay/consumption: delegate to DD source-of-truth store when configured.
    if (body.consume) {
      const consumed = await consumeInDD(claims.order_reference);
      if (!consumed.ok) return NextResponse.json({ ok: false, error: consumed.error ?? "consume_failed" }, { status: 409 });
    }
    return NextResponse.json({ ok: true, ...claims, token_hash: tokenHash, consumed: !!body.consume });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message || "invalid_token" }, { status: 400 });
  }
}
