import { lazy, Suspense, useEffect, useMemo, type ComponentType, type LazyExoticComponent } from 'react';
import type { CaptureAppView } from '../shared/appView';
import type { AppStatus, ScopeAppManifest, ScopeAppProps } from './contracts';
import { AppErrorBoundary } from './ErrorBoundary';
import { useAppShellApi } from './ShellContext';
import type { useDetachedApps } from './useDetachedApps';

const components = new Map<string, LazyExoticComponent<ComponentType<ScopeAppProps>>>();
function componentFor(app: ScopeAppManifest) {
  let component = components.get(app.id);
  if (!component) {
    component = lazy(app.load);
    components.set(app.id, component);
  }
  return component;
}

interface HostedAppProps {
  app: ScopeAppManifest;
  initialState?: unknown;
  registerView?: (appId: string, capture: CaptureAppView) => () => void;
  onViewChange?: () => void;
}

export function HostedApp({ app, initialState, registerView, onViewChange }: HostedAppProps) {
  const shellApi = useAppShellApi(app.id);
  const AppComponent = componentFor(app);
  const viewTransfer = useMemo(() => registerView && ({
    initialState,
    register: (capture: CaptureAppView) => registerView(app.id, capture),
    onChange: onViewChange,
  }), [app.id, initialState, registerView, onViewChange]);
  return (
    <AppErrorBoundary appName={app.name}>
      <Suspense fallback={<div className="query-state">Loading {app.name}…</div>}>
        <AppComponent shell={shellApi} viewTransfer={viewTransfer} />
      </Suspense>
    </AppErrorBoundary>
  );
}

function DetachedApp({ app, status }: { app: ScopeAppManifest; status?: AppStatus }) {
  const shellApi = useAppShellApi(app.id);
  useEffect(() => {
    if (status) shellApi.setStatus(status);
  }, [shellApi, status]);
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
              ? <DetachedApp app={app} status={windowState.status} />
              : <HostedApp app={app} initialState={popOut.returnedViews.get(app.id)} registerView={popOut.registerView} />}
          </section>
        );
      })}
    </>
  );
}
