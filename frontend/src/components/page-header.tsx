import React from 'react';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  description: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  titleClassName?: string;
  descriptionClassName?: string;
  className?: string;
}

/**
 * Pure Server Component for consistent page headers across all App Router routes.
 */
export function PageHeader({
  title,
  description,
  badge,
  actions,
  titleClassName,
  descriptionClassName,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        'flex flex-col sm:flex-row sm:items-center justify-between gap-3',
        className,
      )}
    >
      <div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1
            className={cn(
              'text-[26px] font-bold tracking-tight text-[#0f1f3d] leading-tight',
              titleClassName,
            )}
          >
            {title}
          </h1>
          {badge}
        </div>
        <p className={cn('text-[13px] text-slate-500 mt-0.5', descriptionClassName)}>
          {description}
        </p>
      </div>
      {actions && <div className="flex items-center gap-2.5 flex-wrap">{actions}</div>}
    </div>
  );
}
