import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import { createServer } from 'vite';
import { vite } from './test-vite.mjs';

const { mountAdapter } = await vite.ssrLoadModule('/src/shell/adapterHost.ts');
const { publishDataChanges, subscribeDataChanges } = await vite.ssrLoadModule('/src/api/dataChanges.ts');

class Element extends EventTarget {
  children = [];
  classList = { add() {} };
  value = '';
  constructor(doc) { super(); this.ownerDocument = doc; }
  setAttribute(name, value) { this[name] = value; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  remove() { this.removed = true; }
}

function host(t, loadAdapter, active = true) {
  const doc = new EventTarget();
  doc.createElement = () => new Element(doc);
  const container = doc.createElement();
  const statuses = [], events = [], errors = [], loading = [];
  let capture;
  const session = mountAdapter(container, {
    app: { name: 'Demo', id: 'demo', resources: ['nodes'], loadAdapter },
    shell: {
      setStatus: status => statuses.push(status),
      logEvent: message => events.push(message),
      confirm: (options, signal) => new Promise(resolve => {
        assert.equal(options.title, 'Demo / Clear');
        signal.addEventListener('abort', () => resolve(false));
      }),
    },
    viewTransfer: {
      initialState: { query: 'east' },
      register(fn) { capture = fn; return () => { capture = undefined; }; },
    },
    loading: value => loading.push(value),
    active: () => active,
    fail: message => errors.push(message),
  });
  t.after(session.dispose);
  return {
    ...session, doc, root: container.children[0], statuses, events, errors, loading,
    snapshot: () => capture?.(),
    activate(value) { active = value; session.visibility(); },
  };
}

test('adapter receives visibility, copied snapshots, restricted changes and cancellable confirmations', async t => {
  let api, disposed = 0;
  const visibility = [], changes = [], published = [];
  t.after(subscribeDataChanges((names, sender) => { if (sender) published.push(names); }));
  const h = host(t, async () => ({ default(root, context) {
    api = context;
    assert.equal(context.active, false);
    context.setStatus({ level: 'ready', summary: 'Online' });
    context.setState(context.initialState);
    return {
      dispose() { disposed++; },
      onActiveChange: value => visibility.push(value),
      onDataChanged: names => changes.push(names),
    };
  } }), false);
  await tick();
  assert.deepEqual(h.loading, [true, false]);
  assert.equal(h.statuses.at(-1).summary, 'Online');
  api.initialState.query = 'changed';
  assert.deepEqual(h.snapshot(), { state: { query: 'east' }, busy: false });
  api.setState({ invalid: 1n });
  assert.equal(h.snapshot().busy, true);
  api.setState({ query: 'west' });
  assert.equal(h.snapshot().busy, false);
  h.activate(true);
  h.doc.dispatchEvent(new Event('visibilitychange'));
  h.activate(false);
  assert.deepEqual(visibility, [true, false]);
  api.dataChanged('groups');
  api.dataChanged('nodes');
  assert.deepEqual(published, [['nodes']]);
  publishDataChanges('nodes', 'groups');
  assert.deepEqual(changes, [['nodes']]);
  assert.equal(await api.confirm({ title: 'Clear', message: 'Clear draft?' }), false);
  h.activate(true);
  const pending = api.confirm({ title: 'Clear', message: 'Clear draft?' });
  api.logEvent('before');
  h.dispose();
  h.dispose();
  assert.equal(await pending, false);
  assert.equal(disposed, 1);
  assert.ok(api.signal.aborted && h.root.removed);
  api.logEvent('after');
  api.setState({});
  publishDataChanges('nodes');
  assert.equal(h.snapshot(), undefined);
  assert.deepEqual(h.events, ['before']);
  assert.equal(changes.length, 1);
});

test('late imports cannot mount after disposal', async t => {
  let resolve, mounted = false;
  const h = host(t, () => new Promise(done => { resolve = done; }));
  h.dispose();
  resolve({ default() { mounted = true; } });
  await tick();
  assert.equal(mounted, false);
  assert.deepEqual(h.errors, []);
});

test('a startup error releases the instance and a fresh mount can retry', async t => {
  let disposed = 0;
  const h = host(t, async () => ({ default(root, api) {
    api.reportError('Startup failed');
    return { dispose() { disposed++; } };
  } }));
  await tick();
  assert.equal(disposed, 1);
  assert.deepEqual(h.errors, ['Startup failed']);
  assert.ok(h.root.removed);
  const retry = host(t, async () => ({ default: () => ({
    dispose() { disposed++; },
    onActiveChange() { throw new Error('failed'); },
  }) }));
  await tick();
  assert.equal(retry.statuses.at(-1).level, 'ready');
  retry.activate(false);
  assert.equal(retry.errors.length, 1);
  assert.equal(disposed, 2);
});

test('examples mode alone registers the two reference apps', async t => {
  const normal = await vite.ssrLoadModule('/src/apps/registry.ts');
  const server = await createServer({
    mode: 'examples', configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const demo = await server.ssrLoadModule('/src/apps/registry.ts');
  assert.equal(demo.defaultApps.length, normal.defaultApps.length + 2);
  assert.equal(demo.findBundledApp('session-notes').hosting, 'embedded');
  assert.equal(demo.findBundledApp('node-directory').hosting, 'adapter');
});

test('directory restores its filter and coalesces invalidations while hidden', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    assert.ok(url.endsWith('/nodes'));
    assert.equal(signal.aborted, false);
    calls++;
    return Response.json(['East', 'West'].map(label => ({ label, id: label[0], status: 'ready' })));
  });
  const { default: app } = await vite.ssrLoadModule('/src/examples/node-directory/manifest.ts');
  const module = await app.loadAdapter();
  const h = host(t, async () => module, false);
  await tick();
  assert.equal(calls, 1);
  h.activate(true);
  await tick();
  assert.equal(calls, 1);
  const [, input, , summary, list] = h.root.children;
  assert.equal(summary.textContent, '1 of 2 nodes');
  assert.equal(list.children.length, 1);
  input.value = '';
  input.dispatchEvent(new Event('input'));
  assert.equal(list.children.length, 2);
  assert.equal(h.snapshot().state.query, '');
  h.activate(false);
  publishDataChanges('nodes');
  publishDataChanges('nodes');
  assert.equal(calls, 1);
  h.activate(true);
  await tick();
  assert.equal(calls, 2);
});

test('notes restore and checkpoint a draft, pause transfer during confirmation and honor cancellation', async () => {
  const { start } = await import('../src/examples/session-notes/notes.js');
  const textarea = { focus() {} }, button = {}, output = {};
  const snapshots = [], events = [];
  let approved = false;
  start({
    confirm: async () => approved,
    setStatus: status => assert.equal(status.level, 'ready'),
    logEvent: event => events.push(event),
    setState: (state, busy) => snapshots.push({ ...state, busy }),
  }, { draft: 'saved' }, { querySelector: name => ({ textarea, button, output })[name] });
  assert.equal(textarea.value, 'saved');
  textarea.value = 'revised';
  textarea.oninput();
  const pending = button.onclick();
  assert.equal(snapshots.at(-1).busy, true);
  await pending;
  assert.deepEqual(snapshots.at(-1), { draft: 'revised', busy: false });
  assert.deepEqual(events, []);
  approved = true;
  await button.onclick();
  assert.deepEqual(snapshots.at(-1), { draft: '', busy: false });
  assert.deepEqual(events, ['Draft cleared']);
  assert.ok(button.disabled);
});
