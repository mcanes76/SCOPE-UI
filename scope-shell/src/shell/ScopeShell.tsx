import { useEffect, useRef } from 'react';
import { Link, Navigate, useMatch, useNavigate } from 'react-router-dom';
import logo from '../assets/scope-logo.png';
import { findBundledApp } from '../apps/registry';
import { AppearanceSelect } from '../theme/appearance';
import { AppHost } from './AppHost';
import { AppNav } from './AppNav';
import type { ScopeAppManifest } from './contracts';
import { useShellActions, useShellState } from './ShellContext';
import { StatusPane } from './StatusPane';
import { useSystemStatus } from './systemApi';
import { useDetachedApps } from './useDetachedApps';
import { useWorkspace } from './usePaneState';
import type { Layout } from './workspace';
import { connectionLabel, initializing, inventory } from './health';
import { statusWord, type HealthLevel } from '../shared/status';
import { useRegisteredApps } from './useRegisteredApps';

function pill(level: HealthLevel) {
  return 'pill ' + (level === 'unavailable' ? 'down' : level === 'warning' ? 'warn' : level);
}

function ShellHeader({ apps, activeName }: { apps: readonly ScopeAppManifest[]; activeName?: string }) {
  const { statuses } = useShellState();
  const system = useSystemStatus();
  const connected = system.data?.connected === true && !system.isError;
  const { level, summary } = inventory(apps, statuses);
  const { logEvent } = useShellActions();
  const lastLink = useRef<string | undefined>(undefined);
  const link = connectionLabel(system.isLoading, system.isError, connected);
  useEffect(() => {
    if (system.isLoading || lastLink.current === link) return;
    lastLink.current = link;
    logEvent(link, system.isError ? 'error' : connected ? 'info' : 'warning', undefined,
      system.isError ? 'The system status request failed.' : system.data?.message);
  }, [link, connected, system.isLoading, system.isError, system.data, logEvent]);
  return (
    <header className="shell-top">
      <div className="left">
        <div className="brand"><img src={logo} alt="" /><span>SCOPE</span></div>
        <span className="sep" />
        <span className="crumb">Command Deck {activeName && <span className="muted">/ {activeName}</span>}</span>
      </div>
      <div className="right">
        <span className={`connection ${connected ? 'on' : system.isError ? 'down' : ''}`}>{link}</span>
        <span className={pill(level)} role="status">{summary}</span>
        <AppearanceSelect />
      </div>
    </header>
  );
}

function ShellLayout({ apps }: { apps: readonly ScopeAppManifest[] }) {
  const appId = useMatch('/apps/:appId')?.params.appId;
  const first = apps[0];
  const app = apps.find((item) => item.id === appId);
  const redirect = !app && (appId === undefined || findBundledApp(appId) !== undefined) ? first : undefined;
  const workspace = useWorkspace(app?.id ?? 'shell');
  const { nav, status } = workspace;
  const { logEvent } = useShellActions();
  const statuses = useShellState().statuses;
  const navigate = useNavigate();
  const popOut = useDetachedApps(apps, (id) => void navigate(`/apps/${id}`));

  const lastLogged = useRef<string | null>(null);
  useEffect(() => {
    if (app && lastLogged.current !== app.id) logEvent(`Opened ${app.name}.`, 'info', app.id);
    lastLogged.current = app?.id ?? null;
  }, [app, logEvent]);

  const level = (app ? statuses[app.id] ?? initializing : initializing).level;
  const windowState = app ? popOut.windows.get(app.id) : undefined;
  return (
    <div
      className="shell"
      data-focus={workspace.focus}
      data-nav={nav.mode}
      data-status={status.mode}
      style={{ ['--nav-w' as string]: `${nav.width}px`, ['--status-w' as string]: `${status.width}px` }}
    >
      <ShellHeader apps={apps} activeName={app?.name} />
      <div className="shell-body">
        {!workspace.focus && <AppNav apps={apps} pane={nav} activeId={app?.id} />}
        {workspace.overlay && <button className="pane-backdrop" aria-label="Dismiss panel" onClick={workspace.dismiss} />}
        <main className="main">
          {app && (
            <header className="app-context" onDoubleClick={event => {
              if (!(event.target as HTMLElement).closest('button, select, option')) workspace.toggleFocus();
            }}>
              <div>
                <div className="eyebrow">Current application</div>
                <h2>{app.name}</h2>
              </div>
              <div className="actions end">
                <select className="workspace-select" aria-label="Workspace layout" title="Workspace layout" value={workspace.mode}
                  onChange={event => workspace.select(event.target.value as Layout)}>
                  <option value="standard">Standard</option>
                  <option value="compact">Compact</option>
                  <option value="focus">Focus</option>
                  {workspace.mode === 'custom' && <option disabled value="custom">Custom</option>}
                </select>
                <button type="button" className="btn small" aria-keyshortcuts="Alt+3"
                  title="Toggle focus (Alt+3)" onClick={workspace.toggleFocus}>{workspace.focus ? 'Exit focus' : 'Focus'}</button>
                <button type="button" className="btn small" title="Reset workspace for this application" onClick={workspace.reset}>Reset</button>
                <button
                  type="button"
                  className="btn small"
                  disabled={windowState ? windowState.phase !== 'detached' : !popOut.readyApps.has(app.id)}
                  onClick={() => popOut.open(app.id)}
                >
                  {windowState?.phase === 'detached' ? 'Focus pop-out' : windowState ? 'Connecting…' : 'Pop out'}
                </button>
                <span className={pill(level)}>{statusWord[level]}</span>
              </div>
            </header>
          )}
          {app && popOut.notice?.appId === app.id && <div className="muted" role="status">{popOut.notice.message}</div>}
          {redirect && <Navigate to={`/apps/${redirect.id}`} replace />}
          {!app && !redirect && (
            <div className="query-state">
              {first ? (
                <>
                  <strong>No application is registered as “{appId}”.</strong>
                  <Link to={`/apps/${first.id}`}>Open {first.name}</Link>
                </>
              ) : <strong>No applications are enabled.</strong>}
            </div>
          )}
          <AppHost apps={apps} activeId={app?.id} popOut={popOut} />
        </main>
        {!workspace.focus && <StatusPane apps={apps} pane={status} active={app} />}
      </div>
    </div>
  );
}

export function ScopeShell() {
  const apps = useRegisteredApps();
  return apps ? <ShellLayout apps={apps} /> : <div className="query-state full" role="status">Loading applications…</div>;
}
