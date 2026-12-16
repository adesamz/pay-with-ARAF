'use client';

import { useState, type FormEvent } from 'react';

type VerificationMethod = 'sms' | 'email' | 'authenticator';

const methods: { value: VerificationMethod; title: string; description: string }[] = [
  { value: 'sms', title: 'SMS OTP', description: 'Receive a one-time verification code on your phone.' },
  { value: 'email', title: 'Email OTP', description: 'Receive a one-time verification code by email.' },
  { value: 'authenticator', title: 'Google Authenticator', description: 'Use a time-based code from your authenticator app.' },
];

export function CustomerRegistrationForm() {
  const [method, setMethod] = useState<VerificationMethod>('email');
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState('');

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice('Registration is not connected yet. This preview has not created an account or saved or sent your details.');
  }

  return (
    <section>
      <div className="mb-7">
        <p className="text-xs font-semibold uppercase tracking-widest text-gold-strong">Pay with ARAF · Customer account</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Create your account</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">Enter your details and choose one verification method.</p>
      </div>

      <div className="rounded-lg border border-info/40 bg-info-soft/40 px-4 py-3 text-sm leading-relaxed">
        <strong>Preview only.</strong> Secure registration and verification are not connected yet. Do not enter a real password or sensitive personal information. This form does not save or submit your details.
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Full name</span>
          <input name="fullName" required autoComplete="name" placeholder="Your full name" className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-sm" />
        </label>

        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Email address</span>
          <input name="email" required type="email" autoComplete="email" placeholder="you@example.com" className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-sm" />
        </label>

        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Phone number <span className="font-normal text-muted">(optional unless SMS OTP is selected)</span></span>
          <input name="phone" type="tel" autoComplete="tel" required={method === 'sms'} pattern="^\+234[0-9]{10}$" title="Enter a Nigerian number in this format: +2348012345678" placeholder="+2348012345678" className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-sm" />
          {method === 'sms' && <span className="block text-xs text-muted">Required for SMS verification. Use +234 followed by your 10-digit number, without the leading zero.</span>}
        </label>

        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Password</span>
          <span className="relative block">
            <input name="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} required placeholder="Create a password (at least 8 characters)" className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 pr-20 text-sm" />
            <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-3 text-xs font-semibold text-gold-strong">{showPassword ? 'Hide' : 'Show'}</button>
          </span>
        </label>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Choose one verification method</legend>
          {methods.map(item => (
            <label key={item.value} className={method === item.value ? 'flex cursor-pointer gap-3 rounded-lg border border-gold-strong bg-gold-soft/40 p-3' : 'flex cursor-pointer gap-3 rounded-lg border border-border-strong p-3'}>
              <input type="radio" name="verificationMethod" value={item.value} checked={method === item.value} onChange={() => { setMethod(item.value); setNotice(''); }} className="mt-1" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{item.title}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">{item.description}</span>
              </span>
              <span className="self-center whitespace-nowrap rounded-full bg-surface-2 px-2 py-1 text-[10px] font-semibold text-muted">Not active</span>
            </label>
          ))}
        </fieldset>

        <label className="flex items-start gap-2 text-sm leading-relaxed text-muted">
          <input type="checkbox" name="termsAccepted" required className="mt-1" />
          <span>I agree to the <a href="/terms" className="font-semibold text-gold-strong underline">Terms of Service</a> and <a href="/privacy" className="font-semibold text-gold-strong underline">Privacy Policy</a>.</span>
        </label>

        {notice && <p role="status" className="rounded-md border border-info/40 bg-info-soft/40 px-4 py-3 text-sm">{notice}</p>}
        <button type="submit" className="h-12 w-full rounded-md bg-ink px-5 text-sm font-semibold text-ink-contrast">Create account</button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">Already have an account? <a href="/account/login" className="font-semibold text-gold-strong hover:underline">Sign in</a></p>
    </section>
  );
}
