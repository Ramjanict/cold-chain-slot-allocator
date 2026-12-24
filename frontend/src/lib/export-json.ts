import { toast } from 'sonner';

/**
 * Triggers a browser download of a JSON payload and notifies the user.
 * Intended to be called from Client Components / event handlers only.
 */
export function downloadJsonSnapshot(
  filenamePrefix: string,
  payload: unknown,
  successMessage = 'Report exported',
) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast.success(successMessage);
}
