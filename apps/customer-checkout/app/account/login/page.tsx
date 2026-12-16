import type { Metadata } from 'next';
import Link from 'next/link';
import { CustomerLoginForm } from '@/components/account/CustomerAuthForms';

export const metadata: Metadata = { title: 'Sign in' };

export default function CustomerLoginPage() {
  return (
    <div className="mx-auto grid min-h-[calc(100vh-9rem)] max-w-6xl items-center gap-12 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_0.85fr]">
      <div className="mx-auto w-full max-w-md"><CustomerLoginForm /></div>
      <aside className="hidden overflow-hidden rounded-2xl bg-[#102b2a] p-9 text-white lg:block">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#d9c28a]">One account. Connected services.</p>
        <h2 className="mt-4 text-3xl font-semibold leading-tight">Your credit journey, in one place.</h2>
        <p className="mt-4 text-sm leading-relaxed text-white/75">Use your Pay with ARAF account to follow financing applications started through participating platforms.</p>
        <div className="mt-10 grid grid-cols-2 gap-3">
          {['Dear & Daily', 'AltMall', 'AltMobile', 'AltDrive'].map((name) => (
            <div key={name} className="rounded-lg border border-white/15 bg-white/5 px-4 py-4 text-sm font-medium">{name}</div>
          ))}
        </div>
        <p className="mt-10 text-xs text-white/55">Access to each service depends on its availability and account-linking arrangements.</p>
      </aside>
    </div>
  );
}
