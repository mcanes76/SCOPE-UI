import { useEffect, useRef } from 'react';
import type { ConfirmOptions } from './contracts';

export function ConfirmDialog({ options, onSettle }: { options: ConfirmOptions | null; onSettle: (ok: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (options && !dialog.open) dialog.showModal();
    if (!options && dialog.open) dialog.close();
  }, [options]);

  return (
    <dialog ref={ref} className="confirm-dialog" onCancel={(e) => { e.preventDefault(); onSettle(false); }}>
      {options && (
        <>
          <h3>{options.title}</h3>
          <p>{options.message}</p>
          <div className="actions end">
            <button className="btn" type="button" onClick={() => onSettle(false)}>Cancel</button>
            <button className="btn primary" type="button" onClick={() => onSettle(true)}>{options.confirmLabel ?? 'Confirm'}</button>
          </div>
        </>
      )}
    </dialog>
  );
}
