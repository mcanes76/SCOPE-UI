import { connectFrame, embeddedUrl, protocol } from './embeddedBridge';
import type { EmbeddedAppManifest, ScopeAppProps } from './contracts';
import { initializing } from './health';

interface FrameOptions extends ScopeAppProps {
  app: EmbeddedAppManifest;
  active(): boolean;
  loading(value: boolean): void;
  fail(message: string): void;
}

export function mountFrame(container: HTMLElement, options: FrameOptions) {
  const { app, shell, viewTransfer, active, loading } = options;
  const base = new URL(import.meta.env.BASE_URL, window.location.href);
  const url = embeddedUrl(app.url, base.href);
  const frame = document.createElement('iframe');
  frame.dataset.scopeFrame = app.id;
  frame.title = app.name;
  frame.className = 'embedded-frame';
  frame.referrerPolicy = 'no-referrer';
  frame.sandbox.add('allow-scripts', 'allow-same-origin', 'allow-forms');
  let bridge: ReturnType<typeof connectFrame> | undefined;
  let loaded = false;
  let disposed = false;
  let timer: number;

  function dispose() {
    if (disposed) return;
    disposed = true;
    window.clearTimeout(timer);
    window.removeEventListener('message', connect);
    document.removeEventListener('visibilitychange', visibility);
    bridge?.close();
    frame.onload = frame.onerror = null;
    frame.remove();
  }

  function fail(message: string) {
    if (disposed) return;
    dispose();
    options.fail(message);
  }

  function startLoading() {
    window.clearTimeout(timer);
    shell.setStatus(initializing);
    loading(true);
    timer = window.setTimeout(() => fail('Timed out waiting for ' + app.name + ' to start.'), 15000);
  }

  function ready() {
    window.clearTimeout(timer);
    loading(false);
  }

  // Only the handshake uses window messages. Bind a fresh private channel
  // to this exact frame on each document load, including in-frame reloads.
  function connect(event: MessageEvent) {
    if (!loaded || bridge || event.source !== frame.contentWindow || event.origin !== url.origin ||
        event.data?.protocol !== protocol || event.data.appId !== app.id || event.data.type !== 'APP_CONNECT') return;
    try {
      bridge = connectFrame(frame.contentWindow!, url.origin, {
        app, shell, transfer: viewTransfer, active: active(), ready, fail,
      });
    } catch {
      fail('Could not initialize the application bridge.');
    }
  }

  function visibility() {
    bridge?.setActive(active());
  }

  frame.onload = () => {
    bridge?.close();
    bridge = undefined;
    loaded = true;
    startLoading();
    if (app.bridge === false) {
      ready();
      // A load event alone cannot establish the application's health.
      shell.setStatus({ level: 'warning', summary: 'Embedded page has no health bridge' });
    }
  };
  frame.onerror = () => fail('Could not load ' + app.name + '.');
  if (app.bridge !== false) {
    window.addEventListener('message', connect);
    document.addEventListener('visibilitychange', visibility);
  }
  startLoading();
  frame.src = url.href;
  container.append(frame);
  return { dispose, visibility };
}
