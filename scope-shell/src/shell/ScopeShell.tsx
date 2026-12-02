import { useEffect, useRef } from 'react';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import logo from '../assets/scope-logo.png';
import { apps, findApp } from '../apps/registry';
import { AppHost } from './AppHost';
import { AppNav } from './AppNav';
import { useShellActions, useShellState } from './ShellContext';
import { StatusPane } from './StatusPane';
import { useSystemStatus } from './systemApi';
import { usePaneState, type PaneSizing } from './usePaneState';

// Default widths match --nav-w and --status-w in theme/disco.css. Panes can be
// dragged wider (up to maxWidth, and never more than 40% of the window).
const NAV_SIZING: PaneSizing = { defaultWidth: 225, maxWidth: 420 };
const STATUS_SIZING: PaneSizing = { defaultWidth: 250, maxWidth: 480 };

function ShellHeader({ activeName }: { activeName: string }) {
  const { statuses } = useShellState();
  const system = useSystemStatus();
  const attention = apps.filter((a) => (statuses[a.id]?.level ?? 'ready') !== 'ready').length;
  const down = apps.some((a) => statuses[a.id]?.level === 'unavailable');
  return (
    <header className="shell-top">
      <div className="left">
        <div className="brand"><img src={logo} alt="" /><span>SCOPE</span></div>
        <span className="sep" />
        <span className="crumb">Command Deck <span className="muted">/ {activeName}</span></span>
      </div>
      <div className="right">
        <span className={`connection ${system.data?.connected ? 'on' : system.isError ? 'down' : ''}`}>{system.data?.connected ? 'System connected' : system.isError ? 'API unreachable' : 'No system connection'}</span>
        <span className={`pill ${down ? 'down' : attention ? 'warn' : ''}`}>{attention ? `! ${attention} need${attention === 1 ? 's' : ''} attention` : '✓ All applications ready'}</span>
      </div>
    </header>
  );
}

function ShellLayout() {
  const { appId } = useParams();
  const app = findApp(appId);
  const nav = usePaneState('nav', NAV_SIZING);
  const status = usePaneState('status', STATUS_SIZING);
  const { logEvent } = useShellActions();
  const statuses = useShellState().statuses;

  const lastLogged = useRef<string | null>(null);
  useEffect(() => {
    if (app && lastLogged.current !== app.id) {
      lastLogged.current = app.id;
      logEvent(`Opened ${app.name}.`);
    }
  }, [app, logEvent]);

  if (!app) {
    return (
      <div className="query-state error-state full">
        <strong>No application is registered as “{appId}”.</strong>
        {apps[0] && <a href={`/apps/${apps[0].id}`}>Open {apps[0].name}</a>}
      </div>
    );
  }

  const level = statuses[app.id]?.level ?? 'ready';
  return (
    <div
      className="shell"
      data-nav={nav.mode}
      data-status={status.mode}
      style={{ ['--nav-w' as string]: `${nav.width}px`, ['--status-w' as string]: `${status.width}px` }}
    >
      <ShellHeader activeName={app.name} />
      <div className="shell-body">
        <AppNav pane={nav} activeId={app.id} />
        <main className="main">
          <header className="app-context">
            <div>
              <div className="eyebrow">Current application</div>
              <h2>{app.name}</h2>
            </div>
            <span className={`pill ${level === 'ready' ? '' : level === 'unavailable' ? 'down' : 'warn'}`}>{level === 'ready' ? '✓ Ready' : level === 'unavailable' ? '× Unavailable' : '! Attention'}</span>
          </header>
          <AppHost activeId={app.id} />
        </main>
        <StatusPane pane={status} activeId={app.id} />
      </div>
    </div>
  );
}

export function ScopeShell() {
  const first = apps[0];
  return (
    <Routes>
      <Route path="/apps/:appId" element={<ShellLayout />} />
      <Route path="*" element={first ? <Navigate to={`/apps/${first.id}`} replace /> : <div className="query-state full">No applications are registered.</div>} />
    </Routes>
  );
}
