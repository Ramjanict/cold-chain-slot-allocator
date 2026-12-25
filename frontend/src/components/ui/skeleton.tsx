import React from 'react';
import { cn } from '@/lib/utils';

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'skeleton-shimmer rounded-lg bg-slate-200/75',
        className,
      )}
      {...props}
    />
  );
}
