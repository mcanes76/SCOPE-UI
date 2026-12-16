import { start } from './notes.js';

if (window === window.parent) start();
else {
  // Use the public module URL without Vite's module-resolution query.
  const path = new URL(import.meta.env.BASE_URL + 'scope-bridge.js', location.origin).href;
  const { connectScope } = await import(/* @vite-ignore */ path);
  connectScope({
    appId: 'session-notes', onConnect: start,
    onActiveChange(active) { if (!active) document.querySelector('textarea').blur(); },
  });
}
