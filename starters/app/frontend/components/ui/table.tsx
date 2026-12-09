import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * A table that turns into one card per row on phones (rules in app/globals.css, `table-cards`).
 * Give every <Td> a `label` (shown above the value on phones) and one cell `primary` (the card title).
 * Leave `label` off the actions cell: it then spans the whole card.
 */
export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full md:overflow-x-auto">
      <table className={cn('table-cards w-full text-left text-sm', className)} {...props} />
    </div>
  );
}

export function Th({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return <th className={cn('border-b border-line bg-sunken/60 px-4 py-3 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-faint', className)} {...props} />;
}

export function Td({ label, primary, className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement> & { label?: string; primary?: boolean }) {
  return <td data-label={primary ? undefined : label} data-primary={primary || undefined} className={cn('border-b border-line px-4 py-3 align-middle text-ink', primary && 'font-medium', className)} {...props} />;
}
