import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@araf/ui';

export const metadata: Metadata = {
  title: { default: 'Your account · Pay with ARAF', template: '%s · Pay with ARAF' },
  description: 'Manage your Pay with ARAF customer account and credit applications.',
  robots: { index: false, follow: false },
};

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link href="/" aria-label="Pay with ARAF home"><Logo /></Link>
          <span className="hidden h-6 w-px bg-border sm:block" />
          <span className="hidden text-sm text-muted sm:block">Customer account</span>
          <nav className="ml-auto flex items-center gap-2 text-sm">
            <Link href="/account/login" className="rounded-md px-3 py-2 font-medium text-muted hover:bg-surface-2 hover:text-fg">Sign in</Link>
            <Link href="/account/register" className="rounded-md bg-ink px-4 py-2 font-semibold text-ink-contrast hover:opacity-90">Create account</Link>
          </nav>
        </div>
      </header>
      <main>{children}</main>
      <footer className="border-t border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-3 px-4 py-6 text-xs text-subtle sm:px-6">
          <span>Pay with ARAF · The Alternative Bank</span>
          <span>Never share your password or one-time verification code.</span>
        </div>
      </footer>
    </div>
  );
}
