import type { LucideIcon } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Page building blocks: every screen is <Page> → <PageHeader> → one or more <Panel>s.
 * Same widths, spacing and headings everywhere, so a new page looks like the old ones for free.
 */
export function Page({ width = 'wide', className, children }: { width?: 'wide' | 'mid' | 'narrow'; className?: string; children: React.ReactNode }) {
  const max = { wide: 'max-w-6xl', mid: 'max-w-4xl', narrow: 'max-w-2xl' }[width];
  return <div className={cn('mx-auto w-full space-y-5 p-4 md:p-8', max, className)}>{children}</div>;
}

/** Small caps eyebrow, big display title, one-line description, actions on the right (under it on phones). */
export function PageHeader({ eyebrow, title, description, actions, hero = false, children }: { eyebrow?: string; title: string; description?: React.ReactNode; actions?: React.ReactNode; hero?: boolean; children?: React.ReactNode }) {
  return (
    <header className={cn(hero ? 'rounded-3xl border border-accent/15 bg-gradient-to-br from-accent/15 via-surface to-info/5 p-5 md:p-6' : 'pb-1')}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          {eyebrow && <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">{eyebrow}</p>}
          <h1 className="mt-1 font-display text-4xl leading-none tracking-wide text-ink md:text-5xl">{title}</h1>
          {description && <p className="mt-2 max-w-2xl text-sm text-muted">{description}</p>}
        </div>
        {actions && <div className="flex w-full flex-wrap gap-2 sm:w-auto">{actions}</div>}
      </div>
      {children && <div className="mt-5">{children}</div>}
    </header>
  );
}

/** A card section. `flush` = no padding inside (for tables and lists that run to the edges). */
export function Panel({ title, subtitle, icon: Icon, action, flush = false, className, children }: { title?: React.ReactNode; subtitle?: React.ReactNode; icon?: LucideIcon; action?: React.ReactNode; flush?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn('overflow-hidden rounded-2xl border border-line bg-surface', !flush && 'p-4 md:p-5', className)}>
      {(title || action) && (
        <div className={cn('flex items-start justify-between gap-3', flush ? 'border-b border-line p-4 md:px-5' : 'mb-4')}>
          <div className="min-w-0">
            {title && (
              <h2 className="flex items-center gap-2 font-semibold text-ink">
                {Icon && <Icon size={16} className="shrink-0 text-accent" aria-hidden />}
                {title}
              </h2>
            )}
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** A number with a label (KPI tile). Put 2–4 in a grid: `grid grid-cols-2 gap-3 md:grid-cols-4`. */
export function Stat({ label, value, detail, icon: Icon }: { label: string; value: React.ReactNode; detail?: React.ReactNode; icon?: LucideIcon }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-surface/80 p-4">
      <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
        {Icon && <Icon size={12} aria-hidden />}
        {label}
      </p>
      <div className="mt-1.5 break-words text-xl font-bold tabular-nums leading-tight text-ink md:text-2xl">{value}</div>
      {detail && <p className="mt-0.5 text-xs text-faint">{detail}</p>}
    </div>
  );
}
