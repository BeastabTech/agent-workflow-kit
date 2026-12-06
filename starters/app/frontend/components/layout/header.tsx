'use client';

import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';

export function Header() {
  const { user, logout } = useAuth();
  return (
    <header className="flex h-14 items-center justify-between border-b border-zinc-200 bg-white px-6">
      <span className="font-semibold">__APP_NAME__</span>
      <div className="flex items-center gap-3 text-sm">
        <span className="text-zinc-600">
          {user?.name} · {user?.role}
        </span>
        <Button variant="outline" onClick={logout}>
          Sign out
        </Button>
      </div>
    </header>
  );
}
