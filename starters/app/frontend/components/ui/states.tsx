import { AlertTriangle, Inbox, type LucideIcon } from 'lucide-react';
import * as React from 'react';
import { Button } from './button';

/**
 * The states every data screen needs besides "here is the data". Use these, never a bare
 * "Loading…" or an empty table: the user must always see what is going on and what to do next.
 */
export function LoadingState({ rows = 3, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-2 p-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-12 animate-pulse rounded-xl bg-sunken" />
      ))}
    </div>
  );
}

export function EmptyState({ title, text, icon: Icon = Inbox, action }: { title: string; text?: React.ReactNode; icon?: LucideIcon; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-5 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sunken text-faint">
        <Icon size={22} aria-hidden />
      </span>
      <p className="mt-3 font-semibold text-ink">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ text = 'Could not load this.', onRetry }: { text?: React.ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert" className="m-4 flex flex-col items-center rounded-2xl bg-danger/10 px-5 py-8 text-center">
      <AlertTriangle size={22} className="text-danger" aria-hidden />
      <p className="mt-2 text-sm text-danger">{text}</p>
      {onRetry && (
        <Button variant="ghost" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
