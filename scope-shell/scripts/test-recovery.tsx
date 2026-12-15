// Run through the Vite development server. No live apps or API calls.
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HostedApp } from '../src/shell/AppHost';
import { ShellProvider, useShellState } from '../src/shell/ShellContext';
import type { ScopeAppManifest, ScopeAppProps } from '../src/shell/contracts';

function Fixture({ shell }: ScopeAppProps) {
  const [crash, setCrash] = useState(false);
  useEffect(() => shell.setStatus({ level: 'ready', summary: 'Loaded' }), [shell]);
  if (crash) throw new Error('Intentional render error');
  return <button onClick={() => setCrash(true)}>Simulate render failure</button>;
}

let attempts = 0;
const app: ScopeAppManifest = {
  id: 'fixture', name: 'Fixture', identityColor: 'gray', icon: () => null,
  async load() {
    if (++attempts === 1) throw new Error('Intentional import error');
    return { default: Fixture };
  },
};

function Report() {
  const { statuses, events } = useShellState();
  return <>
    <p>Health: {statuses.fixture?.level ?? 'initializing'}</p>
    <HostedApp app={app} />
    <ul>{events.map(event => <li key={event.id}>{event.text}</li>)}</ul>
  </>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><ShellProvider><Report /></ShellProvider></StrictMode>,
);
