import type { ScopeAppManifest } from '../shell/contracts';
import { appProfile } from '../api/profiles';
import { resourceNames, type ChangedResource } from '../api/dataChanges';

export interface Override {
  id: string;
  enabled?: boolean;
  order?: number;
}
export interface Page extends Override {
  hosting: 'embedded';
  name: string;
  identityColor: string;
  url: string;
  bridge: boolean;
  resources: ChangedResource[];
  version?: string;
  provenance?: string;
}
export type Entry = Override | Page;
export interface Catalog { version: 1; apps: Entry[] }
export interface Policy { base: string; origins: readonly string[]; development: boolean }
export interface InventoryItem {
  app: ScopeAppManifest;
  bundled?: ScopeAppManifest;
  page?: Page;
  enabled: boolean;
  order: number;
}
export interface Resolution {
  catalog: Catalog;
  inventory: InventoryItem[];
  apps: readonly ScopeAppManifest[];
  revision: string;
}

export function deploymentPolicy(): Policy {
  return {
    base: new URL(import.meta.env.BASE_URL, typeof window === 'undefined' ? 'https://scope.invalid/' : window.location.href).href,
    origins: (import.meta.env.VITE_SCOPE_FRAME_ORIGINS ?? '').split(',').map((s: string) => s.trim()).filter(Boolean),
    development: import.meta.env.DEV,
  };
}

export function approvedUrl(value: unknown, policy: Policy) {
  const error = new Error('Use an approved HTTPS page without credentials, query or fragment.');
  if (typeof value !== 'string' || !value || /[\\\s?#\x00-\x1f]/.test(value) || value.startsWith('//')) throw error;
  let url: URL;
  try { url = new URL(value, policy.base); } catch { throw error; }
  const local = policy.development && url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || (url.protocol !== 'https:' && !local)) throw error;
  if (url.origin !== new URL(policy.base).origin && !policy.origins.includes(url.origin)) {
    throw new Error('Frame origin is not on the deployment allowlist.');
  }
  return url.href;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

// JSON.parse alone discards earlier keys. Inspect quoted member names including
// escape sequences after checking syntax, with separate sets per object.
export function readCatalog(text: string): unknown {
  check(text.length <= 262144, 'Catalog exceeds 256 KiB of text.');
  let result: unknown;
  try { result = JSON.parse(text); } catch { throw new Error('Invalid JSON in scope-apps.json.'); }
  const stack: Set<string>[] = [];
  for (const [token] of text.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}]/g)) {
    if (token === '{') stack.push(new Set());
    else if (token === '}') stack.pop();
    else if (token.endsWith(':')) {
      const key = JSON.parse(token.slice(0, -1));
      const keys = stack.at(-1)!;
      check(!keys.has(key), 'Duplicate JSON member. Use each key once.');
      keys.add(key);
    }
  }
  return result;
}

function label(value: unknown, field: string) {
  check(typeof value === 'string' && value.trim() && value.length <= 100 && !/[\x00-\x1f]/.test(value), 'Invalid ' + field + '.');
  return value.trim();
}

export function parseCatalog(raw: unknown, bundled: readonly ScopeAppManifest[], policy: Policy): Catalog {
  check(object(raw), 'Expected scope-apps.json to contain an apps object.');
  const legacy = !Object.hasOwn(raw, 'version');
  check(legacy || raw.version === 1, 'Unsupported catalog version. Expected version 1.');
  check(Object.keys(raw).every(key => key === 'version' || key === 'apps'), 'Unknown catalog field.');
  const base = new Set(bundled.map(app => app.id));
  const seen = new Set<string>();
  let entries: unknown[];
  if (legacy) {
    check(object(raw.apps), 'Expected scope-apps.json to contain an apps object.');
    entries = Object.entries(raw.apps).map(([id, data]) => {
      check(object(data) && Object.keys(data).every(k => ['enabled', 'order'].includes(k)), 'Expected only enabled and order settings.');
      return { id, ...data };
    });
  } else {
    check(Array.isArray(raw.apps), 'Version 1 requires an apps array.');
    entries = raw.apps;
  }
  const apps = entries.map((item, index): Entry => {
    check(object(item), 'Expected an object at apps[' + index + '].');
    const { id, enabled, order } = item;
    check(typeof id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && !(id in Object.prototype),
      'Invalid application ID at apps[' + index + '].');
    check(!seen.has(id), 'Duplicate ID: ' + id);
    seen.add(id);
    try {
      check(enabled === undefined || typeof enabled === 'boolean', 'Expected enabled to be true or false.');
      check(order === undefined || (typeof order === 'number' && Number.isSafeInteger(order)), 'Expected an integer order.');
      const common = { id, ...(enabled === undefined ? {} : { enabled }), ...(order === undefined ? {} : { order }) };
      const fields = ['id', 'enabled', 'order'];
      if (!Object.hasOwn(item, 'hosting')) {
        check(base.has(id), 'Unknown application. Add an embedded definition.');
        check(Object.keys(item).every(k => fields.includes(k)), 'Unexpected override field.');
        return common;
      }
      check(item.hosting === 'embedded', 'Only embedded hosting can be configured.');
      fields.push('hosting', 'url', 'bridge', 'name', 'identityColor', 'resources', 'version', 'provenance');
      check(Object.keys(item).every(k => fields.includes(k)), 'Unknown embedded field.');
      check(typeof item.bridge === 'boolean', 'Specify bridge as true or false.');
      check(typeof item.identityColor === 'string' && /^#[\da-f]{6}$/i.test(item.identityColor), 'Expected #RRGGBB identityColor.');
      const resources = item.resources === undefined ? [] : item.resources;
      check(Array.isArray(resources) && resources.every(r => resourceNames.includes(r)) &&
        resources.length === new Set(resources).size, 'Invalid or duplicate resource.');
      check(item.bridge || !resources.length, 'Resources require the bridge.');
      approvedUrl(item.url, policy);
      return {
        ...common, hosting: 'embedded', name: label(item.name, 'name'), identityColor: item.identityColor,
        url: item.url as string, bridge: item.bridge, resources: [...resources].sort(),
        ...(item.version === undefined ? {} : { version: label(item.version, 'implementation version') }),
        ...(item.provenance === undefined ? {} : { provenance: label(item.provenance, 'provenance') }),
      };
    } catch (error) { throw new Error(id + ': ' + (error as Error).message); }
  });
  return { version: 1, apps };
}

export function identity(app: ScopeAppManifest) {
  return app.implementation ?? JSON.stringify(['bundled', app.id, appProfile(app.id).key]);
}

export function resolveCatalog(raw: unknown, bundled: readonly ScopeAppManifest[], policy = deploymentPolicy(), prior?: Resolution): Resolution {
  const catalog = parseCatalog(raw, bundled, policy);
  const overrides = new Map(catalog.apps.map(entry => [entry.id, entry]));
  const original = new Map(bundled.map(app => [app.id, app]));
  const inventory: InventoryItem[] = [];
  for (const id of new Set([...original.keys(), ...overrides.keys()])) {
    const entry = overrides.get(id);
    const base = original.get(id);
    const page = entry && 'hosting' in entry ? entry : undefined;
    let app = base!;
    if (page) {
      const { order: _order, enabled: _enabled, ...spec } = page;
      const url = approvedUrl(page.url, policy);
      const implementation = JSON.stringify({ ...spec, url });
      const old = prior?.inventory.find(i => i.app.id === id)?.app;
      app = old?.implementation === implementation ? old : { ...spec, url, implementation };
    }
    inventory.push({ app, bundled: base, page, enabled: entry?.enabled ?? true, order: entry?.order ?? base?.order ?? 999 });
  }
  inventory.sort((a, b) => a.order - b.order || a.app.name.localeCompare(b.app.name) || a.app.id.localeCompare(b.app.id));
  const apps = inventory.filter(i => i.enabled).map(i => i.app);
  return { catalog, inventory, apps, revision: JSON.stringify(catalog) };
}

export function disrupted(current: Resolution, next: Resolution) {
  return current.apps.filter(app => !next.apps.some(other => identity(app) === identity(other))).map(app => app.id);
}
