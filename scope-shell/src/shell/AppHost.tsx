import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react';
import type { ScopeAppManifest, ScopeAppProps } from './contracts';
import { AppErrorBoundary } from './ErrorBoundary';
import { useAppShellApi } from './ShellContext';

const components = new Map<string, LazyExoticComponent<ComponentType<ScopeAppProps>>>();
function componentFor(app: ScopeAppManifest) {
  let component = components.get(app.id);
  if (!component) {
    component = lazy(app.load);
    components.set(app.id, component);
  }
  return component;
}

export function HostedApp({ app }: { app: ScopeAppManifest }) {
  const shellApi = useAppShellApi(app.id);
  const AppComponent = componentFor(app);
  return (
    <AppErrorBoundary appName={app.name}>
      <Suspense fallback={<div className="query-state">Loading {app.name}…</div>}>
        <AppComponent shell={shellApi} />
      </Suspense>
    </AppErrorBoundary>
  );
}

/**
 * Mounts enabled apps so they can publish health before the operator opens them.
 * Keeping inactive apps hidden preserves their tabs, camera positions and drafts.
 */
export function AppHost({ apps, activeId }: { apps: readonly ScopeAppManifest[]; activeId?: string }) {
  return (
    <>
      {apps.map((app) => (
        <section key={app.id} className="app-host" hidden={app.id !== activeId} aria-label={app.name}>
          <HostedApp app={app} />
        </section>
      ))}
    </>
  );
}
