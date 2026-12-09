'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

/** Pill tabs or filter chips. On phones they scroll sideways instead of wrapping into a wall. */
export function Tabs<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: { value: T; label: React.ReactNode; count?: number }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={cn('inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors', on ? 'bg-accent text-accent-ink' : 'bg-surface text-muted hover:text-ink')}
          >
            {o.label}
            {o.count != null && <span className={cn('text-xs tabular-nums', on ? 'opacity-80' : 'text-faint')}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
