/**
 * Every folder in src/apps that has a manifest.ts is registered automatically.
 * To add an application, add src/apps/<id>/manifest.ts. Nothing in the shell changes.
 */
import type { ScopeAppManifest } from '../shell/contracts';

const modules = import.meta.glob<{ default: ScopeAppManifest }>('./*/manifest.ts', { eager: true });

export const apps: ScopeAppManifest[] = Object.values(modules)
  .map((m) => m.default)
  .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name));

const ids = new Set<string>();
for (const app of apps) {
  if (ids.has(app.id)) throw new Error(`Two applications use the id "${app.id}".`);
  ids.add(app.id);
}

export const findApp = (id: string | undefined) => apps.find((a) => a.id === id);
