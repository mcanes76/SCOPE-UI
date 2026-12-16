// Local browser regression fixture. Never registered in the app catalog.
import { StrictMode, useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { CaptureAppView } from '../src/shared/appView';
import { HostedApp } from '../src/shell/AppHost';
import { ShellProvider, useShellState } from '../src/shell/ShellContext';
import type { EmbeddedAppManifest } from '../src/shell/contracts';

const app: EmbeddedAppManifest = {
  id: 'fixture', name: 'Embedded test', order: 0, identityColor: 'gray',
  hosting: 'embedded', url: 'scripts/test-embedded.html?child',
};
const initial = { count: 1 };

function Report() {
  const [active, setActive] = useState(true);
  const [snapshot, setSnapshot] = useState('');
  const { statuses, events } = useShellState();
  const register = useCallback((_id: string, capture: CaptureAppView) => {
    setSnapshot(JSON.stringify(capture().state));
    return () => setSnapshot('');
  }, []);
  return <>
    <p>{statuses.fixture?.summary} / Snapshot {snapshot}</p>
    <button onClick={() => setActive(!active)}>{active ? 'Suspend' : 'Resume'}</button>
    <HostedApp app={app} active={active} initialState={initial} registerView={register} />
    <ul>{events.map(event => <li key={event.id}>{event.text}</li>)}</ul>
  </>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><ShellProvider><Report /></ShellProvider></StrictMode>,
);
