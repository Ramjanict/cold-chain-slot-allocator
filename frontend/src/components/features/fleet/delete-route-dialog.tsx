'use client';

import React from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
} from '@/components/ui/dialog';
import { ModalHeader } from '@/components/modal-header';
import type { Route } from '@/lib/types';

interface DeleteRouteDialogProps {
  route: Route | null;
  deleting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function DeleteRouteDialog({
  route,
  deleting,
  onClose,
  onConfirm,
}: DeleteRouteDialogProps) {
  return (
    <Dialog
      open={Boolean(route)}
      onOpenChange={(open) => {
        if (!open && !deleting) onClose();
      }}
    >
      <DialogContent className="max-w-md">
        <ModalHeader
          tone="destructive"
          icon={<Trash2 className="h-5 w-5" />}
          title={`Delete Route Corridor ${route?.code ?? ''}?`}
          subtitle={
            <>
              This permanently removes <strong>{route?.code}</strong> ({route?.name}) and its {route?.segments.length ?? 0} segment(s). Corridors referenced by active or historical truck journeys cannot be deleted.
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
            {deleting ? 'Deleting...' : 'Delete Route'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
