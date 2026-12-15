import { useRef, useState } from 'react';
import { Button, Dialog } from '../shared/ui';
import { captureDiagnostics, type DiagnosticInput } from './diagnostics';
import { useShellState } from './ShellContext';

type Snapshot = ReturnType<typeof captureDiagnostics>;

export function Diagnostics(props: DiagnosticInput) {
  const state = useShellState();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  return <>
    <Button small onClick={() => setSnapshot(captureDiagnostics(props, state))}>System diagnostics</Button>
    {snapshot && <SnapshotDialog snapshot={snapshot} close={() => setSnapshot(undefined)} />}
  </>;
}

export function SnapshotDialog({ snapshot, close }: { snapshot: Snapshot; close(): void }) {
  const [feedback, setFeedback] = useState('');
  const preview = useRef<HTMLTextAreaElement>(null);
  const text = JSON.stringify(snapshot, null, 2);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback('Snapshot copied.');
    } catch {
      preview.current?.focus();
      preview.current?.select();
      setFeedback('Clipboard unavailable. Copy the selected text manually.');
    }
  }

  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    link.download = 'scope-diagnostics-' + snapshot.capturedAt.replace(/[:.]/g, '-') + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return (
    <Dialog title="System diagnostics" onCancel={close}
      message="This snapshot includes connection and application health, timestamps and activity counts. Review it before sharing."
      body={<>
        <textarea className="diagnostic-preview mono" readOnly ref={preview} aria-label="Snapshot JSON" value={text} />
        <div className="card-note" role="status">{feedback}</div>
      </>}>
      <Button onClick={close}>Close</Button>
      <Button onClick={copy}>Copy JSON</Button>
      <Button variant="primary" onClick={download}>Download JSON</Button>
    </Dialog>
  );
}
