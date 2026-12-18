// Native ES module for an embedded application. Register during page startup. Supply the trusted shell origin explicitly
// when the app and shell are deployed on different origins.
export function connectScope({
  appId, shellOrigin = window.location.origin, onConnect,
  onActiveChange, onDataChanged,
}) {
  if (!appId || typeof onConnect !== 'function' ||
      !/^https?:$/.test(new URL(shellOrigin).protocol) || new URL(shellOrigin).origin !== shellOrigin) {
    throw new TypeError('Expected an app ID, exact shell origin and onConnect callback.');
  }
  const protocol = 'scope-embed-v1';
  let port;
  let nextId = 0;
  const pending = new Map();

  function send(type, fields = {}) {
    if (!port) return;
    port.postMessage({ ...fields, protocol, appId, type });
  }

  const api = {
    setStatus: status => send('APP_STATUS', { status }),
    logEvent: (text, severity = 'info') => send('APP_EVENT', { text, severity }),
    reportError: message => send('APP_ERROR', { message }),
    setState: (state, busy = false, dirty = false) => send('APP_STATE', { state, busy, ...(dirty ? { dirty } : {}) }),
    dataChanged: (...resources) => send('DATA_CHANGED', { resources }),
    confirm({ title, message, confirmLabel }) {
      const valid = (s, limit) => typeof s === 'string' && s.trim() && s.length <= limit;
      if (!port || !valid(title, 100) || !valid(message, 1024) ||
          (confirmLabel !== undefined && !valid(confirmLabel, 64))) return Promise.resolve(false);
      const requestId = String(++nextId);
      return new Promise(resolve => {
        pending.set(requestId, resolve);
        send('APP_CONFIRM', { requestId, title, message, confirmLabel });
      });
    },
  };

  function receive(event) {
    const msg = event.data;
    if (port || window.parent === window || event.source !== window.parent ||
        event.origin !== shellOrigin || msg?.protocol !== protocol || msg.appId !== appId ||
        msg.type !== 'APP_INIT' || typeof msg.active !== 'boolean' || event.ports.length !== 1) return;
    port = event.ports[0];
    window.removeEventListener('message', receive);
    port.onmessage = ({ data }) => {
      if (data?.protocol !== protocol || data.appId !== appId) return;
      switch (data.type) {
        case 'APP_SUSPEND':
        case 'APP_RESUME':
          onActiveChange?.(data.type === 'APP_RESUME');
          break;
        case 'DATA_CHANGED':
          if (Array.isArray(data.resources)) onDataChanged?.(data.resources);
          break;
        case 'APP_CONFIRM_RESULT':
          pending.get(data.requestId)?.(data.confirmed === true);
          pending.delete(data.requestId);
          break;
      }
    };
    send('APP_READY');
    try {
      Promise.resolve(onConnect(api, msg.state)).catch(() => api.reportError('Application initialization failed.'));
    } catch {
      api.reportError('Application initialization failed.');
    }
  }

  function requestConnection() {
    if (!port && window.parent !== window) {
      window.parent.postMessage({ protocol, appId, type: 'APP_CONNECT' }, shellOrigin);
    }
  }

  function disconnect() {
    window.removeEventListener('load', requestConnection);
    window.removeEventListener('message', receive);
    window.removeEventListener('pagehide', disconnect);
    port?.close();
    port = undefined;
    for (const resolve of pending.values()) resolve(false);
    pending.clear();
  }

  window.addEventListener('message', receive);
  window.addEventListener('pagehide', disconnect);
  if (document.readyState === 'complete') requestConnection();
  else window.addEventListener('load', requestConnection, { once: true });
  return disconnect;
}
