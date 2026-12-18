import { start } from './app.js';

if (window === window.parent) {
  start();
} else {
  // The generated page and bridge share the shell's deployment base.
  const { connectScope } = await import('../../scope-bridge.js');
  connectScope({
    appId: document.documentElement.dataset.appId,
    onConnect: start,
    onActiveChange(active) { document.body.inert = !active; },
  });
}
