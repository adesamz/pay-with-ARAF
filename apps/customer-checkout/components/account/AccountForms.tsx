'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';

type Mode = 'login' | 'register';

export function AccountForm({ mode }: { mode: Mode }) {
  const [notice, setNotice] = useState(false);
  const register = mode === 'register';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(true);
  }

  return (
    <div>
      <div className="mb-7">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gold-strong">Your Alt ecosystem account</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
          {register ? 'Create your account' : 'Welcome back'}
        </h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
          {register
            ? 'Create one account to manage your Pay with ARAF credit applications and access participating Alt ecosystem services.'
            : 'Sign in to view your profile, credit applications and connected services.'}
        </p>
      </div>

      <div className="rounded-lg border border-info/40 bg-info-soft/40 px-4 py-3 text-sm text-fg">
        <strong>Development preview.</strong> Customer authentication is not connected yet. Do not enter real passwords, BVNs or personal financial information here.
      </div>

      <form onSubmit={submit} className="mt-6 space-y-4">
        {register && (
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-fg">Full name</span>
            <input required autoComplete="name" placeholder="Enter your full name" className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-sm outline-none focus:border-focus focus:ring-2 focus:ring-focus/20" />
          </label>
        )}
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-fg">{register ? 'Email address' : 'Email or phone number'}</span>
          <input required autoComplete={register ? 'email' : 'username'} type={register ? 'email' : 'text'} placeholder={register ? 'you@example.com' : 'Enter your email or phone'} className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-sm outline-none focus:border-focus focus:ring-2 focus:ring-focus/20" />
        </label>
        {register && (
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-fg">Phone number</span>
            <input required type="tel" autoComplete="tel" placeholder="+234 800 000 0000" className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-sm outline-none focus:border-focus focus:ring-2 focus:ring-focus/20" />
          </label>
        )}
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-fg">Password</span>
          <input required type="password" autoComplete={register ? 'new-password' : 'current-password'} placeholder={register ? 'Create a password' : 'Enter your password'} className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-sm outline-none focus:border-focus focus:ring-2 focus:ring-focus/20" />
        </label>
        {register && (
          <label className="flex items-start gap-2 text-xs leading-relaxed text-muted">
            <input required type="checkbox" className="mt-0.5 accent-current" />
            <span>I agree to the Terms of Use and acknowledge the Privacy Notice. Credit checks require separate, explicit consent when I apply.</span>
          </label>
        )}
        {!register && <div className="text-right"><Link href="/account/recovery" className="text-sm font-medium text-gold-strong hover:underline">Forgot password?</Link></div>}
        <button type="submit" className="h-12 w-full rounded-md bg-ink px-5 text-sm font-semibold text-ink-contrast hover:opacity-90">
          {register ? 'Create account' : 'Sign in'}
        </button>
      </form>

      {notice && (
        <p role="status" className="mt-4 rounded-md border border-warning/40 bg-warning-soft/40 px-4 py-3 text-sm text-fg">
          This is a visual prototype. The account service will be connected after the customer identity API is implemented.
        </p>
      )}

      <p className="mt-6 text-center text-sm text-muted">
        {register ? 'Already have an account?' : "Don't have an account?"}{' '}
        <Link href={register ? '/account/login' : '/account/register'} className="font-semibold text-gold-strong hover:underline">
          {register ? 'Sign in' : 'Create one'}
        </Link>
      </p>
    </div>
  );
}
