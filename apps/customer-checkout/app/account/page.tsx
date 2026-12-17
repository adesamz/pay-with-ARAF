'use client';

import { portalErrorMessage, sendEmailCode, verifyEmailCode } from '@/lib/portal-session';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { Alert, ApiError, Badge, Button, Field, Input, Logo, OtpInput, Skeleton, ThemeToggle, createApiClient, formatDate, formatDateTime, formatNaira } from '@araf/ui';

/**
 * ARAF customer dashboard: the permanent, customer-facing home of every registered ARAF customer, whichever merchant
 * brought them here. It only ever shows what the API returns for the signed-in customer; it never computes or estimates
 * balances. Portal sign-in is Google or email OTP. BVN is requested only in the financing KYC journey.
 */

type Tab = 'home' | 'applications' | 'financing' | 'purchases' | 'documents' | 'profile' | 'support';
const TABS: Array<[Tab, string]> = [['home', 'Home'], ['applications', 'Applications'], ['financing', 'My Financing'], ['purchases', 'Purchases'], ['documents', 'Documents'], ['profile', 'Profile'], ['support', 'Support']];

interface Profile { customer_id: string | null; first_name: string; last_name: string; bvn: string | null; phone: string | null; email: string | null; status: string; registered_at: string | null; altbank_accounts: Array<{ account_number: string; account_name: string; product: string; status: string }>; profile_completion_percent: number; financing_identity_pending?: boolean }
interface Application { reference: string; merchant: string | null; product: string | null; requested_amount: number | null; applied_at: string; status: { label: string; description: string; tone: string }; timeline: Array<{ status: { label: string }; at: string }>; resumable: boolean }
interface Facility { application_reference: string; financing_amount: number | null; agreed_profit: number | null; total_deferred_sale_price: number | null; tenor_months: number; monthly_repayment: number | null; schedule: Array<{ number: number; due_date: string; amount: number | null }>; facility_status: string | { label: string }; amount_repaid: number | null; outstanding_amount: number | null; balances_source: string }
interface Purchase { merchant: string | null; order_reference: string | null; application_reference: string; product: string; purchase_amount: number | null; vendor_payment_status: string | null; goods_release_status: string | null; dispatch_status: string | null; delivery_status: string | null }
interface Documents { acknowledgements: Array<{ acceptance_reference: string; type: string; version: string; accepted_at: string; application_reference: string | null }>; accepted_offers: Array<{ offer_id: string; reference: string; application_reference: string | null }>; financing_documents: Array<{ id: string; type: string; signed_at: string | null; application_reference: string | null }> }

const TONE: Record<string, 'info' | 'gold' | 'success' | 'danger' | 'neutral'> = { progress: 'info', action: 'gold', success: 'success', negative: 'danger', neutral: 'neutral' };
const label = (v: string | { label: string }) => (typeof v === 'string' ? v.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) : v.label);

/**
 * Local management demo mode. The profile is real (read server-side from the signed-in Dear & Daily customer),
 * while the transactions and payment methods are clearly labelled samples. Never enabled by production config.
 */
const DD_DEMO = process.env.NEXT_PUBLIC_DD_DEMO_MODE === 'true';
const SAMPLE_DATE = '2026-12-10T09:00:00.000Z';
const SAMPLE_APPLICATIONS: Application[] = [{
  reference: 'SAMPLE-ARAF-0001', merchant: 'Dear & Daily (sample)', product: 'Sample household order',
  requested_amount: 4500000, applied_at: SAMPLE_DATE,
  status: { label: 'Sample offer available', description: 'Sample timeline only - not a real financing application.', tone: 'info' },
  timeline: [{ status: { label: 'Sample: applied' }, at: SAMPLE_DATE }, { status: { label: 'Sample: approved' }, at: '2026-12-11T09:00:00.000Z' }],
  resumable: false,
}];
const SAMPLE_FINANCING: Facility[] = [{
  application_reference: 'SAMPLE-ARAF-0001', financing_amount: 4000000, agreed_profit: 200000,
  total_deferred_sale_price: 4200000, tenor_months: 3, monthly_repayment: 1400000,
  schedule: [1, 2, 3].map((number) => ({ number, due_date: `2027-0${number + 1}-10T09:00:00.000Z`, amount: 1400000 })),
  facility_status: 'SAMPLE_ACTIVE', amount_repaid: 0, outstanding_amount: 4200000, balances_source: 'sample-data',
}];
const SAMPLE_PURCHASES: Purchase[] = [{
  merchant: 'Dear & Daily (sample)', order_reference: 'SAMPLE-DD-1001', application_reference: 'SAMPLE-ARAF-0001',
  product: 'Sample groceries', purchase_amount: 4500000, vendor_payment_status: 'payment_confirmed',
  goods_release_status: 'release_authorized', dispatch_status: 'DISPATCHED', delivery_status: 'DELIVERED',
}];
const SAMPLE_DOCUMENTS: Documents = { acknowledgements: [], accepted_offers: [], financing_documents: [] };
const SAMPLE_PAYMENT_METHODS = [
  { label: 'Visa ending 4242', detail: 'Sample card - not a real or usable card' },
  { label: 'Bank transfer', detail: 'Sample payment method - no real account linked' },
];

function DemoBanner() {
  return (
    <Alert tone="info" title="Management demo">
      Your name, email and phone are live from your Dear & Daily profile. Transactions and payment methods marked
      “sample” are illustrative only; no real payment or financing record is shown.
    </Alert>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-md border border-dashed border-border-strong px-4 py-8 text-center text-sm text-muted">{children}</div>;
}

function Card({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-surface p-4 sm:p-5">
      {title && <h2 className="mb-3 text-base font-semibold text-fg">{title}</h2>}
      {children}
    </section>
  );
}

function Account() {
  const csrf = useRef<string | null>(null);
  const api = useMemo(() => createApiClient({ csrfToken: () => csrf.current }), []);
  const [state, setState] = useState<'loading' | 'signin' | 'ready'>('loading');
  const [tab, setTab] = useState<Tab>('home');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    try {
      if (DD_DEMO) {
        const res = await fetch('/api/customer/dd-demo', { credentials: 'same-origin', cache: 'no-store' });
        if (res.status === 401) { setError(new Error('DD_SESSION_REQUIRED')); setState('signin'); return; }
        if (!res.ok) throw new Error('Demo profile could not be loaded');
        const body = await res.json() as {
          authenticated: boolean;
          profile: { id: string; name: string; email: string; phone: string | null; created_at: string | null };
        };
        if (!body.authenticated) { setError(new Error('DD_SESSION_REQUIRED')); setState('signin'); return; }
        const parts = (body.profile.name ?? '').trim().split(/\s+/);
        setProfile({
          customer_id: body.profile.id, first_name: parts[0] ?? 'Customer', last_name: parts.slice(1).join(' '),
          bvn: null, phone: body.profile.phone, email: body.profile.email, status: 'ACTIVE',
          registered_at: body.profile.created_at, altbank_accounts: [], profile_completion_percent: 100,
          financing_identity_pending: true,
        });
        setState('ready');
        return;
      }
      setProfile(await api.get<Profile>('/api/customer/profile'));
      setState('ready');
    } catch (e) {
      if (!DD_DEMO && e instanceof ApiError && (e.status === 401 || e.code === 'UNAUTHENTICATED' || e.code === 'SESSION_EXPIRED')) setState('signin');
      else { setError(e); setState('signin'); }
    }
  }, [api]);

  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const signedIn = (token: string) => { csrf.current = token; void load(); };
  const signOut = async () => {
    try { await api.post('/api/customer/auth/logout', {}); } catch { /* session already gone */ }
    csrf.current = null; setProfile(null); setState('signin');
  };

  return (
    <div className="mx-auto min-h-screen max-w-3xl px-4 pb-16">
      <header className="flex items-center justify-between py-4">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {state === 'ready' && !DD_DEMO && <Button size="sm" variant="ghost" onClick={() => void signOut()}>Sign out</Button>}
          {state === 'ready' && DD_DEMO && <span className="text-xs text-muted">Signed in via Dear &amp; Daily</span>}
        </div>
      </header>
      {state === 'loading' && <Skeleton className="h-48 w-full" />}
      {state === 'signin' && (DD_DEMO
        ? <Card title="Sign in with your Dear & Daily account"><p className="text-sm text-muted">This demo uses your existing Dear &amp; Daily customer session. Sign in there first, then return to this dashboard.</p><a className="mt-3 inline-flex min-h-[44px] items-center font-medium text-gold-strong underline" href="http://localhost:3000/login">Go to Dear &amp; Daily sign in</a></Card>
        : <SignIn api={api} onDone={signedIn} initialError={error} />)}
      {state === 'ready' && profile && (
        <>
          {DD_DEMO && <div className="mb-4"><DemoBanner /></div>}
          <nav aria-label="Dashboard" className="-mx-4 mb-4 flex gap-1 overflow-x-auto px-4">
            {TABS.map(([id, name]) => (
              <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)} className={`min-h-[44px] shrink-0 rounded-md px-3 text-sm font-medium ${tab === id ? 'bg-gold-soft/60 text-fg' : 'text-muted hover:text-fg'}`}>
                {name}
              </button>
            ))}
          </nav>
          {tab === 'home' && <Home api={api} profile={profile} go={setTab} />}
          {tab === 'applications' && <Applications api={api} />}
          {tab === 'financing' && <Financing api={api} />}
          {tab === 'purchases' && <Purchases api={api} />}
          {tab === 'documents' && <DocumentsTab api={api} />}
          {tab === 'profile' && <ProfileTab profile={profile} />}
          {tab === 'support' && <Support />}
        </>
      )}
    </div>
  );
}

type Api = ReturnType<typeof createApiClient>;

function useData<T>(api: Api, path: string, sample?: T) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const demoSample = DD_DEMO && sample !== undefined;
  useEffect(() => {
    if (demoSample) return; // local demo shows clearly labelled sample data, not a failing API call
    api.get<T>(path).then(setData).catch(setErr);
  }, [api, path, demoSample]);
  return demoSample ? { data: sample, err: null } : { data, err };
}

function Loading({ data, err, children }: { data: unknown; err: unknown; children: ReactNode }) {
  if (err) return <Alert tone="danger" title="We could not load this">Please refresh and try again.</Alert>;
  if (!data) return <Skeleton className="h-32 w-full" />;
  return <>{children}</>;
}

function SignIn({ api, onDone, initialError }: { api: Api; onDone: (csrf: string) => void; initialError: unknown }) {
  const params = useSearchParams();
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [emailOtpEnabled, setEmailOtpEnabled] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [err, setErr] = useState<unknown>(initialError);
  useEffect(() => {
    api.get<{ google_enabled: boolean; email_otp_enabled: boolean }>('/api/customer/auth/methods')
      .then((r) => { setGoogleEnabled(r.google_enabled); setEmailOtpEnabled(r.email_otp_enabled); })
      .catch(() => { setGoogleEnabled(false); setEmailOtpEnabled(false); });
    if (params.get('auth') === 'failed') setErr(new Error('Google sign-in did not complete. Please try again or use email.'));
  }, [api, params]);
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((n) => Math.max(0, n - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);
  const request = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!email.trim()) { setErr(new Error('Enter your email address.')); return; }
    if (mode === 'register' && !acceptTerms) { setErr(new Error('Please accept the Terms of Service and Privacy Notice.')); return; }
    if (mode === 'register' && fullName.trim().length < 2) { setErr(new Error('Enter your full name.')); return; }
    if (phone && !/^\+234\d{10}$/.test(phone)) { setErr(new Error('Use the +234 country code for your phone number.')); return; }
    setBusy(true); setErr(null);
    try {
      await sendEmailCode(email, mode === 'register' ? { fullName: fullName.trim(), phone: phone || undefined, acceptTerms } : {});
      setSent(true);
      setResendIn(60);
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  const verify = async (value: string) => {
    setBusy(true); setErr(null);
    try {
      const r = await verifyEmailCode(email, value, mode === 'register' ? { fullName: fullName.trim(), phone: phone || undefined, acceptTerms } : {});
      setEmail('');
      setCode('');
      onDone(r.csrf_token);
    } catch (x) { setErr(x); setCode(''); } finally { setBusy(false); }
  };
  const google = async () => {
    if (mode === 'register' && !acceptTerms) { setErr(new Error('Please accept the Terms of Service and Privacy Notice to create an account.')); return; }
    setBusy(true); setErr(null);
    try {
      const registering = mode === 'register';
      const r = await api.post<{ authorization_url: string }>('/api/customer/auth/google/start', { accept_terms: registering && acceptTerms, accept_privacy: registering && acceptTerms });
      window.location.assign(r.authorization_url);
    } catch (x) { setErr(x); setBusy(false); }
  };
  return (
    <Card title={mode === 'register' ? 'Create your Pay with ARAF account' : 'Sign in to your Pay with ARAF account'}>
      {!sent ? (
        <form onSubmit={request} className="space-y-4" noValidate>
          <Button type="button" size="lg" block variant="secondary" disabled={busy} onClick={() => { window.location.assign('/api/customer/auth/dear-daily/start?return_to=' + encodeURIComponent(window.location.origin + '/account')); }}>Continue with Dear &amp; Daily</Button>
          {googleEnabled && <Button type="button" size="lg" block variant="secondary" disabled={busy} onClick={() => void google()}>Continue with Google</Button>}
          {googleEnabled && emailOtpEnabled && <p className="text-center text-xs text-muted">or continue with email</p>}
          {!googleEnabled && !emailOtpEnabled && <Alert tone="warning" title="Sign-in is temporarily unavailable">Please try again later or contact support.</Alert>}
          {mode === 'register' && (
            <Field label="Full name" required>
              {({ id, describedBy }) => <Input id={id} autoComplete="name" aria-describedby={describedBy} value={fullName} onChange={(e) => setFullName(e.target.value)} />}
            </Field>
          )}
          {emailOtpEnabled && (
            <Field label="Email address" required>
              {({ id, describedBy }) => <Input id={id} type="email" autoComplete="email" aria-describedby={describedBy} value={email} onChange={(e) => setEmail(e.target.value)} />}
            </Field>
          )}
          {mode === 'register' && (
            <Field label="Phone number (optional)" hint="Use +234 country code if provided.">
              {({ id, describedBy }) => <Input id={id} type="tel" inputMode="tel" autoComplete="tel" placeholder="+2348012345678" aria-describedby={describedBy} value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+]/g, ''))} />}
            </Field>
          )}
          {mode === 'register' && (
            <label className="flex items-start gap-2 text-sm text-muted">
              <input type="checkbox" className="mt-1 accent-gold" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} />
              <span>I agree to the <a href="/terms" className="underline">Terms of Service</a> and acknowledge the <a href="/privacy" className="underline">Privacy Notice</a>.</span>
            </label>
          )}
          {err ? <Alert tone="danger" title="Check your details">{portalErrorMessage(err)}</Alert> : null}
          {emailOtpEnabled && <Button type="submit" size="lg" block loading={busy} disabled={!email}>{mode === 'register' ? 'Create account with email code' : 'Send email sign-in code'}</Button>}
          {mode === 'signin'
            ? <p className="text-center text-sm text-muted">New to ARAF? <button type="button" className="font-medium text-gold-strong underline" onClick={() => { setMode('register'); setErr(null); }}>Create an account</button></p>
            : <p className="text-center text-sm text-muted">Already registered? <button type="button" className="font-medium text-gold-strong underline" onClick={() => { setMode('signin'); setErr(null); }}>Sign in</button></p>}
        </form>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted">If this email can be used for Pay with ARAF, a 6-digit code has been sent to <span className="font-medium text-fg">{email}</span>. It expires in 5 minutes.</p>
          <OtpInput value={code} onChange={(v) => { setCode(v); if (v.length === 6 && !busy) void verify(v); }} disabled={busy} label="6-digit sign-in code" />
          {err ? <Alert tone="danger" title="We couldn’t verify that code">That code is not correct. Check the code and try again.</Alert> : null}
          <Button variant="ghost" disabled={busy || resendIn > 0} onClick={() => void request()}>
            {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
          </Button>
          <Button variant="ghost" onClick={() => { setSent(false); setCode(''); setResendIn(0); setErr(null); }}>Use a different email</Button>
        </div>
      )}
      <p className="mt-4 text-xs text-muted">BVN is used only for identity checks when you apply for financing, never to sign in.</p>
    </Card>
  );
}

function Home({ api, profile, go }: { api: Api; profile: Profile; go: (t: Tab) => void }) {
  const apps = useData<{ applications: Application[] }>(api, '/api/customer/applications', { applications: SAMPLE_APPLICATIONS });
  const fin = useData<{ financing: Facility[] }>(api, '/api/customer/financing', { financing: SAMPLE_FINANCING });
  const pending = apps.data?.applications.filter((a) => a.status.tone === 'action' || a.resumable) ?? [];
  const active = apps.data?.applications.filter((a) => !['negative', 'success'].includes(a.status.tone)) ?? [];
  const next = fin.data?.financing.flatMap((f) => f.schedule.filter((s) => new Date(s.due_date) >= new Date()).slice(0, 1).map((s) => ({ ...s, ref: f.application_reference }))).sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
  return (
    <div className="space-y-4">
      <Card>
        <h1 className="text-xl font-semibold text-fg">Welcome, {profile.first_name}</h1>
        <p className="mt-1 text-sm text-muted">{DD_DEMO ? 'Dear & Daily customer ID' : 'Your ARAF ID'}: <span className="font-mono text-fg">{profile.customer_id ?? '—'}</span> · Profile {profile.profile_completion_percent}% complete</p>
      </Card>
      <Loading data={apps.data && fin.data} err={apps.err || fin.err}>
        {profile.financing_identity_pending && !DD_DEMO && (
          <Alert tone="info" title="Your ARAF account is ready">
            Your financing applications and purchases will appear here after you start an order and complete the separate identity checks. BVN is not used to sign in.
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Card title="Active applications">
            {active.length ? <p className="text-2xl font-semibold tabular-nums text-fg">{active.length}</p> : <Empty>No active applications yet. Choose Pay with ARAF at a participating store to start one.</Empty>}
            {active.length > 0 && <Button size="sm" variant="secondary" className="mt-3" onClick={() => go('applications')}>View applications</Button>}
          </Card>
          <Card title="Next repayment">
            {next && next.amount !== null ? (<><p className="text-2xl font-semibold tabular-nums text-fg">{formatNaira(next.amount)}</p><p className="text-sm text-muted">Due {formatDate(next.due_date)} · {next.ref}</p></>) : <Empty>No repayments due. Nothing is owed unless you have an approved, booked facility.</Empty>}
          </Card>
        </div>
        {DD_DEMO && (
          <Card title="Payment methods (sample)">
            <ul className="space-y-2 text-sm">
              {SAMPLE_PAYMENT_METHODS.map((m) => (
                <li key={m.label} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-fg">{m.label}</span>
                  <span className="text-xs text-muted">{m.detail}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {pending.length > 0 && (
          <Alert tone="warning" title="Needs your attention">
            {pending.map((a) => `${a.reference} (${a.merchant ?? 'merchant'}): ${a.status.label}`).join(' · ')}
          </Alert>
        )}
      </Loading>
    </div>
  );
}

function Applications({ api }: { api: Api }) {
  const { data, err } = useData<{ applications: Application[] }>(api, '/api/customer/applications', { applications: SAMPLE_APPLICATIONS });
  return (
    <Loading data={data} err={err}>
      {data && !data.applications.length ? <Empty>You haven’t made any applications yet.</Empty> : (
        <ul className="space-y-3">
          {data?.applications.map((a) => (
            <li key={a.reference}>
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-fg">{a.merchant ?? 'Merchant'} · {a.product ?? 'Purchase'}</p>
                    <p className="text-xs text-muted"><span className="font-mono">{a.reference}</span> · {formatDate(a.applied_at)} · {a.requested_amount !== null ? formatNaira(a.requested_amount) : '—'}</p>
                  </div>
                  <Badge tone={TONE[a.status.tone] ?? 'neutral'}>{a.status.label}</Badge>
                </div>
                <p className="mt-2 text-sm text-muted">{a.status.description}</p>
                <details className="mt-2 text-sm"><summary className="min-h-[44px] cursor-pointer py-3 text-gold-strong">Status timeline</summary>
                  <ol className="space-y-1 border-l border-border pl-3">{a.timeline.map((t, i) => <li key={i} className="text-muted">{t.status.label} · {formatDateTime(t.at)}</li>)}</ol>
                </details>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </Loading>
  );
}

function Financing({ api }: { api: Api }) {
  const { data, err } = useData<{ financing: Facility[] }>(api, '/api/customer/financing', { financing: SAMPLE_FINANCING });
  return (
    <Loading data={data} err={err}>
      {data && !data.financing.length ? <Empty>You have no approved financing yet.</Empty> : (
        <div className="space-y-3">
          {data?.financing.map((f) => (
            <Card key={f.application_reference} title={<>Financing <span className="font-mono text-sm text-muted">{f.application_reference}</span></>}>
              <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5 text-sm">
                <dt className="text-muted">Status</dt><dd className="text-right text-fg">{label(f.facility_status)}</dd>
                <dt className="text-muted">Original financing amount</dt><dd className="text-right tabular-nums text-fg">{f.financing_amount !== null ? formatNaira(f.financing_amount) : '—'}</dd>
                <dt className="text-muted">Agreed profit</dt><dd className="text-right tabular-nums text-fg">{f.agreed_profit !== null ? formatNaira(f.agreed_profit) : '—'}</dd>
                <dt className="text-muted">Total deferred sale price</dt><dd className="text-right tabular-nums text-fg">{f.total_deferred_sale_price !== null ? formatNaira(f.total_deferred_sale_price) : '—'}</dd>
                <dt className="text-muted">Amount repaid / outstanding</dt><dd className="text-right text-fg">{f.amount_repaid === null ? 'Not yet available' : `${formatNaira(f.amount_repaid)} / ${formatNaira(f.outstanding_amount ?? 0)}`}</dd>
              </dl>
              <details className="mt-2 text-sm"><summary className="min-h-[44px] cursor-pointer py-3 text-gold-strong">Repayment schedule ({f.tenor_months} instalments)</summary>
                <table className="w-full"><tbody>{f.schedule.map((s) => <tr key={s.number} className="border-t border-border"><td className="py-1.5 text-muted">{s.number}</td><td className="text-fg">{formatDate(s.due_date)}</td><td className="text-right tabular-nums text-fg">{s.amount !== null ? formatNaira(s.amount) : '—'}</td></tr>)}</tbody></table>
              </details>
            </Card>
          ))}
        </div>
      )}
    </Loading>
  );
}

function Purchases({ api }: { api: Api }) {
  const { data, err } = useData<{ purchases: Purchase[] }>(api, '/api/customer/purchases', { purchases: SAMPLE_PURCHASES });
  return (
    <Loading data={data} err={err}>
      {data && !data.purchases.length ? <Empty>No purchases financed through Pay with ARAF yet.</Empty> : (
        <ul className="space-y-3">
          {data?.purchases.map((p) => (
            <li key={p.application_reference}>
              <Card>
                <p className="font-medium text-fg">{p.merchant} · {p.product}</p>
                <p className="text-xs text-muted">Order <span className="font-mono">{p.order_reference}</span> · {p.purchase_amount !== null ? formatNaira(p.purchase_amount) : '—'}{DD_DEMO && <span className="ml-2 rounded border border-border px-1.5 py-0.5">Sample transaction</span>}</p>
                <p className="mt-2 text-sm text-muted">Vendor payment: {p.vendor_payment_status ? label(p.vendor_payment_status) : 'Not yet'} · Goods release: {p.goods_release_status ? label(p.goods_release_status) : 'Not yet'} · Dispatch: {p.dispatch_status ? 'Dispatched' : 'Not yet'} · Delivery: {p.delivery_status ? 'Delivered' : 'Not yet'}</p>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </Loading>
  );
}

function DocumentsTab({ api }: { api: Api }) {
  const { data, err } = useData<Documents>(api, '/api/customer/documents', SAMPLE_DOCUMENTS);
  const none = data && !data.acknowledgements.length && !data.accepted_offers.length && !data.financing_documents.length;
  return (
    <Loading data={data} err={err}>
      {none ? <Empty>Your acknowledgements, offers and agreements will appear here.</Empty> : (
        <div className="space-y-4">
          <Card title="Acceptance acknowledgements">
            <ul className="space-y-2 text-sm">{data?.acknowledgements.map((a) => <li key={a.acceptance_reference} className="text-muted"><span className="font-mono text-fg">{a.acceptance_reference}</span> · {a.type === 'REGISTRATION' ? 'ARAF registration' : 'Application sign-off'}{a.application_reference ? ` · ${a.application_reference}` : ''} · {formatDateTime(a.accepted_at)}{a.type !== 'REGISTRATION' && a.application_reference && <> · <a className="font-medium text-gold-strong underline" href={`/api/customer/applications/${encodeURIComponent(a.application_reference)}/acknowledgement.pdf`}>Download</a></>}</li>)}</ul>
          </Card>
          {!!data?.financing_documents.length && <Card title="Financing documents"><ul className="space-y-1 text-sm text-muted">{data.financing_documents.map((d) => <li key={d.id}>{label(d.type)} · {d.application_reference} · {d.signed_at ? `Signed ${formatDate(d.signed_at)}` : 'Awaiting signature'}</li>)}</ul></Card>}
        </div>
      )}
    </Loading>
  );
}

function ProfileTab({ profile }: { profile: Profile }) {
  return (
    <div className="space-y-4">
      {DD_DEMO && <Alert tone="info" title="Live Dear & Daily profile">Your name, email and phone come from your signed-in Dear &amp; Daily customer profile. BVN and bank details are intentionally not shown in this demo.</Alert>}
      <Card title="Your details">
        <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-muted">Name</dt><dd className="text-right text-fg">{profile.first_name} {profile.last_name}</dd>
          {profile.bvn && <><dt className="text-muted">BVN</dt><dd className="text-right font-mono text-fg">{profile.bvn}</dd></>}
          <dt className="text-muted">{profile.bvn ? 'Phone linked to BVN' : 'Phone'}</dt><dd className="text-right text-fg">{profile.phone ?? '—'}</dd>
          <dt className="text-muted">Email</dt><dd className="text-right text-fg">{profile.email ?? '—'}</dd>
          <dt className="text-muted">Member since</dt><dd className="text-right text-fg">{profile.registered_at ? formatDate(profile.registered_at) : '—'}</dd>
        </dl>
        <p className="mt-3 text-xs text-muted">{DD_DEMO ? 'These contact details come from Dear & Daily and can only be changed there.' : 'Identity details come from your BVN record and can’t be edited here. To change your contact details, please contact support.'}</p>
      </Card>
      <Card title="Alternative Bank accounts">
        {profile.altbank_accounts.length ? <ul className="space-y-1 text-sm text-muted">{profile.altbank_accounts.map((a) => <li key={a.account_number}>{a.account_name} · <span className="font-mono">{a.account_number}</span> · {a.product}</li>)}</ul> : <Empty>No verified Alternative Bank account linked yet. You’ll be guided to verify or open one when an application needs it.</Empty>}
      </Card>
      <Card title="Security">
        <p className="text-sm text-muted">Sign in with Google or a one-time code sent to your email. BVN is used only for identity checks when you apply for financing. Never share a sign-in code with anyone.</p>
      </Card>
    </div>
  );
}

function Support() {
  return (
    <div className="space-y-4">
      <Card title="Help and support">
        <p className="text-sm text-muted">For questions about an application or financing, quote your application reference (it starts with “ARAF-”) when you contact The Alternative Bank through its official channels. Complaint submission and tracking in the dashboard is a planned follow-up; until then, complaints are handled through the Bank’s existing channels.</p>
      </Card>
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<Skeleton className="m-4 h-48" />}>
      <Account />
    </Suspense>
  );
}
