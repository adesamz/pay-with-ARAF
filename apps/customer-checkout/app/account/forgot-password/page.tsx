import type { Metadata } from 'next';
import Link from 'next/link';
import { CustomerForgotPasswordForm } from '@/components/account/CustomerAuthForms';

export const metadata: Metadata = { title: 'Forgot password' };

export default function CustomerForgotPasswordPage() {
  return (
    <div className="mx-auto grid min-h-[calc(100vh-9rem)] max-w-6xl items-center gap-12 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_0.85fr]">
      <div className="mx-auto w-full max-w-md"><CustomerForgotPasswordForm /></div>
      <aside className="hidden rounded-2xl border border-border bg-surface p-9 lg:block">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gold-strong">Account recovery</p>
        <h2 className="mt-4 text-3xl font-semibold leading-tight tracking-tight">Let’s get you back on track.</h2>
        <p className="mt-4 text-sm leading-relaxed text-muted">When secure account recovery is connected, we’ll send a time-limited verification code to a contact method already linked to your account.</p>
        <p className="mt-8 text-sm"><Link href="/account/login" className="font-semibold text-gold-strong hover:underline">Return to sign in</Link></p>
      </aside>
    </div>
  );
}
