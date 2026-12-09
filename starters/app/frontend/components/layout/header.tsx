'use client';

import { Menu } from 'lucide-react';
import { LogoMark } from './sidebar';

/** Phones only: the bar on top with the menu button. On a desktop the sidebar is always there. */
export function Header({ onMenu }: { onMenu: () => void }) {
  return (
    <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-page/90 px-3 backdrop-blur md:hidden">
      <button type="button" aria-label="Open menu" onClick={onMenu} className="flex h-11 w-11 items-center justify-center rounded-xl text-ink hover:bg-sunken">
        <Menu size={20} aria-hidden />
      </button>
      <LogoMark size="sm" />
      <span className="font-bold text-ink">__APP_NAME__</span>
    </header>
  );
}
