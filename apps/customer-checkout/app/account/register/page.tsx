import type { Metadata } from 'next';
import { CustomerRegistrationForm } from '@/components/account/CustomerRegistrationForm';

export const metadata: Metadata = { title: 'Create account' };

export default function CustomerRegisterPage() {
  return (
    <div className="mx-auto grid min-h-[calc(100vh-9rem)] max-w-6xl items-center gap-12 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_0.85fr]">
      <div className="mx-auto w-full max-w-md"><CustomerRegistrationForm /></div>
      <aside className="hidden rounded-2xl border border-border bg-surface p-9 lg:block">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gold-strong">Getting started</p>
        <h2 className="mt-4 text-3xl font-semibold leading-tight tracking-tight">A simpler way to manage credit applications.</h2>
        <div className="mt-8 space-y-5">
          {[
            ['01', 'Create your account', 'Set up your central Pay with ARAF identity.'],
            ['02', 'Connect a purchase', 'Continue from Dear & Daily or another participating platform.'],
            ['03', 'Complete verification', 'Provide identity information and consent when you submit a credit application.'],
            ['04', 'Track your application', 'See progress and decisions in your account.'],
          ].map(([number, title, description]) => (
            <div key={number} className="flex gap-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold-soft text-xs font-semibold text-gold-strong">{number}</span>
              <div><p className="font-semibold text-fg">{title}</p><p className="mt-1 text-sm leading-relaxed text-muted">{description}</p></div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
