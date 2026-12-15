import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';

interface DialogProps {
  title: string;
  message: string;
  onCancel(): void;
  body?: ReactNode;
  children: ReactNode;
}

export function Dialog({ title, message, body, onCancel, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} className="confirm-dialog" aria-labelledby={id} aria-describedby={id + '-message'}
      onCancel={event => { event.preventDefault(); onCancel(); }}>
      <h3 id={id}>{title}</h3>
      <p id={id + '-message'}>{message}</p>
      {body}
      <div className="actions end">{children}</div>
    </dialog>
  );
}
