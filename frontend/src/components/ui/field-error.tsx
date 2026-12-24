import React from 'react';
import { AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface FieldErrorProps {
  message?: string;
  className?: string;
}

/**
 * Shared accessible per-field validation error message for React Hook Form + Zod forms.
 */
export function FieldError({ message, className }: FieldErrorProps) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className={cn(
        'flex items-center gap-1 text-[11px] font-medium text-rose-600 leading-snug',
        className,
      )}
    >
      <AlertCircle className="h-3 w-3 shrink-0" />
      <span>{message}</span>
    </p>
  );
}
