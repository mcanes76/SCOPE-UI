import { readCatalog, resolveCatalog, disrupted, deploymentPolicy } from './catalog';
export * from './catalog';
import type { ScopeAppManifest } from '../shell/contracts';

const modules = import.meta.glob<{ default: ScopeAppManifest }>('./*/manifest.ts', { eager: true });

if (import.meta.env.DEV && import.meta.env.MODE === 'examples') {
  Object.assign(modules, import.meta.glob<{ default: ScopeAppManifest }>('../examples/*/manifest.ts', { eager: true }));
}

const catalog = new Map<string, ScopeAppManifest>();
for (const { default: app } of Object.values(modules)) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(app.id)) throw new Error(`Invalid application id "${app.id}".`);
  if (catalog.has(app.id)) throw new Error(`Two applications use the id "${app.id}".`);
  catalog.set(app.id, app);
}

export const findBundledApp = (id: string | undefined) => id === undefined ? undefined : catalog.get(id);

export const defaultApps: readonly ScopeAppManifest[] = [...catalog.values()].sort((a, b) =>
  (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
export const defaults = resolveCatalog({ apps: {} }, defaultApps);

export async function fetchCatalog(signal: AbortSignal, prior = defaults) {
  const file = import.meta.env.BASE_URL + 'scope-apps.json';
  const response = await fetch(file, { signal, cache: 'no-store', mode: 'same-origin' });
  if (response.status === 404) return defaults;
  if (!response.ok) throw new Error('Could not read scope-apps.json (HTTP ' + response.status + ').');
  const next = resolveCatalog(readCatalog(await response.text()), defaultApps, deploymentPolicy(), prior);
  return next.revision === prior.revision ? prior : next;
}

export async function loadRegisteredApps(signal: AbortSignal) {
  const result = await fetchCatalog(signal);
  return result === defaults ? defaultApps : result.apps;
}

// Independent per browser window. Only the most recent request can publish.
export function catalogReader() {
  let current = defaults;
  let started = false;
  let request: AbortController | undefined;
  return {
    cancel() { request?.abort(); },
    async refresh() {
      request?.abort();
      const controller = request = new AbortController();
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
      try {
        const next = await fetchCatalog(signal, current);
        if (controller.signal.aborted) return;
        signal.throwIfAborted();
        const affected = started ? disrupted(current, next) : [];
        started = true;
        if (!affected.length) current = next;
        return { current, pending: affected.length ? next : undefined, affected, error: '' };
      } catch (error) {
        if (controller.signal.aborted) return;
        started = true;
        return { current, pending: undefined, affected: [] as string[],
          error: error instanceof Error ? error.message : 'Catalog request failed.' };
      }
    },
    accept(next: typeof defaults) { request?.abort(); current = next; },
  };
}
