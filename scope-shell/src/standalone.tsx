import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createScopeQueryClient } from './api/queryClient';
import { defaultApps, findBundledApp } from './apps/registry';
import logo from './assets/scope-logo.png';
import { StatusTag } from './shared/ui';
import { HostedApp } from './shell/AppHost';
import type { ScopeAppManifest } from './shell/contracts';
import { ShellProvider, useShellState } from './shell/ShellContext';
import './theme/disco.css';
import './theme/base.css';
import './theme/shell.css';

function StandaloneApp({ app }: { app: ScopeAppManifest }) {
  const { statuses, events } = useShellState();
  const status = statuses[app.id];
  return (
    <div className="shell">
      <header className="shell-top">
        <div className="left">
          <div className="brand"><img src={logo} alt="" /><span>SCOPE</span></div>
          <span className="muted" role="status">{events.length > 1 && events.at(-1)?.text}</span>
        </div>
        {status && <StatusTag level={status.level} />}
      </header>
      <main className="main">
        <div className="app-context"><h1>{app.name}</h1></div>
        <section className="app-host" aria-label={app.name}><HostedApp app={app} /></section>
      </main>
    </div>
  );
}

function SelectApp({ requestedId }: { requestedId: string | null }) {
  return (
    <main className="query-state full">
      <strong>{requestedId ? `No bundled application is named “${requestedId}”.` : 'Choose a SCOPE application'}</strong>
      {defaultApps.map((app) => <a key={app.id} href={`?app=${encodeURIComponent(app.id)}`}>{app.name}</a>)}
    </main>
  );
}

const requestedId = new URLSearchParams(window.location.search).get('app');
const app = findBundledApp(requestedId ?? undefined);
if (app) document.title = `${app.name} | SCOPE`;

const root = createRoot(document.getElementById('root')!);
import.meta.hot?.dispose(() => root.unmount());

root.render(
  <StrictMode>
    {app ? (
      <QueryClientProvider client={createScopeQueryClient()}>
        <ShellProvider><StandaloneApp app={app} /></ShellProvider>
      </QueryClientProvider>
    ) : <SelectApp requestedId={requestedId} />}
  </StrictMode>,
);
