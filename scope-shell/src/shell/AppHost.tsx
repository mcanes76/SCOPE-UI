import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react';
import { apps } from '../apps/registry';
import type { ScopeAppManifest, ScopeAppProps } from './contracts';
import { AppErrorBoundary } from './ErrorBoundary';
import { useShellActions } from './ShellContext';

const components = new Map<string, LazyExoticComponent<ComponentType<ScopeAppProps>>>();
function componentFor(app: ScopeAppManifest) {
  let component = components.get(app.id);
  if (!component) {
    component = lazy(app.load);
    components.set(app.id, component);
  }
  return component;
}

function HostedApp({ app }: { app: ScopeAppManifest }) {
  const { apiFor } = useShellActions();
  const AppComponent = componentFor(app);
  return (
    <AppErrorBoundary appName={app.name}>
      <Suspense fallback={<div className="query-state">Loading {app.name}…</div>}>
        <AppComponent shell={apiFor(app.id)} />
      </Suspense>
    </AppErrorBoundary>
  );
}

/**
 * Renders every registered application and shows only the active one.
 *
 * All applications start when SCOPE loads, not on first visit, so each one
 * publishes its status right away: a problem in an app nobody has opened yet
 * (for example a sensor out of alignment) still turns the nav, the header
 * and the status pane yellow. Inactive apps stay mounted and hidden, so tabs,
 * camera positions and drafts are still there when the user comes back.
 */
export function AppHost({ activeId }: { activeId: string }) {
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
