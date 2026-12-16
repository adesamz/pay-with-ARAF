'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';

type Account = { name: string; email: string; phone: string; salt: string; passwordHash: string; secret: string };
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
function normalizePhone(raw: string) {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('234')) return `+${digits}`;
  if (digits.startsWith('0')) return `+234${digits.slice(1)}`;
  return `+${digits}`;
}
function findAccount(data: Record<string, Account>, identifier: string) {
  const id = identifier.trim();
  const email = id.toLowerCase();
  const phone = id.includes('@') ? '' : normalizePhone(id);
  return Object.values(data).find(a => a.email === email || (phone !== '' && a.phone === phone));
}
async function hashPassword(salt: string, password: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${password}`));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
function randomHex(bytes: number) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, '0')).join('');
}

const input = 'h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-sm';

function PasswordField({ id, label, value, onChange, autoComplete, extra }: { id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string; extra?: ReactNode }) {
  const [show, setShow] = useState(false);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-sm font-medium">{label}</label>
        {extra}
      </div>
      <div className="relative">
        <input id={id} required type={show ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={e => onChange(e.target.value)} className={`${input} pr-16`} />
        <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-xs font-semibold text-gold-strong hover:underline">{show ? 'Hide' : 'Show'}</button>
      </div>
    </div>
  );
}

export function AccountForm({ mode }: { mode: 'login' | 'register' }) {
  const registering = mode === 'register';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [terms, setTerms] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<Account | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage(''); setBusy(true);
    try {
      const data = accounts();
      if (registering) {
        if (!name.trim()) throw new Error('Enter your full name.');
        const key = email.trim().toLowerCase();
        const normalized = phone.trim() ? normalizePhone(phone) : '';
        if (normalized && !/^\+234\d{10}$/.test(normalized)) throw new Error('Enter a valid Nigerian phone number, for example 08012345678.');
        if (password.length < 8) throw new Error('Password must be at least 8 characters.');
        if (confirm && confirm !== password) throw new Error('Passwords do not match.');
        if (!terms) throw new Error('Please accept the Terms of Service and Privacy Policy.');
        if (data[key] || (normalized && Object.values(data).some(a => a.phone === normalized))) throw new Error('This demo account already exists in this browser. Please sign in.');
        const salt = randomHex(16);
        const account: Account = {
          name: name.trim(), email: key, phone: normalized, salt,
          passwordHash: await hashPassword(salt, password),
          secret: encode32(crypto.getRandomValues(new Uint8Array(20))),
        };
        data[key] = account;
        localStorage.setItem(STORE, JSON.stringify(data));
        setSetup(account);
      } else {
        const account = findAccount(data, identifier);
        if (!account) throw new Error('No demo account found for that email or phone in this browser. Create one first.');
        if ((await hashPassword(account.salt, password)) !== account.passwordHash) throw new Error('Incorrect password.');
        if (!(await verify(account.secret, code))) throw new Error('Invalid authenticator code. Please try again.');
        const session = JSON.stringify({ name: account.name, email: account.email });
        if (rememberMe) localStorage.setItem(SESSION, session); else sessionStorage.setItem(SESSION, session);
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
        <p className="mt-3 text-sm leading-relaxed text-muted">{registering ? 'Create a local test profile and connect your authenticator app.' : 'Sign in to your customer workspace.'}</p>
      </div>
      <div className="rounded-lg border border-info/40 bg-info-soft/40 px-4 py-3 text-sm"><strong>Demo only.</strong> Do not enter real passwords, BVNs, bank details or sensitive personal information. Profiles are stored only in this browser.</div>
      <form onSubmit={submit} className="mt-6 space-y-4">
        {registering ? (
          <>
            <label className="block space-y-1.5"><span className="text-sm font-medium">Full name</span><input required value={name} onChange={e => setName(e.target.value)} placeholder="Demo customer name" className={input} /></label>
            <label className="block space-y-1.5"><span className="text-sm font-medium">Email address</span><input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="demo@example.com" className={input} /></label>
            <label className="block space-y-1.5"><span className="text-sm font-medium">Phone number <span className="font-normal text-muted">(optional, +234)</span></span><input type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+234 801 234 5678" className={input} /></label>
            <PasswordField id="password" label="Password" value={password} onChange={setPassword} autoComplete="new-password" />
            <label className="block space-y-1.5"><span className="text-sm font-medium">Confirm password <span className="font-normal text-muted">(optional)</span></span><input type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} className={input} /></label>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={terms} onChange={e => setTerms(e.target.checked)} className="mt-1 size-4 accent-plum" /><span>I agree to the Terms of Service and Privacy Policy</span></label>
          </>
        ) : (
          <>
            <label className="block space-y-1.5"><span className="text-sm font-medium">Email or phone number</span><input required autoComplete="username" value={identifier} onChange={e => setIdentifier(e.target.value)} placeholder="demo@example.com or +234 801 234 5678" className={input} /></label>
            <PasswordField id="password" label="Password" value={password} onChange={setPassword} autoComplete="current-password" extra={<Link href="/account/forgot-password" className="text-xs font-semibold text-gold-strong hover:underline">Forgot password?</Link>} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rememberMe} onChange={e => setRememberMe(e.target.checked)} className="size-4 accent-plum" />Remember me on this device</label>
            <label className="block space-y-1.5"><span className="text-sm font-medium">6-digit authenticator code</span><input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-center font-mono text-lg tracking-widest" /></label>
          </>
        )}
        <button disabled={busy} type="submit" className="h-12 w-full rounded-md bg-ink px-5 text-sm font-semibold text-ink-contrast disabled:opacity-60">{busy ? 'Please wait…' : registering ? 'Create demo account' : 'Sign in'}</button>
      </form>
      {message && <p role="alert" className="mt-4 rounded-md border border-warning/40 bg-warning-soft/40 px-4 py-3 text-sm">{message}</p>}
      {!registering && (
        <div className="mt-6 space-y-2">
          <p className="text-center text-xs text-muted">Second step</p>
          <div className="grid gap-2">
            <label className="flex items-center gap-3 rounded-md border border-border-strong px-4 py-3 text-sm"><input type="radio" name="method" value="authenticator" checked readOnly className="size-4 accent-plum" /><span className="font-medium">Google Authenticator</span></label>
            <label className="flex items-center gap-3 rounded-md border border-border px-4 py-3 text-sm text-muted"><input type="radio" name="method" value="email" disabled className="size-4" /><span>Email code (coming soon)</span></label>
            <label className="flex items-center gap-3 rounded-md border border-border px-4 py-3 text-sm text-muted"><input type="radio" name="method" value="phone" disabled className="size-4" /><span>Phone code (coming soon)</span></label>
          </div>
        </div>
      )}
      <p className="mt-6 text-center text-sm text-muted">{registering ? 'Already set up?' : "Don't have an account?"}{' '}<Link href={registering ? '/account/login' : '/account/register'} className="font-semibold text-gold-strong hover:underline">{registering ? 'Sign in' : 'Register'}</Link></p>
    </div>
  );
}
