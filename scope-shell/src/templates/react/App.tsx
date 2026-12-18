import { useState } from 'react';
import type { ScopeAppProps } from '../../shell/contracts';
import { useAppView } from '../../shared/appView';
import { Button, StatusTag } from '../../shared/ui';
import { useAppHealth } from './health';

function restoreCount(saved: unknown) {
  if (!saved || typeof saved !== 'object' || !('count' in saved)) return 0;
  const count = saved.count;
  return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : 0;
}

export default function App({ shell, viewTransfer }: ScopeAppProps) {
  const { status, refresh } = useAppHealth(shell);
  const [count, setCount] = useState(() => restoreCount(viewTransfer?.initialState));
  const [confirming, setConfirming] = useState(false);
  useAppView(viewTransfer, () => ({ state: { count }, busy: confirming }));

  function runAction() {
    setCount(current => current + 1);
    shell.logEvent('Sample action completed');
  }

  async function reset() {
    setConfirming(true);
    try {
      const approved = await shell.confirm({
        title: 'Reset count', message: 'Clear the action count for this session?', confirmLabel: 'Reset',
      });
      if (approved) {
        setCount(0);
        shell.logEvent('Action count reset');
      }
    } finally {
      setConfirming(false);
    }
  }

  return (
    <div className="app-root">
      <div className="tab-panel scroll">
        <div className="app-body">
          <div className="summary">
            <span role="status"><StatusTag level={status.level} /> {status.summary}</span>
            {refresh && <Button small onClick={refresh} disabled={status.level === 'initializing'}>
              {status.level === 'unavailable' ? 'Retry' : 'Refresh'}
            </Button>}
          </div>
          <section aria-label="Sample action" className="summary">
            <div>
              <strong aria-live="polite">Actions completed: {count}</strong>
              <p className="note">The count follows this workspace when you pop it out and return.</p>
            </div>
            <div>
              <Button variant="primary" disabled={confirming} onClick={runAction}>Run sample action</Button>{' '}
              <Button disabled={!count || confirming} onClick={reset}>Reset</Button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
