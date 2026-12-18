import { lazy, memo, Suspense, useEffect, useMemo, useState } from 'react';
import { LoadingState } from '../shared/ui';
import { useVisited } from '../shared/useVisited';
import type { CaptureAppView } from '../shared/appView';
import { ExternalAppHost } from './ExternalAppHost';
import type { AppLoader, AppStatus, ScopeAppManifest } from './contracts';
import { AppErrorBoundary, AppLoadError } from './ErrorBoundary';
import { useAppShellApi } from './ShellContext';
import type { useDetachedApps } from './useDetachedApps';
import { initializing, reconnecting } from './health';

// A rejected React.lazy promise is cached on its component type.
function loadComponent(load: AppLoader) {
  return lazy(async () => {
    try {
      return await load();
    } catch (cause) {
      throw new AppLoadError('Could not load the application module.', { cause });
    }
  });
}

interface HostedAppProps {
  active?: boolean;
  app: ScopeAppManifest;
  monitor?: boolean;
  initialState?: unknown;
  registerView?: (appId: string, capture: CaptureAppView) => () => void;
  onViewChange?: () => void;
}

export const HostedApp = memo(function HostedApp({ app, active = true, monitor, initialState, registerView, onViewChange }: HostedAppProps) {
  const shellApi = useAppShellApi(app.id, app.name);
  const [attempt, setAttempt] = useState(0);
  const load = monitor && app.loadMonitor
    ? app.loadMonitor
    : 'load' in app ? app.load : undefined;
  // Keep the lazy type above Suspense. A retry needs a fresh type after a rejected import.
  const ReactAppHost = useMemo(() => load && loadComponent(load), [load, attempt]);
  const viewTransfer = useMemo(() => registerView && ({
    initialState,
    register: (capture: CaptureAppView) => registerView(app.id, capture),
    onChange: onViewChange,
  }), [app.id, initialState, registerView, onViewChange]);
  return (
    <AppErrorBoundary key={monitor ? 'monitor' : 'view'} appName={app.name} shell={shellApi}
      onRetry={() => setAttempt(current => current + 1)}>
      <Suspense fallback={<LoadingState>Loading {app.name}...</LoadingState>}>
        {ReactAppHost
          ? <ReactAppHost shell={shellApi} viewTransfer={viewTransfer} />
          : !('load' in app) && (
            <ExternalAppHost key={attempt} app={app} active={active} shell={shellApi} viewTransfer={viewTransfer} />
          )}
      </Suspense>
    </AppErrorBoundary>
  );
});

// Track visits in the keyed slot so a reorder preserves the UI while disabling
// an app releases it. Returned pop-outs can carry drafts even when off screen.
function AppSlot({ active, returned, ...props }: HostedAppProps & { active: boolean; returned: boolean }) {
  const opened = useVisited(active || returned);
  return <HostedApp {...props}
    active={'load' in props.app ? undefined : active}
    monitor={!opened && !!props.app.loadMonitor} />;
}

function DetachedApp({ app, status, conflict }: { conflict: boolean; app: ScopeAppManifest; status?: AppStatus }) {
  const shellApi = useAppShellApi(app.id, app.name);
  useEffect(() => {
    shellApi.setStatus(status ?? initializing);
  }, [shellApi, status]);
  if (conflict) return <div className="query-state" role="alert">Save your work and close the previous {app.name} window before using this version.</div>;
  if (status?.level === 'reconnecting') return <div className="query-state" role="status">Reconnecting to {app.name}...</div>;
  return <div className="query-state"><strong>{app.name} is open in another window.</strong><span>Use Return to shell in that window to bring it back.</span></div>;
}

/**
 * Start health reporting immediately. Defer full views until first use.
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
          <section key={app.implementation ?? app.id} className="app-host" hidden={app.id !== activeId} inert={windowState?.phase === 'opening'} aria-label={app.name}>
            {windowState?.phase === 'detached' || windowState?.phase === 'reconnecting' || windowState?.phase === 'conflict'
              ? <DetachedApp conflict={windowState.phase === 'conflict'} app={app} status={windowState.phase === 'reconnecting' ? reconnecting : windowState.status} />
              : <AppSlot app={app} active={app.id === activeId && !windowState}
                  returned={popOut.returnedViews.has(app.id)} initialState={popOut.returnedViews.get(app.id)}
                  registerView={popOut.registerView} />}
          </section>
        );
      })}
    </>
  );
}
