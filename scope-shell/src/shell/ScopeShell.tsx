import { useEffect, useRef } from 'react';
import { Link, Navigate, useMatch } from 'react-router-dom';
import logo from '../assets/scope-logo.png';
import { findBundledApp } from '../apps/registry';
import { AppHost } from './AppHost';
import { AppNav } from './AppNav';
import type { ScopeAppManifest } from './contracts';
import { useShellActions, useShellState } from './ShellContext';
import { StatusPane } from './StatusPane';
import { useSystemStatus } from './systemApi';
import { usePaneState, type PaneSizing } from './usePaneState';
import { useRegisteredApps } from './useRegisteredApps';

// Default widths match --nav-w and --status-w in theme/disco.css. Panes can be
// dragged wider (up to maxWidth, and never more than 40% of the window).
const NAV_SIZING: PaneSizing = { defaultWidth: 225, maxWidth: 420 };
const STATUS_SIZING: PaneSizing = { defaultWidth: 250, maxWidth: 480 };

function ShellHeader({ apps, activeName }: { apps: readonly ScopeAppManifest[]; activeName?: string }) {
  const { statuses } = useShellState();
  const system = useSystemStatus();
  const connected = system.data?.connected === true && !system.isError;
  const attention = apps.filter((a) => (statuses[a.id]?.level ?? 'ready') !== 'ready').length;
  const down = apps.some((a) => statuses[a.id]?.level === 'unavailable');
  return (
    <header className="shell-top">
      <div className="left">
        <div className="brand"><img src={logo} alt="" /><span>SCOPE</span></div>
        <span className="sep" />
        <span className="crumb">Command Deck {activeName && <span className="muted">/ {activeName}</span>}</span>
      </div>
      <div className="right">
        <span className={`connection ${connected ? 'on' : system.isError ? 'down' : ''}`}>{connected ? 'System connected' : system.isError ? 'API unreachable' : 'No system connection'}</span>
        <span className={`pill ${down ? 'down' : attention ? 'warn' : ''}`}>
          {apps.length === 0 ? 'No applications enabled' : attention ? `! ${attention} need${attention === 1 ? 's' : ''} attention` : '✓ All applications ready'}
        </span>
      </div>
    </header>
  );
}

function ShellLayout({ apps }: { apps: readonly ScopeAppManifest[] }) {
  const appId = useMatch('/apps/:appId')?.params.appId;
  const first = apps[0];
  const app = apps.find((item) => item.id === appId);
  const redirect = !app && (appId === undefined || findBundledApp(appId) !== undefined) ? first : undefined;
  const nav = usePaneState('nav', NAV_SIZING);
  const status = usePaneState('status', STATUS_SIZING);
  const { logEvent } = useShellActions();
  const statuses = useShellState().statuses;

  const lastLogged = useRef<string | null>(null);
  useEffect(() => {
    if (app && lastLogged.current !== app.id) logEvent(`Opened ${app.name}.`);
    lastLogged.current = app?.id ?? null;
  }, [app, logEvent]);

  const level = app ? statuses[app.id]?.level ?? 'ready' : 'ready';
  return (
    <div
      className="shell"
      data-nav={nav.mode}
      data-status={status.mode}
      style={{ ['--nav-w' as string]: `${nav.width}px`, ['--status-w' as string]: `${status.width}px` }}
    >
      <ShellHeader apps={apps} activeName={app?.name} />
      <div className="shell-body">
        <AppNav apps={apps} pane={nav} activeId={app?.id} />
        <main className="main">
          {app && (
            <header className="app-context">
              <div>
                <div className="eyebrow">Current application</div>
                <h2>{app.name}</h2>
              </div>
              <span className={`pill ${level === 'ready' ? '' : level === 'unavailable' ? 'down' : 'warn'}`}>{level === 'ready' ? '✓ Ready' : level === 'unavailable' ? '× Unavailable' : '! Attention'}</span>
            </header>
          )}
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
          <AppHost apps={apps} activeId={app?.id} />
        </main>
        <StatusPane apps={apps} pane={status} active={app} />
      </div>
    </div>
  );
}

export function ScopeShell() {
  const apps = useRegisteredApps();
  return apps ? <ShellLayout apps={apps} /> : <div className="query-state full" role="status">Loading applications…</div>;
}
