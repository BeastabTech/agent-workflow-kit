import * as React from 'react';
import { cn } from '@/lib/utils';

const variants = {
  primary: 'bg-zinc-900 text-white hover:bg-zinc-700',
  outline: 'border border-zinc-300 bg-white hover:bg-zinc-100',
  danger: 'bg-red-600 text-white hover:bg-red-500',
};

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants;
}

export function Button({ variant = 'primary', className, ...props }: ButtonProps) {
  return <button className={cn('inline-flex h-9 items-center justify-center rounded-md px-4 text-sm font-medium transition-colors disabled:opacity-50', variants[variant], className)} {...props} />;
}
