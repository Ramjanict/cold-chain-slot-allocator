'use client';

import React from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { downloadJsonSnapshot } from '@/lib/export-json';
import { cn } from '@/lib/utils';

interface ExportJsonButtonProps {
  label?: string;
  filenamePrefix: string;
  payload: unknown;
  successMessage?: string;
  className?: string;
}

/**
 * Small isolated Client Component for exporting JSON snapshots from Server or Client views.
 */
export function ExportJsonButton({
  label = 'Export Report',
  filenamePrefix,
  payload,
  successMessage,
  className,
}: ExportJsonButtonProps) {
  return (
    <Button
      onClick={() => downloadJsonSnapshot(filenamePrefix, payload, successMessage)}
      size="sm"
      className={cn('h-9 rounded-xl', className)}
    >
      <Download className="h-3.5 w-3.5" />
      {label}
    </Button>
  );
}
