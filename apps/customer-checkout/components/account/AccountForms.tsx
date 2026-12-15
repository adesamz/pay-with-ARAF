'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';

type Account = { name: string; email: string; secret: string };
const STORE = 'araf-demo-accounts-v1';
const SESSION = 'araf-demo-session-v1';
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function encode32(bytes: Uint8Array) {
  let bits = 0, value = 0, out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}
function decode32(text: string) {
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const char of text.replace(/=|\s/g, '').toUpperCase()) {
    const n = alphabet.indexOf(char);
    if (n < 0) throw new Error('Invalid authenticator setup key.');
    value = (value << 5) | n; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}
async function totp(secret: string, time: number) {
  const key = await crypto.subtle.importKey('raw', decode32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  let counter = Math.floor(time / 30000);
  const msg = new Uint8Array(8);
  for (let i = 7; i >= 0; i--) { msg[i] = counter & 255; counter = Math.floor(counter / 256); }
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const offset = mac[mac.length - 1] & 15;
  const binary = ((mac[offset] & 127) << 24) | ((mac[offset + 1] & 255) << 16) | ((mac[offset + 2] & 255) << 8) | (mac[offset + 3] & 255);
  return String(binary % 1000000).padStart(6, '0');
}
async function verify(secret: string, code: string) {
  if (!/^\d{6}$/.test(code)) return false;
  const now = Date.now();
  for (const drift of [-1, 0, 1]) if (await totp(secret, now + drift * 30000) === code) return true;
  return false;
}
function accounts(): Record<string, Account> {
  try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; }
}

export function AccountForm({ mode }: { mode: 'login' | 'register' }) {
  const registering = mode === 'register';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<Account | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage(''); setBusy(true);
    try {
      const key = email.trim().toLowerCase();
      const data = accounts();
      if (registering) {
        if (!name.trim()) throw new Error('Enter your name.');
        if (data[key]) throw new Error('This demo account already exists in this browser. Please sign in.');
        const secret = encode32(crypto.getRandomValues(new Uint8Array(20)));
        const account = { name: name.trim(), email: key, secret };
        data[key] = account;
        localStorage.setItem(STORE, JSON.stringify(data));
        setSetup(account);
      } else {
        const account = data[key];
        if (!account) throw new Error('No demo account found in this browser. Create one first.');
        if (!(await verify(account.secret, code))) throw new Error('Invalid authenticator code. Please try again.');
        sessionStorage.setItem(SESSION, JSON.stringify({ name: account.name, email: account.email }));
        window.location.assign('/account/dashboard');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to continue.');
    } finally { setBusy(false); }
  }

  if (setup) return (
    <section>
      <p className="text-xs font-semibold uppercase tracking-widest text-gold-strong">Authenticator setup · Demo</p>
      <h1 className="mt-2 text-3xl font-semibold">Add Google Authenticator</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">In Google Authenticator, tap +, choose Enter a setup key, and use these details.</p>
      <div className="mt-6 rounded-xl border border-border bg-surface p-5">
        <p className="text-xs text-muted">Account name</p><p className="mt-1 font-medium">{setup.email}</p>
        <p className="mt-5 text-xs text-muted">Setup key</p>
        <p className="mt-2 break-all rounded-lg bg-surface-2 p-3 font-mono text-lg font-bold tracking-widest">{setup.secret}</p>
        <p className="mt-4 text-xs text-muted">Choose Time-based (TOTP), 6 digits, 30-second interval.</p>
        <button type="button" onClick={() => { void navigator.clipboard?.writeText(setup.secret); setMessage('Setup key copied.'); }} className="mt-4 w-full rounded-md border border-border-strong px-4 py-3 text-sm font-semibold">Copy setup key</button>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-muted">This is a browser-only test account. Keep the setup key private and do not use real personal or financial information.</p>
      {message && <p role="status" className="mt-3 text-sm text-gold-strong">{message}</p>}
      <button type="button" onClick={() => window.location.assign('/account/login')} className="mt-5 h-12 w-full rounded-md bg-ink text-sm font-semibold text-ink-contrast">I've added it — go to sign in</button>
    </section>
  );

  return (
    <div>
      <div className="mb-7">
        <p className="text-xs font-semibold uppercase tracking-widest text-gold-strong">Pay with ARAF · Demo portal</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{registering ? 'Create your demo account' : 'Welcome back'}</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">{registering ? 'Create a local test profile and connect your authenticator app.' : 'Sign in to your customer workspace with Google Authenticator.'}</p>
      </div>
      <div className="rounded-lg border border-info/40 bg-info-soft/40 px-4 py-3 text-sm"><strong>Demo only.</strong> Do not enter real passwords, BVNs, bank details or sensitive personal information. Profiles are stored only in this browser.</div>
      <form onSubmit={submit} className="mt-6 space-y-4">
        {registering && <label className="block space-y-1.5"><span className="text-sm font-medium">Full name</span><input required value={name} onChange={e => setName(e.target.value)} placeholder="Demo customer name" className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-sm" /></label>}
        <label className="block space-y-1.5"><span className="text-sm font-medium">Email address</span><input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="demo@example.com" className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-sm" /></label>
        {!registering && <label className="block space-y-1.5"><span className="text-sm font-medium">6-digit authenticator code</span><input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-center font-mono text-lg tracking-widest" /></label>}
        <button disabled={busy} type="submit" className="h-12 w-full rounded-md bg-ink px-5 text-sm font-semibold text-ink-contrast disabled:opacity-60">{busy ? 'Please wait…' : registering ? 'Create demo account' : 'Verify and sign in'}</button>
      </form>
      {message && <p role="alert" className="mt-4 rounded-md border border-warning/40 bg-warning-soft/40 px-4 py-3 text-sm">{message}</p>}
      <p className="mt-6 text-center text-sm text-muted">{registering ? 'Already set up?' : 'New to the demo?'}{' '}<Link href={registering ? '/account/login' : '/account/register'} className="font-semibold text-gold-strong hover:underline">{registering ? 'Sign in' : 'Create an account'}</Link></p>
    </div>
  );
}
