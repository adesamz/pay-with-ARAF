import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Account recovery' };

export default function AccountRecoveryPreview() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gold-strong">Account support</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Reset your password</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">Enter the email address or phone number associated with your account. The account recovery service will send a secure verification code.</p>
      <div className="mt-6 rounded-lg border border-warning/40 bg-warning-soft/40 px-4 py-3 text-sm text-fg"><strong>Development preview.</strong> Password recovery is not connected. Do not submit real contact details.</div>
      <form className="mt-6 space-y-4" onSubmit={(e) => e.preventDefault()}>
        <label className="block space-y-1.5"><span className="text-sm font-medium">Email or phone number</span><input type="text" required placeholder="Enter your registered email or phone" className="h-12 w-full rounded-md border border-border-strong bg-surface px-3 text-sm outline-none focus:border-focus focus:ring-2 focus:ring-focus/20" /></label>
        <button type="submit" className="h-12 w-full rounded-md bg-ink px-5 text-sm font-semibold text-ink-contrast">Continue</button>
      </form>
      <p className="mt-6 text-center text-sm"><Link href="/account/login" className="font-semibold text-gold-strong hover:underline">Back to sign in</Link></p>
    </div>
  );
}
