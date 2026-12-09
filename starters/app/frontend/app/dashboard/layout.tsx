'use client';

import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Header } from '@/components/layout/header';
import { Sidebar } from '@/components/layout/sidebar';
import { useAuth } from '@/components/providers/auth-provider';

/** Everything under /dashboard needs a signed-in user. This is the one place that checks it. */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [user, loading, router]);

  // Until we know who the user is, show only a spinner: a signed-out visitor never sees the page.
  if (loading || !user) {
    return (
      <div role="status" aria-label="Loading" className="flex min-h-dvh items-center justify-center text-faint">
        <Loader2 size={24} className="animate-spin" aria-hidden />
      </div>
    );
  }

  return (
    <div className="min-h-dvh">
      <Header onMenu={() => setMenuOpen(true)} />
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
      <main className="min-w-0 pt-14 md:ml-64 md:pt-0">{children}</main>
    </div>
  );
}
