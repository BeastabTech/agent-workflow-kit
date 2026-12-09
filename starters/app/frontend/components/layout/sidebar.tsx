'use client';

import { LayoutDashboard, LogOut, Moon, Sun, Users, X, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { applyTheme, currentTheme, type Theme } from '@/lib/theme';
import { cn } from '@/lib/utils';

interface NavLink {
  href: string;
  label: string;
  icon: LucideIcon;
}

// Add a page: create app/dashboard/<name>/page.tsx and one line here (an icon from lucide-react).
// Hiding a group is only for a tidy menu. The backend is what really refuses a non-admin.
const groups: { label: string; adminOnly?: boolean; links: NavLink[] }[] = [
  { label: 'Workspace', links: [{ href: '/dashboard', label: 'Home', icon: LayoutDashboard }] },
  { label: 'Admin', adminOnly: true, links: [{ href: '/dashboard/users', label: 'Users', icon: Users }] },
];

/** The app's mark: first letter of its name on the brand gradient. Replace with a real logo when there is one. */
export function LogoMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <span aria-hidden className={cn('flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-info font-display text-accent-ink', size === 'md' ? 'h-10 w-10 text-2xl' : 'h-8 w-8 text-xl')}>
      {'__APP_NAME__'.charAt(0).toUpperCase()}
    </span>
  );
}

/** Desktop: fixed on the left. Phones: a drawer that slides in (`open`) and closes on every navigation. */
export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const isActive = (href: string) => pathname === href || (href !== '/dashboard' && pathname.startsWith(`${href}/`));

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-scrim/60 md:hidden" onClick={onClose} aria-hidden />}
      <aside className={cn('fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-line bg-surface transition-transform duration-200 md:w-64 md:translate-x-0', open ? 'translate-x-0' : '-translate-x-full')}>
        <div className="flex items-center gap-3 px-5 py-6">
          <LogoMark />
          <div className="min-w-0 flex-1">
            <p className="font-bold leading-tight text-ink">__APP_NAME__</p>
            <p className="text-xs text-faint">Dashboard</p>
          </div>
          <button type="button" aria-label="Close menu" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-xl text-muted hover:bg-sunken md:hidden">
            <X size={18} aria-hidden />
          </button>
        </div>

        <nav aria-label="Main" className="flex-1 space-y-4 overflow-y-auto px-3">
          {groups
            .filter((g) => !g.adminOnly || user?.role === 'ADMIN')
            .map((g) => (
              <div key={g.label}>
                <p className="px-3 pb-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-faint">{g.label}</p>
                {g.links.map(({ href, label, icon: Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={onClose}
                    aria-current={isActive(href) ? 'page' : undefined}
                    className={cn('flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors', isActive(href) ? 'bg-accent/10 font-semibold text-accent shadow-[inset_3px_0_0_rgb(var(--accent))]' : 'text-muted hover:bg-sunken hover:text-ink')}
                  >
                    <Icon size={17} aria-hidden />
                    {label}
                  </Link>
                ))}
              </div>
            ))}
        </nav>

        <div className="space-y-1 border-t border-line p-3">
          {user && (
            <div className="mb-2 flex items-center gap-3 rounded-xl bg-sunken px-3 py-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-bold uppercase text-accent">{user.name.slice(0, 2)}</span>
              <div className="min-w-0 flex-1">
                <p className="overflow-hidden text-ellipsis whitespace-nowrap text-sm font-medium text-ink">{user.name}</p>
                <p className="overflow-hidden text-ellipsis whitespace-nowrap text-xs text-faint">{user.email}</p>
              </div>
              <Badge tone={user.role === 'ADMIN' ? 'accent' : 'neutral'}>{user.role === 'ADMIN' ? 'Admin' : 'User'}</Badge>
            </div>
          )}
          <ThemeToggle />
          <button type="button" onClick={logout} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm text-danger hover:bg-danger/10">
            <LogOut size={17} aria-hidden />
            Sign out
          </button>
        </div>
      </aside>
    </>
  );
}

function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('light');
  useEffect(() => setTheme(currentTheme()), []); // the class was set before React started
  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      onClick={() => {
        applyTheme(next);
        setTheme(next);
      }}
      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm text-muted hover:bg-sunken hover:text-ink"
    >
      {theme === 'dark' ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />}
      {theme === 'dark' ? 'Light mode' : 'Dark mode'}
    </button>
  );
}
