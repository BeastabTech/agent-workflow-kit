import * as React from 'react';
import { cn } from '@/lib/utils';

export const Table = ({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) => <table className={cn('w-full text-left text-sm', className)} {...props} />;
export const Th = ({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) => <th className={cn('border-b border-zinc-200 px-3 py-2 font-medium text-zinc-500', className)} {...props} />;
export const Td = ({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) => <td className={cn('border-b border-zinc-100 px-3 py-2', className)} {...props} />;
