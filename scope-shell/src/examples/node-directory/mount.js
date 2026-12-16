// @ts-check
import './directory.css';

/** @type {import('../../shell/contracts').MountAdapter} */
const mount = (root, context) => {
  const { signal, initialState } = context;
  root.classList.add('node-directory');
  const doc = root.ownerDocument;
  const heading = doc.createElement('h2');
  heading.textContent = 'Node Directory';
  const filter = doc.createElement('input');
  filter.type = 'search';
  filter.placeholder = 'Filter by name or ID';
  filter.setAttribute('aria-label', filter.placeholder);
  if (initialState && typeof initialState === 'object' && 'query' in initialState &&
      typeof initialState.query === 'string') filter.value = initialState.query;
  const refresh = doc.createElement('button');
  refresh.textContent = 'Refresh';
  const summary = doc.createElement('p');
  summary.setAttribute('role', 'status');
  const list = doc.createElement('ul');
  root.append(heading, filter, refresh, summary, list);

  /** @type {{id: string, label: string, status: string}[]} */
  let nodes = [];
  let active = context.active;
  let dirty = true;
  let firstLoad = true;
  let pending = false;
  let failed = false;

  function render() {
    const query = filter.value.trim().toLowerCase();
    const matches = nodes.filter(node => (node.id + ' ' + node.label).toLowerCase().includes(query));
    summary.textContent = pending ? 'Refreshing...' : failed ? 'Refresh failed. Try again.' :
      matches.length + ' of ' + nodes.length + ' nodes';
    list.replaceChildren(...matches.map(node => {
      const row = doc.createElement('li');
      const status = doc.createElement('span');
      status.textContent = node.status;
      row.append(node.id + '  /  ' + node.label, status);
      return row;
    }));
  }

  async function load() {
    if ((!active && !firstLoad) || pending || !dirty || signal.aborted) return;
    firstLoad = false;
    dirty = false;
    pending = refresh.disabled = true;
    render();
    try {
      const response = await fetch(context.apiBaseUrl + '/nodes', { signal });
      if (!response.ok) throw new Error('Request failed');
      const data = await response.json();
      if (signal.aborted) return;
      if (!Array.isArray(data) || !data.every(node => typeof node?.id === 'string' &&
          typeof node.label === 'string' && typeof node.status === 'string')) throw new Error('Invalid nodes');
      nodes = data;
      failed = false;
      context.setStatus({ level: 'ready', summary: nodes.length + ' nodes', dataUpdatedAt: Date.now() });
    } catch {
      if (signal.aborted) return;
      failed = true;
      context.setStatus({ level: 'unavailable', summary: 'Could not refresh nodes' });
      context.logEvent('Node directory refresh failed', 'warning');
    } finally {
      pending = refresh.disabled = false;
      if (!signal.aborted) {
        render();
        if (dirty) void load();
      }
    }
  }

  function invalidate() { dirty = true; void load(); }
  function checkpoint() { context.setState({ query: filter.value }); }
  filter.addEventListener('input', () => { checkpoint(); render(); }, { signal });
  refresh.addEventListener('click', invalidate, { signal });
  checkpoint();
  context.setStatus({ level: 'initializing', summary: 'Loading nodes' });
  void load();
  return {
    onActiveChange(next) { active = next; void load(); },
    onDataChanged: invalidate,
    dispose() { root.replaceChildren(); },
  };
};

export default mount;
