'use client';

import { Button, Logo, ThemeToggle } from '@araf/ui';

export default function CustomerRegisterPage() {
  const startRegistration = () => {
    window.location.assign('/api/customer/auth/dear-daily/start?return_to=%2Faccount');
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col px-4">
      <header className="flex items-center justify-between py-4">
        <Logo />
        <ThemeToggle />
      </header>
      <section className="my-auto space-y-6 rounded-xl border border-border bg-surface p-6 sm:p-8">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Customer registration</p>
          <h1 className="text-2xl font-semibold text-fg">Create your Pay with ARAF account</h1>
          <p className="text-sm leading-6 text-muted">
            Register securely with the email address and password you already use on Dear &amp; Daily. We verify your
            identity there, then create your Pay with ARAF customer profile.
          </p>
        </div>
        <div className="rounded-lg border border-border bg-surface-subtle p-4">
          <h2 className="font-semibold text-fg">Protect your account with Google Authenticator</h2>
          <p className="mt-1 text-sm text-muted">
            After registration, open your ARAF profile and scan the setup QR code with Google Authenticator. You will
            use its 6-digit code as an additional sign-in check.
          </p>
        </div>
        <Button type="button" size="lg" block onClick={startRegistration}>Continue with Dear &amp; Daily</Button>
        <p className="text-center text-xs text-muted">
          Already registered? <a className="font-medium text-gold-strong underline" href="/account">Sign in to your account</a>
        </p>
        <p className="text-center text-xs text-muted">
          Your Dear &amp; Daily password is never shared with or stored by Pay with ARAF.
        </p>
      </section>
    </main>
  );
}
