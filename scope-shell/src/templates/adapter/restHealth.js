// @ts-check
const endpoint = '/items';

/**
 * @param {HTMLElement} panel
 * @param {import('../../shell/contracts').AdapterContext} context
 */
export function startHealth(panel, context) {
  const { signal } = context;
  const message = panel.ownerDocument.createElement('span');
  message.setAttribute('role', 'status');
  const refresh = panel.ownerDocument.createElement('button');
  refresh.type = 'button';
  refresh.className = 'btn small';
  refresh.textContent = 'Refresh';
  panel.append(message, refresh);

  let active = context.active;
  let dirty = false;
  let pending = false;
  /** @type {number | undefined} */
  let dataUpdatedAt;

  /** @param {import('../../shell/contracts').AppStatus} status */
  function report(status) {
    message.textContent = status.summary;
    context.setStatus(status);
  }

  async function load() {
    if (signal.aborted || pending) return;
    dirty = false;
    pending = refresh.disabled = true;
    try {
      const response = await fetch((context.apiBaseFor?.(endpoint) ?? context.apiBaseUrl) + endpoint, { signal, headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('Request failed');
      const data = await response.json();
      if (signal.aborted) return;
      if (!Array.isArray(data)) throw new Error('Expected a JSON array.');
      dataUpdatedAt = Date.now();
      report({ level: 'ready', summary: data.length === 1 ? '1 record' : data.length + ' records', dataUpdatedAt });
      refresh.textContent = 'Refresh';
    } catch {
      if (signal.aborted) return;
      report({ level: 'unavailable', summary: 'Could not read the record list', dataUpdatedAt });
      refresh.textContent = 'Retry';
    } finally {
      pending = false;
      if (!signal.aborted) {
        refresh.disabled = false;
        if (active && dirty) void load();
      }
    }
  }

  refresh.addEventListener('click', load, { signal });
  // Establish initial health even before the first visit. Defer later hidden updates.
  report({ level: 'initializing', summary: 'Loading records' });
  void load();
  return {
    /** @param {boolean} next */
    onActiveChange(next) {
      active = next;
      if (active && dirty) void load();
    },
    onDataChanged() {
      dirty = true;
      if (active) void load();
    },
  };
}
