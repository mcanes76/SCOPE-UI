import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { CaptureAppView } from '../shared/appView';
import type { AppStatus, ScopeAppManifest } from './contracts';
import { AppErrorBoundary, AppLoadError } from './ErrorBoundary';
import { useAppShellApi } from './ShellContext';
import type { useDetachedApps } from './useDetachedApps';
import { initializing, reconnecting } from './health';

// A rejected React.lazy promise is cached on its component type.
function loadComponent(app: ScopeAppManifest) {
  return lazy(async () => {
    try {
      return await app.load();
    } catch (cause) {
      throw new AppLoadError('Could not load the application module.', { cause });
    }
  });
}

interface HostedAppProps {
  app: ScopeAppManifest;
  initialState?: unknown;
  registerView?: (appId: string, capture: CaptureAppView) => () => void;
  onViewChange?: () => void;
}

export function HostedApp({ app, initialState, registerView, onViewChange }: HostedAppProps) {
  const shellApi = useAppShellApi(app.id);
  const [AppComponent, setComponent] = useState(() => loadComponent(app));
  const viewTransfer = useMemo(() => registerView && ({
    initialState,
    register: (capture: CaptureAppView) => registerView(app.id, capture),
    onChange: onViewChange,
  }), [app.id, initialState, registerView, onViewChange]);
  return (
    <AppErrorBoundary appName={app.name} shell={shellApi} onRetry={() => setComponent(() => loadComponent(app))}>
      <Suspense fallback={<div className="query-state">Loading {app.name}…</div>}>
        <AppComponent shell={shellApi} viewTransfer={viewTransfer} />
      </Suspense>
    </AppErrorBoundary>
  );
}

function DetachedApp({ app, status }: { app: ScopeAppManifest; status?: AppStatus }) {
  const shellApi = useAppShellApi(app.id);
  const previous = useRef<AppStatus | undefined>(undefined);
  useEffect(() => {
    shellApi.setStatus(status ?? initializing);
    if (status?.level === 'unavailable' && previous.current?.level !== 'unavailable') {
      shellApi.logEvent(`${app.name} pop-out: ${status.summary}.`);
    }
    previous.current = status;
  }, [app.name, shellApi, status]);
  if (status?.level === 'reconnecting') return <div className="query-state" role="status">Reconnecting to {app.name}...</div>;
  return <div className="query-state"><strong>{app.name} is open in another window.</strong><span>Use Return to shell in that window to bring it back.</span></div>;
}

/**
 * Mounts enabled apps so they can publish health before the operator opens them.
 * Keeping inactive apps hidden preserves their tabs, camera positions and drafts.
 */
export function AppHost({ apps, activeId, popOut }: {
  apps: readonly ScopeAppManifest[];
  activeId?: string;
  popOut: ReturnType<typeof useDetachedApps>;
}) {
  return (
    <>
      {apps.map((app) => {
        const windowState = popOut.windows.get(app.id);
        return (
          <section key={app.id} className="app-host" hidden={app.id !== activeId} inert={windowState?.phase === 'opening'} aria-label={app.name}>
            {windowState?.phase === 'detached' || windowState?.phase === 'reconnecting'
              ? <DetachedApp app={app} status={windowState.phase === 'reconnecting' ? reconnecting : windowState.status} />
              : <HostedApp app={app} initialState={popOut.returnedViews.get(app.id)} registerView={popOut.registerView} />}
          </section>
        );
      })}
    </>
  );
}
