import { disrupted, identity, type Catalog, type Entry, type InventoryItem, type Resolution } from '../apps/registry';
import type { AppViewSnapshot } from '../shared/appView';

export function editEntry(catalog: Catalog, id: string, entry?: Entry): Catalog {
  const apps = catalog.apps.filter(item => item.id !== id);
  if (entry) apps.push(entry);
  return { version: 1, apps };
}

function resources(item?: InventoryItem): readonly string[] {
  if (!item) return [];
  if (item.page) return item.page.resources;
  if (item.app.id === 'display') return ['nodes', 'connectivity'];
  if (item.app.id === 'blos') return ['nodes', 'connectivity', 'groups'];
  if (item.app.id === 'calibration') return ['sensors'];
  return item.app.hosting === 'embedded' || item.app.hosting === 'adapter' ? item.app.resources ?? [] : [];
}

export function changes(before: Resolution, after: Resolution) {
  const old = new Map(before.inventory.map(i => [i.app.id, i]));
  const next = new Map(after.inventory.map(i => [i.app.id, i]));
  const affected = disrupted(before, after);
  return Array.from(new Set([...old.keys(), ...next.keys()])).flatMap(id => {
    const a = old.get(id), b = next.get(id);
    const actions: string[] = [];
    if (!a) actions.push('Add');
    else if (!b) actions.push('Remove');
    else {
      if (identity(a.app) !== identity(b.app)) actions.push(b.page ? 'Replace implementation' : 'Restore bundled');
      if (a.enabled !== b.enabled) actions.push(b.enabled ? 'Enable' : 'Disable');
      if (a.order !== b.order) actions.push('Order ' + a.order + ' to ' + b.order);
    }
    if (!actions.length) return [];
    return [{ id, actions, disruptive: affected.includes(id) || !b || (!!a && identity(a.app) !== identity(b.app)),
      resources: [...new Set([...resources(a), ...resources(b)])] }];
  });
}

export function blockedChanges(ids: string[], detached: { has(id: string): boolean }, capture: (id: string) => AppViewSnapshot | undefined) {
  return ids.filter(id => {
    if (detached.has(id)) return true;
    try {
      const snapshot = capture(id);
      return snapshot?.busy || snapshot?.dirty;
    } catch { return true; }
  });
}

export function exportCatalog(resolution: Resolution) {
  return JSON.stringify(resolution.catalog, null, 2) + '\n';
}
