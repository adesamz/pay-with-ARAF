'use client';

import { useEffect, useState, type ReactNode } from 'react';

type DemoSession = { name: string; email: string };
export function DemoSessionGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<DemoSession | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const value = sessionStorage.getItem('araf-demo-session-v1');
      if (value) setSession(JSON.parse(value) as DemoSession);
      else window.location.replace('/account/login');
    } catch {
      window.location.replace('/account/login');
    } finally { setReady(true); }
  }, []);

  if (!ready || !session) return <div className="mx-auto max-w-6xl px-4 py-20 text-center text-sm text-muted">Checking demo session…</div>;

  return (
    <>
      <div className="border-b border-border bg-surface-2">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div><p className="text-sm font-semibold">Welcome, {session.name}</p><p className="text-xs text-muted">{session.email} · Demo account</p></div>
          <button type="button" onClick={() => { sessionStorage.removeItem('araf-demo-session-v1'); window.location.assign('/account/login'); }} className="rounded-md border border-border-strong px-3 py-2 text-xs font-semibold">Sign out</button>
        </div>
      </div>
      {children}
    </>
  );
}
