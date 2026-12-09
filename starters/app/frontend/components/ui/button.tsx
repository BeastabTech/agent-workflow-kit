import * as React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * One button look for the whole app. primary = the one main action of a screen; soft = secondary;
 * ghost = quiet (toolbar, cancel); danger = deletes; dangerSolid = the final "yes, delete" in a confirm.
 * Every size is at least 44px tall except `sm`, which is for dense rows on a desktop only.
 */
const variants = {
  primary: 'bg-accent text-accent-ink hover:bg-accent-strong',
  soft: 'bg-accent/10 text-accent hover:bg-accent/20',
  ghost: 'bg-sunken text-ink hover:bg-line',
  danger: 'bg-danger/10 text-danger hover:bg-danger/20',
  dangerSolid: 'bg-danger text-surface hover:opacity-90',
};
const sizes = { md: 'min-h-11 px-4 text-sm', sm: 'min-h-9 px-3 text-xs', icon: 'h-11 w-11 shrink-0' };

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  /** Shows a spinner and disables the button while an action runs. */
  busy?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ variant = 'primary', size = 'md', busy, disabled, className, children, type = 'button', ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    disabled={disabled || busy}
    aria-busy={busy || undefined}
    className={cn('inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50', variants[variant], sizes[size], className)}
    {...props}
  >
    {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}
    {children}
  </button>
));
Button.displayName = 'Button';
