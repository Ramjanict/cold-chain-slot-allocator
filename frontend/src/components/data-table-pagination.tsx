'use client';

import React, { useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import CommonSelect from '@/components/common-select';
import { cn } from '@/lib/utils';

interface DataTablePaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  pageSizeOptions?: readonly number[];
  onPageSizeChange?: (size: number) => void;
  itemLabel?: string;
  compact?: boolean;
  className?: string;
}

type PageToken = number | 'ellipsis-left' | 'ellipsis-right';

function buildPageTokens(currentPage: number, totalPages: number): PageToken[] {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const tokens: PageToken[] = [1];
  const windowStart = Math.max(2, currentPage - 1);
  const windowEnd = Math.min(totalPages - 1, currentPage + 1);

  if (windowStart > 2) tokens.push('ellipsis-left');
  for (let p = windowStart; p <= windowEnd; p++) tokens.push(p);
  if (windowEnd < totalPages - 1) tokens.push('ellipsis-right');
  tokens.push(totalPages);

  return tokens;
}

export function DataTablePagination({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  pageSizeOptions,
  onPageSizeChange,
  itemLabel = 'items',
  compact = false,
  className,
}: DataTablePaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const rangeStart = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, totalItems);

  const pageTokens = useMemo(
    () => buildPageTokens(safePage, totalPages),
    [safePage, totalPages],
  );

  const showSizePicker =
    !compact && Boolean(pageSizeOptions?.length) && Boolean(onPageSizeChange);
  const showJumpEnds = !compact && totalPages > 3;

  return (
    <nav
      aria-label="Pagination"
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/40',
        compact ? 'px-3 py-2.5' : 'px-5 py-3.5',
        className,
      )}
    >
      {/* Left: Range summary + optional page size selector */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
        <span className="tabular-nums whitespace-nowrap">
          {compact ? (
            <>
              <span className="font-semibold text-slate-800">
                {rangeStart}–{rangeEnd}
              </span>{' '}
              of{' '}
              <span className="font-semibold text-slate-800">{totalItems}</span>
            </>
          ) : (
            <>
              Showing{' '}
              <span className="font-semibold text-slate-800">
                {rangeStart}–{rangeEnd}
              </span>{' '}
              of{' '}
              <span className="font-semibold text-slate-800">{totalItems}</span>{' '}
              {itemLabel}
            </>
          )}
        </span>

        {showSizePicker && pageSizeOptions && onPageSizeChange && (
          <div className="flex items-center gap-2 pl-3 border-l border-slate-200">
            <span className="text-[11px] text-slate-500 whitespace-nowrap">
              Per page
            </span>
            <CommonSelect
              className="h-7 w-[68px] rounded-lg bg-white text-xs"
              value={String(pageSize)}
              onValueChange={(val) => onPageSizeChange(Number(val))}
              item={pageSizeOptions.map((size) => ({
                value: String(size),
                label: String(size),
              }))}
              aria-label="Rows per page"
            />
          </div>
        )}
      </div>

      {/* Right: Numbered pill pagination controls */}
      <div className="flex items-center gap-1">
        {showJumpEnds && (
          <Button
            variant="outline"
            size="icon-sm"
            disabled={safePage <= 1}
            onClick={() => onPageChange(1)}
            aria-label="First page"
            title="First page"
          >
            <ChevronsLeft className="h-3.5 w-3.5" />
          </Button>
        )}

        <Button
          variant="outline"
          size={compact ? 'icon-xs' : 'icon-sm'}
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          aria-label="Previous page"
          title="Previous page"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </Button>

        <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200/80 bg-white p-0.5 shadow-sm">
          {pageTokens.map((token) =>
            typeof token === 'number' ? (
              <Button
                key={token}
                variant={token === safePage ? 'default' : 'ghost'}
                size="xs"
                onClick={() => onPageChange(token)}
                aria-current={token === safePage ? 'page' : undefined}
                aria-label={`Page ${token}`}
                className={cn(
                  'font-semibold tabular-nums shadow-none',
                  compact ? 'h-6 min-w-[24px] px-1.5 text-[11px]' : 'h-7 min-w-[28px] px-2 text-xs',
                  token === safePage && 'shadow-[0_2px_8px_rgba(37,99,235,0.3)]',
                )}
              >
                {token}
              </Button>
            ) : (
              <span
                key={token}
                className={cn(
                  'inline-flex items-center justify-center text-xs text-slate-400 select-none',
                  compact ? 'h-6 w-5' : 'h-7 w-6',
                )}
              >
                …
              </span>
            ),
          )}
        </div>

        <Button
          variant="outline"
          size={compact ? 'icon-xs' : 'icon-sm'}
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          aria-label="Next page"
          title="Next page"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>

        {showJumpEnds && (
          <Button
            variant="outline"
            size="icon-sm"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(totalPages)}
            aria-label="Last page"
            title="Last page"
          >
            <ChevronsRight className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </nav>
  );
}
