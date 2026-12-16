import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Forgot password' };

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-16 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-widest text-gold-strong">Pay with ARAF · Demo portal</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Reset your password</h1>
      <div className="mt-6 rounded-lg border border-info/40 bg-info-soft/40 px-4 py-3 text-sm">
        Password reset by email is not available in this demo. Demo accounts are stored only in this browser. Create a new demo account to continue.
      </div>
      <p className="mt-6 text-center text-sm text-muted">
        <Link href="/account/register" className="font-semibold text-gold-strong hover:underline">Create a new demo account</Link>
        {' · '}
        <Link href="/account/login" className="font-semibold text-gold-strong hover:underline">Back to sign in</Link>
      </p>
    </div>
  );
}
