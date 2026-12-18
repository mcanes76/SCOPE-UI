import { appProfile, owner, profile } from '../api/profiles';
import { publishHostedChanges, resourceNames, subscribeDataChanges } from '../api/dataChanges';
import type { AdapterAppManifest, AdapterInstance, ScopeAppProps } from './contracts';
import { initializing } from './health';
import { createCheckpoint, text, validStatus } from './hostState';

interface AdapterOptions extends ScopeAppProps {
  app: AdapterAppManifest;
  active(): boolean;
  loading(value: boolean): void;
  fail(message: string): void;
}

export function mountAdapter(container: HTMLElement, options: AdapterOptions) {
  const { app, shell, viewTransfer } = options;
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const checkpoint = createCheckpoint(viewTransfer);
  const allowed = resourceNames.filter(name => app.resources?.includes(name));
  const doc = container.ownerDocument;
  const root = doc.createElement('div');
  root.className = 'embedded-content';
  let instance: AdapterInstance | undefined;
  let active = options.active();
  let reported = false;
  let confirming = false;
  const timer = setTimeout(() => fail('Timed out loading ' + app.name), 15000);

  function release(view: AdapterInstance) {
    try { view.dispose(); }
    catch (error) { console.error('Cleanup failed for ' + app.id, error); }
  }

  function dispose() {
    if (signal.aborted) return;
    clearTimeout(timer);
    lifetime.abort();
    unsubscribe();
    checkpoint.dispose();
    doc.removeEventListener('visibilitychange', visibility);
    if (instance) release(instance);
    root.remove();
  }

  function fail(message: string) {
    if (signal.aborted) return;
    dispose();
    options.fail(text(message) ? message : app.name + ' failed.');
  }

  function visibility() {
    const next = options.active();
    if (signal.aborted || next === active) return;
    active = next;
    try { instance?.onActiveChange?.(active); }
    catch { fail('Could not change visibility for ' + app.name); }
  }

  const unsubscribe = subscribeDataChanges((resources, sender) => {
    if (signal.aborted || sender === lifetime || !instance) return;
    const changes = allowed.filter(name => resources.includes(name));
    try { if (changes.length) instance.onDataChanged?.(changes); }
    catch { fail('Could not refresh ' + app.name); }
  });

  async function start() {
    const { default: mount } = await app.loadAdapter();
    if (signal.aborted) return;
    clearTimeout(timer);
    active = options.active();
    const view = mount(root, {
      signal, active, apiBaseUrl: appProfile(app.id).base,
      apiBaseFor: path => profile(owner(path) ?? `app:${app.id}`).base,
      initialState: structuredClone(viewTransfer?.initialState),
      reportError: fail,
      setStatus(status) {
        if (signal.aborted || !validStatus(status)) return;
        reported = true;
        shell.setStatus(structuredClone(status));
      },
      logEvent(message, severity = 'info') {
        if (!signal.aborted && text(message) && ['info', 'warning', 'error'].includes(severity)) {
          shell.logEvent(message, severity);
        }
      },
      async confirm({ title, message, confirmLabel }) {
        if (signal.aborted || !active || confirming || !text(title, 100) || !text(message, 1024) ||
            (confirmLabel !== undefined && !text(confirmLabel, 64))) return false;
        confirming = true;
        try {
          const result = await shell.confirm({ title: app.name + ' / ' + title, message, confirmLabel }, signal);
          return !signal.aborted && result;
        } finally { confirming = false; }
      },
      setState(state, busy, dirty) {
        if (!signal.aborted) checkpoint.update(state, busy, dirty);
      },
      dataChanged(...resources) {
        if (!signal.aborted && resources.length && resources.every(name => allowed.includes(name))) {
          publishHostedChanges(lifetime, [...new Set(resources)]);
        }
      },
    });
    if (typeof view?.dispose !== 'function') throw new Error('Expected an adapter with dispose().');
    // The app may have reported a fatal error during mount.
    if (signal.aborted) return release(view);
    instance = view;
    if (!reported) shell.setStatus({ level: 'ready', summary: 'Mounted' });
    options.loading(false);
  }

  container.append(root);
  doc.addEventListener('visibilitychange', visibility);
  shell.setStatus(initializing);
  options.loading(true);
  void start().catch(error => {
    if (!signal.aborted) {
      console.error('Adapter startup failed for ' + app.id, error);
      fail('Could not start ' + app.name);
    }
  });
  return { dispose, visibility };
}
