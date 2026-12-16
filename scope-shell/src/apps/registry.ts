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

interface AppOverride {
  enabled?: boolean;
  order?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function resolveApps(overrides: ReadonlyMap<string, AppOverride>): ScopeAppManifest[] {
  const orderOf = (app: ScopeAppManifest) => overrides.get(app.id)?.order ?? app.order ?? 999;
  return Array.from(catalog.values())
    .filter((app) => overrides.get(app.id)?.enabled !== false)
    .sort((a, b) => orderOf(a) - orderOf(b) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export const defaultApps: readonly ScopeAppManifest[] = resolveApps(new Map());

export async function loadRegisteredApps(signal: AbortSignal): Promise<readonly ScopeAppManifest[]> {
  const file = `${import.meta.env.BASE_URL}scope-apps.json`;
  const response = await fetch(file, { signal, cache: 'no-store', mode: 'same-origin' });
  if (response.status === 404) return defaultApps;
  if (!response.ok) throw new Error(`Could not read scope-apps.json (HTTP ${response.status}).`);

  const config: unknown = await response.json();
  if (!isRecord(config) || !isRecord(config.apps) || Object.keys(config).some((key) => key !== 'apps')) {
    throw new Error('Expected scope-apps.json to contain an apps object.');
  }

  const overrides = new Map<string, AppOverride>();
  for (const [id, entry] of Object.entries(config.apps)) {
    if (!catalog.has(id)) throw new Error(`Unknown application "${id}" in scope-apps.json.`);
    if (!isRecord(entry) || Object.keys(entry).some((key) => key !== 'enabled' && key !== 'order')) {
      throw new Error(`Expected only enabled and order settings for "${id}".`);
    }
    const { enabled, order } = entry;
    if (enabled !== undefined && typeof enabled !== 'boolean') throw new Error(`Expected enabled to be true or false for "${id}".`);
    if (order !== undefined && (typeof order !== 'number' || !Number.isSafeInteger(order))) {
      throw new Error(`Expected order to be an integer for "${id}".`);
    }
    overrides.set(id, { enabled, order });
  }
  return resolveApps(overrides);
}
