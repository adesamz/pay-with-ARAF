import type { Metadata } from 'next';
import Link from 'next/link';
import { DemoSessionGate } from '@/components/account/DemoSessionGate';

export const metadata: Metadata = { title: 'Customer dashboard' };

const services = [
  { name: 'Dear & Daily', detail: 'Shopping and lifestyle', state: 'Demo connection' },
  { name: 'AltMall', detail: 'Marketplace', state: 'Planned connection' },
  { name: 'AltMobile', detail: 'Mobile services', state: 'Coming later' },
  { name: 'AltDrive', detail: 'Mobility services', state: 'Coming later' },
];

export default function CustomerDashboardPreview() {
  return (
    <DemoSessionGate>
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gold-strong">Customer workspace · Demo</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Your account overview</h1>
            <p className="mt-2 text-sm text-muted">A simulated customer dashboard for testing the account experience.</p>
          </div>
          <Link href="/account/login" className="rounded-md border border-border-strong px-4 py-2 text-sm font-medium hover:bg-surface-2">Account sign-in</Link>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <section className="rounded-xl border border-border bg-surface p-5 md:col-span-2">
            <p className="text-sm font-medium text-muted">Credit application status</p>
            <h2 className="mt-3 text-2xl font-semibold">No active applications</h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">When a participating platform sends a purchase application, its progress will appear here. This demo does not submit a real application.</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <span className="rounded-full bg-surface-2 px-3 py-1.5 text-xs font-medium text-muted">Identity: Demo only</span>
              <span className="rounded-full bg-surface-2 px-3 py-1.5 text-xs font-medium text-muted">Credit assessment: Not connected</span>
            </div>
          </section>
          <section className="rounded-xl border border-border bg-surface p-5">
            <p className="text-sm font-medium text-muted">Credit profile</p>
            <p className="mt-3 text-lg font-semibold">Not available in demo</p>
            <p className="mt-2 text-sm leading-relaxed text-muted">No credit checks, bureau enquiries or eligibility decisions are performed.</p>
          </section>
        </div>

        <section className="mt-8">
          <h2 className="text-xl font-semibold">Connected platforms</h2>
          <p className="mt-1 text-sm text-muted">The services intended to use one Pay with ARAF customer identity.</p>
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
          <p className="mt-2 text-sm text-muted">Demo purchase and application activity will appear here when the simulation is extended.</p>
        </section>

        <p className="mt-8 rounded-lg border border-warning/40 bg-warning-soft/40 px-4 py-3 text-xs leading-relaxed text-muted">
          Development simulation only. Demo accounts are stored in this browser. This dashboard is not connected to the production customer database, ARAF credit assessment, bank systems or merchant settlement.
        </p>
      </div>
    </DemoSessionGate>
  );
}
