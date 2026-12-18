import { initializing } from './shell/health';
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { identity } from './apps/registry';
import { useRegisteredApps } from './shell/useRegisteredApps';
import logo from './assets/scope-logo.png';
import { Button, StatusTag } from './shared/ui';
import { HostedApp } from './shell/AppHost';
import type { ScopeAppManifest } from './shell/contracts';
import { standaloneUrl } from './shell/popOutMessages';
import { ShellProvider, useShellState } from './shell/ShellContext';
import { usePopOut } from './shell/usePopOut';
import { AppearanceSelect } from './theme/appearance';
import './theme/disco.css';
import './theme/civic-blue.css';
import './theme/base.css';
import './theme/shell.css';

function StandaloneApp({ app, token, notice }: { notice?: string; app: ScopeAppManifest; token: string | null }) {
  const { statuses, events } = useShellState();
  const status = statuses[app.id];
  const popOut = usePopOut(token, status, identity(app));
  const managed = popOut.phase !== 'standalone';
  const mounted = popOut.phase === 'standalone' || popOut.phase === 'active' || popOut.phase === 'requesting' || popOut.phase === 'returning';
  return (
    <div className="shell">
      <header className="shell-top">
        <div className="left">
          <div className="brand"><img src={logo} alt="" /><span>SCOPE</span></div>
          <span className="muted" role="status">{events.length > 1 && events.at(-1)?.text}</span>
        </div>
        <div className="right">
          {mounted && <StatusTag level={(status ?? initializing).level} />}
          <AppearanceSelect />
        </div>
      </header>
      <main className="main">
        <div className="app-context">
          <h1>{app.name}</h1>
          {managed && mounted && (
            <Button small onClick={popOut.requestReturn}
              disabled={!popOut.appReady || popOut.phase === 'requesting' || (popOut.phase === 'returning' && !popOut.notice)}>
              {popOut.phase === 'requesting' ? 'Contacting shell…' : popOut.phase === 'returning' ? 'Retry return' : 'Return to shell'}
            </Button>
          )}
        </div>
        {notice && <div role="alert" className="catalog-notice">{notice}</div>}
        {popOut.notice && <div className="muted" role="status">{popOut.notice}</div>}
        <section className="app-host" aria-label={app.name} inert={popOut.phase === 'returning'}>
          {mounted && (
            <HostedApp app={app} active={popOut.phase !== 'returning'} initialState={popOut.initialState}
              registerView={managed ? popOut.registerView : undefined} onViewChange={popOut.checkpoint} />
          )}
          {popOut.phase === 'connecting' && <div className="query-state" role="status">Connecting to the SCOPE shell…</div>}
          {popOut.phase === 'unavailable' && (
            <div className="query-state">
              <strong>Could not connect to the SCOPE shell.</strong>
              <a href={standaloneUrl(app.id)}>Open standalone</a>
            </div>
          )}
          {popOut.phase === 'returned' && <div className="query-state" role="status">Returned to the SCOPE shell. You can close this window.</div>}
        </section>
      </main>
    </div>
  );
}

function SelectApp({ requestedId, apps }: { requestedId: string | null; apps: readonly ScopeAppManifest[] }) {
  return (
    <main className="query-state full">
      <strong>{requestedId ? `No enabled application is named “${requestedId}”.` : 'Choose a SCOPE application'}</strong>
      {apps.map((app) => <a key={app.id} href={`?app=${encodeURIComponent(app.id)}`}>{app.name}</a>)}
    </main>
  );
}

const params = new URLSearchParams(window.location.search);
const requestedId = params.get('app');
function CatalogEntry() {
  const registration = useRegisteredApps();
  const app = registration?.current.apps.find(entry => entry.id === requestedId);
  useEffect(() => { if (app) document.title = app.name + ' | SCOPE'; }, [app]);
  if (!registration) return <div role="status">Loading applications...</div>;
  const pending = registration.affected.includes(requestedId ?? '');
  if (app) {
    const notice = registration.error || (pending ? 'Configuration changed. Save and return or close this window before reopening.' : '');
    return <StandaloneApp key={identity(app)} app={app} token={params.get('popout')} notice={notice} />;
  }
  return <>
    {registration.error && <div className="catalog-notice" role="alert">{registration.error}</div>}
    <SelectApp apps={registration.current.apps} requestedId={requestedId} />
  </>;
}

const root = createRoot(document.getElementById('root')!);
import.meta.hot?.dispose(() => root.unmount());

root.render(
  <StrictMode>
    <ShellProvider><CatalogEntry /></ShellProvider>
  </StrictMode>,
);
