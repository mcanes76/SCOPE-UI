import { useSyncExternalStore } from 'react';

type Appearance = 'dark' | 'light';
const storageKey = 'scope.shell.appearance';
const listeners = new Set<() => void>();
const decode = (value: string | null): Appearance => value === 'light' ? 'light' : 'dark';

function readPreference(): Appearance {
  try {
    return decode(localStorage.getItem(storageKey));
  } catch {
    return 'dark';
  }
}

let appearance = readPreference();
document.documentElement.dataset.theme = appearance;

function applyAppearance(next: Appearance) {
  if (next === appearance) return;
  appearance = next;
  document.documentElement.dataset.theme = next;
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key === storageKey || event.key === null) applyAppearance(readPreference());
}

window.addEventListener('storage', onStorage);
import.meta.hot?.dispose(() => window.removeEventListener('storage', onStorage));

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function AppearanceSelect() {
  const selected = useSyncExternalStore(subscribe, () => appearance);
  return (
    <select className="appearance-select" aria-label="Appearance" title="Appearance" value={selected} onChange={(event) => {
      const next = decode(event.target.value);
      applyAppearance(next);
      try { localStorage.setItem(storageKey, next); } catch { /* The selection still applies in this window. */ }
    }}>
      <option value="dark">Dark</option>
      <option value="light">Light</option>
    </select>
  );
}
