'use client';

import React from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ModalHeader } from '@/components/modal-header';
import type { Truck } from '@/lib/types';

interface DeleteTruckDialogProps {
  truck: Truck | null;
  deleting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function DeleteTruckDialog({
  truck,
  deleting,
  onClose,
  onConfirm,
}: DeleteTruckDialogProps) {
  return (
    <Dialog
      open={Boolean(truck)}
      onOpenChange={(open) => {
        if (!open && !deleting) onClose();
      }}
    >
      <DialogContent className="max-w-md">
        <ModalHeader
          tone="destructive"
          icon={<Trash2 className="h-5 w-5" />}
          title={`Delete Truck ${truck?.code ?? ''}?`}
          subtitle={
            <>
              This permanently removes <strong>{truck?.code}</strong> (
              {truck?.carrierName}), its compartments, telemetry readings, and any
              unbooked journeys. Trucks with booking, disruption, or rescue history
              cannot be deleted and should be marked <strong>INACTIVE</strong>{' '}
              instead.
            </>
          }
        />
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={deleting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={deleting}
            onClick={onConfirm}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {deleting ? 'Deleting...' : 'Delete Truck'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
