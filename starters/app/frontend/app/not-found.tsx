import { Compass } from 'lucide-react';
import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center p-6 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/10 text-accent">
        <Compass size={26} aria-hidden />
      </span>
      <p className="mt-5 font-mono text-xs uppercase tracking-[0.2em] text-accent">Error 404</p>
      <h1 className="mt-1 font-display text-5xl tracking-wide text-ink">Page not found</h1>
      <p className="mt-2 max-w-sm text-sm text-muted">The link may be old, or the page was moved.</p>
      <Link href="/" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 text-sm font-semibold text-accent-ink hover:bg-accent-strong">
        Go home
      </Link>
    </main>
  );
}
