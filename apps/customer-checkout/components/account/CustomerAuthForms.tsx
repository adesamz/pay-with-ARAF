'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';

export function CustomerLoginForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState('');

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice('Customer sign-in is not connected to the database yet. No credentials have been saved or sent.');
  }

  return (
    <section>
      <div className="mb-7">
        <p className="text-xs font-semibold uppercase tracking-widest text-gold-strong">Pay with ARAF · Customer account</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Welcome back</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">Sign in to continue to your customer account.</p>
      </div>
      <div className="rounded-lg border border-info/40 bg-info-soft/40 px-4 py-3 text-sm leading-relaxed">
        <strong>Preview only.</strong> Database authentication is not connected yet. Do not enter a real password. This form does not save or submit credentials.
      </div>
      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Email address or phone number</span>
          <input name="identifier" required autoComplete="username" placeholder="Email or +2348012345678" className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-sm" />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Password</span>
          <span className="relative block">
            <input name="password" required type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 pr-20 text-sm" />
            <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-3 text-xs font-semibold text-gold-strong">{showPassword ? 'Hide' : 'Show'}</button>
          </span>
        </label>
        <div className="flex items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" name="rememberMe" /> Remember me</label>
          <Link href="/account/forgot-password" className="text-sm font-semibold text-gold-strong hover:underline">Forgot password?</Link>
        </div>
        {notice && <p role="status" className="rounded-md border border-info/40 bg-info-soft/40 px-4 py-3 text-sm">{notice}</p>}
        <button type="submit" className="h-12 w-full rounded-md bg-ink px-5 text-sm font-semibold text-ink-contrast">Sign in</button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">Don&apos;t have an account? <Link href="/account/register" className="font-semibold text-gold-strong hover:underline">Register</Link></p>
    </section>
  );
}

export function CustomerForgotPasswordForm() {
  const [notice, setNotice] = useState('');

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice('Password reset is not active yet. Email/SMS delivery and secure reset tokens must be connected before this can send a code.');
  }

  return (
    <section>
      <div className="mb-7">
        <p className="text-xs font-semibold uppercase tracking-widest text-gold-strong">Pay with ARAF · Account recovery</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Forgot your password?</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">Enter the email address or phone number associated with your account.</p>
      </div>
      <div className="rounded-lg border border-info/40 bg-info-soft/40 px-4 py-3 text-sm leading-relaxed">
        <strong>Preview only.</strong> Password recovery is not connected. No reset code will be sent and no information will be saved.
      </div>
      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Email address or phone number</span>
          <input name="identifier" required autoComplete="username" placeholder="you@example.com or +2348012345678" className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-sm" />
        </label>
        {notice && <p role="status" className="rounded-md border border-info/40 bg-info-soft/40 px-4 py-3 text-sm">{notice}</p>}
        <button type="submit" className="h-12 w-full rounded-md bg-ink px-5 text-sm font-semibold text-ink-contrast">Continue</button>
      </form>
      <p className="mt-6 text-center text-sm text-muted"><Link href="/account/login" className="font-semibold text-gold-strong hover:underline">Back to sign in</Link></p>
      <p className="mt-3 text-center text-sm text-muted">Don&apos;t have an account? <Link href="/account/register" className="font-semibold text-gold-strong hover:underline">Register</Link></p>
    </section>
  );
}
