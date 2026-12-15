import { Button, Dialog } from '../shared/ui';
import type { ConfirmOptions } from './contracts';

export function ConfirmDialog({ options, onSettle }: { options: ConfirmOptions | null; onSettle: (ok: boolean) => void }) {
  if (!options) return null;
  return (
    <Dialog title={options.title} message={options.message} onCancel={() => onSettle(false)}>
      <Button onClick={() => onSettle(false)}>Cancel</Button>
      <Button variant="primary" onClick={() => onSettle(true)}>{options.confirmLabel ?? 'Confirm'}</Button>
    </Dialog>
  );
}
