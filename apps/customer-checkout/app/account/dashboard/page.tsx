import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Customer dashboard' };

const services = [
  { name: 'Dear & Daily', detail: 'Shopping and lifestyle', state: 'Integration planned' },
  { name: 'AltMall', detail: 'Marketplace', state: 'Integration planned' },
  { name: 'AltMobile', detail: 'Mobile services', state: 'Coming later' },
  { name: 'AltDrive', detail: 'Mobility services', state: 'Coming later' },
];

export default function CustomerDashboardPreview() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gold-strong">Customer workspace · Preview</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Your account overview</h1>
          <p className="mt-2 text-sm text-muted">A preview of the account experience. No real customer data is displayed.</p>
        </div>
        <Link href="/account/login" className="rounded-md border border-border-strong px-4 py-2 text-sm font-medium hover:bg-surface-2">Sign in preview</Link>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <section className="rounded-xl border border-border bg-surface p-5 md:col-span-2">
          <p className="text-sm font-medium text-muted">Credit application status</p>
          <h2 className="mt-3 text-2xl font-semibold">No active applications</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">When you apply for credit through a participating platform, your application progress and decision will appear here.</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <span className="rounded-full bg-surface-2 px-3 py-1.5 text-xs font-medium text-muted">Identity: Not verified</span>
            <span className="rounded-full bg-surface-2 px-3 py-1.5 text-xs font-medium text-muted">Credit assessment: Not started</span>
          </div>
        </section>
        <section className="rounded-xl border border-border bg-surface p-5">
          <p className="text-sm font-medium text-muted">Credit profile</p>
          <p className="mt-3 text-lg font-semibold">Not yet available</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">Any credit information shown here will come from authorised assessment services after verification and consent.</p>
        </section>
      </div>

      <section className="mt-8">
        <div className="flex items-end justify-between gap-3">
          <div><h2 className="text-xl font-semibold">Connected platforms</h2><p className="mt-1 text-sm text-muted">Participating services connected to your Pay with ARAF identity.</p></div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {services.map((service) => (
            <div key={service.name} className="rounded-xl border border-border bg-surface p-5">
              <p className="font-semibold">{service.name}</p>
              <p className="mt-1 text-sm text-muted">{service.detail}</p>
              <p className="mt-5 text-xs font-medium text-gold-strong">{service.state}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-8 rounded-xl border border-border bg-surface p-5">
        <h2 className="font-semibold">Recent activity</h2>
        <p className="mt-2 text-sm text-muted">Your application and purchase activity will appear here once your account is connected.</p>
      </section>

      <p className="mt-8 rounded-lg border border-warning/40 bg-warning-soft/40 px-4 py-3 text-xs leading-relaxed text-muted">
        Development preview only. This dashboard uses placeholder states. It does not calculate, display or make credit decisions and is not connected to customer records.
      </p>
    </div>
  );
}
