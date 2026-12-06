'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { cn } from '@/lib/utils';

// Add a page: create app/dashboard/<name>/page.tsx and one line here.
const links = [
  { href: '/dashboard', label: 'Home', adminOnly: false },
  { href: '/dashboard/users', label: 'Users', adminOnly: true },
];

export function Sidebar() {
  const pathname = usePathname();
  const { user } = useAuth();
  return (
    <nav className="w-48 shrink-0 border-r border-zinc-200 bg-white p-3">
      {links
        // Hiding a link is only for a tidy menu. The backend is what really refuses a non-admin.
        .filter((link) => !link.adminOnly || user?.role === 'ADMIN')
        .map((link) => (
          <Link key={link.href} href={link.href} className={cn('block rounded-md px-3 py-2 text-sm hover:bg-zinc-100', pathname === link.href && 'bg-zinc-100 font-medium')}>
            {link.label}
          </Link>
        ))}
    </nav>
  );
}
