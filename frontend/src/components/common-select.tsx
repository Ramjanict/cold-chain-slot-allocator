'use client';

import * as React from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

export interface SelectOption<T extends string = string> {
  label: React.ReactNode;
  value: T;
  textValue?: string;
}

interface SelectProps<T extends string> {
  value: T | undefined;
  item: readonly SelectOption<T>[];
  w?: number | string;
  onValueChange: (val: T) => void;
  className?: string;
  arrow?: string;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
}

const CommonSelect = <T extends string>({
  value,
  item,
  w,
  onValueChange,
  disabled = false,
  className,
  placeholder,
  id,
  'aria-label': ariaLabel,
}: SelectProps<T>) => {
  const selected = item.find((option) => option.value === value);

  return (
    <Select
      value={value || undefined}
      onValueChange={(val) => onValueChange(val as T)}
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        aria-label={ariaLabel}
        style={
          w !== undefined
            ? {
                minWidth: typeof w === 'number' ? w : undefined,
                width: typeof w === 'string' ? w : undefined,
              }
            : undefined
        }
        className={cn(
          'w-full justify-between rounded-md border border-input bg-background shadow-sm',
          !value && 'text-muted-foreground',
          disabled && 'opacity-50 cursor-not-allowed',
          className,
        )}
      >
        {selected ? (
          <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-left text-slate-900">
            {selected.label}
          </span>
        ) : (
          <SelectValue placeholder={placeholder || 'Select Option'} />
        )}
      </SelectTrigger>

      <SelectContent className="rounded-xl border border-slate-200 bg-white shadow-md">
        {item.map((option, index) => (
          <SelectItem
            key={`${option.value}-${index}`}
            value={option.value}
            textValue={
              option.textValue ??
              (typeof option.label === 'string' ? option.label : option.value)
            }
            className="cursor-pointer rounded-lg px-3 py-2 text-sm text-slate-900 focus:bg-slate-100 focus:text-slate-900"
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

export { CommonSelect };
export default CommonSelect;
