import { publishHostedChanges, resourceNames, subscribeDataChanges } from '../api/dataChanges';
import type { AppViewTransfer } from '../shared/appView';
import type { EmbeddedAppManifest, ShellApi } from './contracts';
import { createCheckpoint, record, text, validStatus } from './hostState';

export const protocol = 'scope-embed-v1';

export function embeddedUrl(entry: string, base: string) {
  const url = new URL(entry, base);
  if (!entry.trim() || !['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Expected an HTTP(S) application URL without credentials.');
  }
  return url;
}

interface BridgeOptions {
  app: EmbeddedAppManifest;
  shell: ShellApi;
  transfer?: AppViewTransfer;
  active: boolean;
  ready(): void;
  fail(message: string): void;
}

// Only the frame at the configured origin receives the peer port. No global
// message listener accepts app commands or caller-supplied shell identities.
export function connectFrame(target: Window, origin: string, options: BridgeOptions) {
  const { app, shell, transfer } = options;
  const { port1: port, port2 } = new MessageChannel();
  const lifetime = new AbortController();
  const allowed = resourceNames.filter(name => app.resources?.includes(name));
  const identity = { protocol, appId: app.id };
  let active = options.active;
  let ready = false;
  let confirming = false;
  const checkpoint = createCheckpoint(transfer);

  function send(type: string, fields: object = {}) {
    if (!lifetime.signal.aborted) port.postMessage({ ...identity, type, ...fields });
  }

  const unsubscribe = subscribeDataChanges((resources, sender) => {
    if (sender === port || !ready) return;
    const changes = allowed.filter(name => resources.includes(name));
    if (changes.length) send('DATA_CHANGED', { resources: changes });
  });

  function close() {
    if (lifetime.signal.aborted) return;
    lifetime.abort();
    unsubscribe();
    checkpoint.dispose();
    port.close();
  }

  port.onmessage = ({ data: msg }: MessageEvent<unknown>) => {
    if (lifetime.signal.aborted || !record(msg) || msg.protocol !== protocol || msg.appId !== app.id) return;
    if (msg.type === 'APP_ERROR' && text(msg.message)) {
      close();
      options.fail(msg.message);
      return;
    }
    if (!ready) {
      if (msg.type !== 'APP_READY') return;
      ready = true;
      options.ready();
      shell.setStatus({ level: 'initializing', summary: 'Bridge connected, waiting for application status' });
      send(active ? 'APP_RESUME' : 'APP_SUSPEND');
      return;
    }

    switch (msg.type) {
      case 'APP_STATUS': {
        if (!validStatus(msg.status)) return;
        const { level, summary, details, dataUpdatedAt } = msg.status;
        shell.setStatus({ level, summary, details, dataUpdatedAt });
        break;
      }
      case 'APP_EVENT': {
        const severity = msg.severity ?? 'info';
        if (text(msg.text) && (severity === 'info' || severity === 'warning' || severity === 'error')) {
          shell.logEvent(msg.text, severity);
        }
        break;
      }
      case 'APP_CONFIRM': {
        const { requestId, title, message, confirmLabel } = msg;
        if (!text(requestId, 96) || !text(title, 100) || !text(message, 1024) ||
            (confirmLabel !== undefined && !text(confirmLabel, 64))) return;
        if (!active || confirming) {
          send('APP_CONFIRM_RESULT', { requestId, confirmed: false });
          return;
        }
        confirming = true;
        void shell.confirm({ title: app.name + ' / ' + title, message, confirmLabel }, lifetime.signal)
          .then(confirmed => {
            confirming = false;
            send('APP_CONFIRM_RESULT', { requestId, confirmed });
          });
        break;
      }
      case 'APP_STATE': {
        checkpoint.update(msg.state, msg.busy, msg.dirty);
        break;
      }
      case 'DATA_CHANGED': {
        const resources = msg.resources;
        if (Array.isArray(resources) && resources.length && resources.length <= allowed.length &&
            resources.every(name => allowed.includes(name))) {
          publishHostedChanges(port, [...new Set(resources)]);
        }
      }
    }
  };

  try {
    target.postMessage({ ...identity, type: 'APP_INIT', state: transfer?.initialState, active }, origin, [port2]);
  } catch (error) {
    close();
    throw error;
  }

  return {
    close,
    setActive(next: boolean) {
      if (next === active) return;
      active = next;
      if (ready) send(active ? 'APP_RESUME' : 'APP_SUSPEND');
    },
  };
}
