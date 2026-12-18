import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vite } from './test-vite.mjs';

const { defaultApps, loadRegisteredApps } = await vite.ssrLoadModule('/src/apps/registry.ts');
const { api } = await vite.ssrLoadModule('/src/api/client.ts');
const { handleMockRequest } = await vite.ssrLoadModule('/src/api/mock/server.ts');
const { readPopOut, sendPopOut, newPopOutToken, standaloneUrl } = await vite.ssrLoadModule('/src/shell/popOutMessages.ts');

test('deployment overrides reorder and disable apps without modifying the bundled catalog', async t => {
  const signal = new AbortController().signal;
  const [first, second] = defaultApps;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /scope-apps\.json$/);
    assert.equal(options.signal, signal);
    assert.equal(options.cache, 'no-store');
    return Response.json({ apps: { [first.id]: { enabled: false }, [second.id]: { order: -10 } } });
  });
  const apps = await loadRegisteredApps(signal);
  assert.equal(apps[0], second);
  assert.ok(!apps.includes(first));
  assert.equal(defaultApps[0], first);
});

test('missing registry uses defaults while server errors and invalid overrides surface', async t => {
  let response = new Response(null, { status: 404 });
  t.mock.method(globalThis, 'fetch', async () => response);
  const load = () => loadRegisteredApps(new AbortController().signal);
  assert.equal(await load(), defaultApps);
  response = new Response(null, { status: 503 });
  await assert.rejects(load, /503/);
  for (const [config, error] of [
    [{ apps: [] }, /apps object/],
    [{ apps: { 'unknown-app': {} } }, /Unknown application/],
    [{ apps: { blos: { enabled: 'false' } } }, /true or false/],
    [{ apps: { blos: { order: 0.2 } } }, /integer/],
    [{ apps: { blos: { typo: true } } }, /only enabled and order/],
  ]) {
    response = Response.json(config);
    await assert.rejects(load, error);
  }
});

test('REST client preserves backend errors and rejects non-JSON responses', async t => {
  let response = Response.json({ message: 'Conflict' }, { status: 409 });
  t.mock.method(globalThis, 'fetch', async () => response);
  await assert.rejects(api.get('/sample'), { name: 'ApiError', status: 409, message: 'Conflict' });
  response = new Response('<html>Unavailable</html>', { status: 502 });
  await assert.rejects(api.get('/sample'), { name: 'ApiError', status: 502, message: /did not return JSON/ });
});

test('REST writes serialize JSON and accept an empty success response', async t => {
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    assert.equal(options.method, 'PATCH');
    assert.equal(options.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(options.body), { active: false });
    return new Response(null, { status: 204 });
  });
  assert.equal(await api.patch('/sample', { active: false }), null);
});

test('mock route rejects invalid writes and persists valid edits in an isolated fixture', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'scope-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'nodes.json');
  const initial = JSON.stringify([{ id: 'fixture', layers: { blos: true } }]);
  await writeFile(file, initial);
  const patch = active => handleMockRequest({ method: 'PATCH', path: '/nodes/fixture/blos', body: { active } }, dir);
  assert.equal((await patch('false')).status, 400);
  assert.equal(await readFile(file, 'utf8'), initial);
  assert.equal((await patch(false)).status, 200);
  const saved = await handleMockRequest({ method: 'GET', path: '/nodes?refresh=true' }, dir);
  assert.deepEqual(saved, { status: 200, body: [{ id: 'fixture', layers: { blos: false } }] });
});

test('pop-out messages round trip only with the expected origin, protocol and token format', t => {
  const origin = 'https://scope.invalid';
  globalThis.window = { location: { origin, href: origin + '/apps/blos' } };
  t.after(() => { delete globalThis.window; });
  const token = newPopOutToken();
  const url = new URL(standaloneUrl('blos', token));
  assert.equal(url.origin, origin);
  assert.equal(url.searchParams.get('popout'), token);
  assert.equal(url.searchParams.get('app'), 'blos');
  const postMessage = t.mock.fn();
  sendPopOut({ postMessage }, token, { type: 'ready' });
  const [data, target] = postMessage.mock.calls[0].arguments;
  assert.equal(target, origin);
  assert.equal(readPopOut({ origin, data }).type, 'ready');
  assert.equal(readPopOut({ origin: 'https://other.invalid', data }), undefined);
  for (const invalid of [null, {}, { ...data, protocol: 'old' }, { ...data, token: 'bad' }]) {
    assert.equal(readPopOut({ origin, data: invalid }), undefined);
  }
});

const { connectFrame, embeddedUrl } = await vite.ssrLoadModule('/src/shell/embeddedBridge.ts');
const { publishDataChanges, subscribeDataChanges } = await vite.ssrLoadModule('/src/api/dataChanges.ts');

test('embedded entry points resolve against the deployment base and reject invalid URLs', () => {
  const base = 'https://shell.invalid/scope/';
  assert.equal(embeddedUrl('tools/view.html', base).href, base + 'tools/view.html');
  assert.equal(embeddedUrl('https://app.invalid/view', base).origin, 'https://app.invalid');
  for (const value of ['', 'data:text/plain,test', 'file:///page.html', 'https://user:pass@app.invalid/']) {
    assert.throws(() => embeddedUrl(value, base));
  }
});

function frameSession(t, active = true) {
  const reports = [], events = [], failures = [], confirmations = [];
  let init, peer, capture;
  const bridge = connectFrame({
    postMessage(message, origin, [port]) {
      assert.equal(origin, 'https://child.invalid');
      init = message;
      peer = port;
    },
  }, 'https://child.invalid', {
    app: { id: 'example', name: 'Example', resources: ['nodes'] },
    active,
    shell: {
      setStatus: value => reports.push(value),
      logEvent: (...args) => events.push(args),
      confirm: async (options, signal) => { confirmations.push({ options, signal }); return true; },
    },
    transfer: {
      initialState: { page: 3 },
      register(fn) { capture = fn; return () => { capture = undefined; }; },
    },
    ready() {},
    fail: message => failures.push(message),
  });
  t.after(() => { bridge.close(); peer.close(); });
  const send = (type, fields = {}) => peer.postMessage({ protocol: init.protocol, appId: init.appId, type, ...fields });
  const receive = () => new Promise(resolve => peer.once('message', resolve));
  return { bridge, init, peer, reports, events, failures, confirmations, send, receive, snapshot: () => capture?.() };
}

test('embedded bridge validates identity, lifecycle, payloads and snapshots', { timeout: 3000 }, async t => {
  const s = frameSession(t, false);
  assert.deepEqual(s.init, { type: 'APP_INIT', protocol: 'scope-embed-v1', appId: 'example', state: { page: 3 }, active: false });
  s.send('APP_READY', { appId: 'another' });
  s.send('APP_READY', { protocol: 'unknown' });
  s.send('APP_EVENT', { text: 'premature' });
  s.send('APP_READY');
  assert.equal((await s.receive()).type, 'APP_SUSPEND');
  assert.equal(s.reports.length, 1);
  assert.equal(s.reports[0].level, 'initializing');
  assert.equal(s.snapshot(), undefined);
  s.bridge.setActive(true);
  assert.equal((await s.receive()).type, 'APP_RESUME');
  s.send('APP_STATUS', { status: { level: 'warning', summary: 'Review', details: { count: 2 } } });
  s.send('APP_STATUS', { status: { level: 'bad', summary: 'ignore' } });
  s.send('APP_STATUS', { status: { level: 'ready', summary: 'ignore', details: { row: {} } } });
  s.send('APP_STATUS', { status: { level: 'ready', summary: 'ignore', dataUpdatedAt: Infinity } });
  s.send('APP_EVENT', { text: 'spoof', appId: 'another' });
  s.send('APP_EVENT', { text: 'Updated', severity: 'info' });
  s.send('APP_STATE', { state: { page: 4 }, busy: true });
  const circular = {};
  circular.self = circular;
  for (const state of [circular, 3n, new Map(), 'x'.repeat(65537)]) s.send('APP_STATE', { state });
  s.send('APP_CONFIRM', { requestId: 'a', title: 'Proceed?', message: 'Confirm changes' });
  const answer = await s.receive();
  assert.equal(answer.requestId, 'a');
  assert.equal(answer.confirmed, true);
  assert.equal(s.confirmations[0].options.title, 'Example / Proceed?');
  assert.equal(s.reports.length, 2);
  assert.equal(s.reports[1].level, 'warning');
  assert.deepEqual(s.events, [['Updated', 'info']]);
  assert.deepEqual(s.snapshot(), { state: { page: 4 }, busy: true });
  s.bridge.close();
  assert.equal(s.snapshot(), undefined);
  assert.equal(s.confirmations[0].signal.aborted, true);
});

test('embedded data notifications are opt-in, filtered and never echoed to the sender', { timeout: 3000 }, async t => {
  const s = frameSession(t);
  const updates = [];
  t.after(subscribeDataChanges(names => updates.push(names)));
  s.send('APP_READY');
  await s.receive();
  s.send('DATA_CHANGED', { resources: ['sensors'] });
  s.send('DATA_CHANGED', { resources: ['nodes'] });
  s.send('APP_CONFIRM', { title: 'Test', message: 'Check', requestId: 'b' });
  assert.equal((await s.receive()).type, 'APP_CONFIRM_RESULT');
  assert.deepEqual(updates, [['nodes']]);
  publishDataChanges('nodes', 'groups');
  assert.deepEqual((await s.receive()).resources, ['nodes']);
  const closed = new Promise(resolve => s.peer.once('close', resolve));
  s.send('APP_ERROR', { message: 'Startup failed' });
  await closed;
  assert.deepEqual(s.failures, ['Startup failed']);
});

test('plain JavaScript client verifies its parent and works over a real message channel', { timeout: 3000 }, async t => {
  const { connectScope } = await import('../public/scope-bridge.js');
  const s = frameSession(t);
  const parent = { postMessage: t.mock.fn() };
  globalThis.document = { readyState: 'complete' };
  t.after(() => { delete globalThis.document; });
  const origin = 'https://shell.invalid';
  globalThis.window = Object.assign(new EventTarget(), { parent });
  t.after(() => { delete globalThis.window; });
  const active = Promise.withResolvers();
  let client;
  const disconnect = connectScope({
    appId: 'example', shellOrigin: origin,
    onConnect(api, state) { client = api; api.setState(state); },
    onActiveChange: active.resolve,
  });
  assert.deepEqual(parent.postMessage.mock.calls[0].arguments, [
    { protocol: 'scope-embed-v1', appId: 'example', type: 'APP_CONNECT' }, origin,
  ]);
  const deliver = (source, from) => window.dispatchEvent(Object.assign(new Event('message'), {
    data: s.init, ports: [s.peer], source, origin: from,
  }));
  deliver({}, origin);
  deliver(parent, 'https://different.invalid');
  assert.equal(client, undefined);
  deliver(parent, origin);
  assert.equal(await active.promise, true);
  assert.equal(await client.confirm({ title: 'Continue?', message: 'Save' }), true);
  assert.deepEqual(s.snapshot(), { state: { page: 3 }, busy: false });
  disconnect();
});

const { mountFrame } = await vite.ssrLoadModule('/src/shell/embeddedFrame.ts');

function frameEnvironment(t, bridge = true) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const child = { postMessage: t.mock.fn() };
  const frame = { contentWindow: child, dataset: {}, sandbox: { add() {} }, remove: t.mock.fn() };
  const origin = 'https://child.invalid';
  globalThis.document = Object.assign(new EventTarget(), { createElement: () => frame });
  globalThis.window = Object.assign(new EventTarget(), {
    location: { href: 'https://shell.invalid/apps/example' }, setTimeout, clearTimeout,
  });
  const failures = [], reports = [];
  const host = mountFrame({ append: element => assert.equal(element, frame) }, {
    app: { id: 'example', name: 'Example', hosting: 'embedded', url: origin + '/view', bridge },
    shell: { setStatus: status => reports.push(status) },
    active: () => true, loading() {}, fail: message => failures.push(message),
  });
  t.after(() => {
    host.dispose();
    delete globalThis.window;
    delete globalThis.document;
  });
  function connect(source = child, from = origin, id = 'example') {
    window.dispatchEvent(Object.assign(new Event('message'), {
      source, origin: from, data: { protocol: 'scope-embed-v1', appId: id, type: 'APP_CONNECT' },
    }));
  }
  return { frame, child, failures, reports, host, connect };
}

test('frame host accepts only its own loaded window, origin and ID, and disposes on reload', t => {
  const { frame, child, host, connect, failures } = frameEnvironment(t);
  connect();
  frame.onload();
  connect({}, 'https://child.invalid');
  connect(child, 'https://other.invalid');
  connect(child, 'https://child.invalid', 'different');
  assert.equal(child.postMessage.mock.callCount(), 0);
  connect();
  connect();
  assert.equal(child.postMessage.mock.callCount(), 1);
  frame.onload();
  connect();
  assert.equal(child.postMessage.mock.callCount(), 2);
  host.dispose();
  connect();
  t.mock.timers.tick(30000);
  assert.equal(child.postMessage.mock.callCount(), 2);
  assert.equal(frame.remove.mock.callCount(), 1);
  assert.deepEqual(failures, []);
});

test('an unresponsive managed frame times out and cannot reconnect after cleanup', t => {
  const { frame, failures, child, connect } = frameEnvironment(t);
  frame.onload();
  t.mock.timers.tick(15000);
  assert.match(failures[0], /Timed out/);
  assert.equal(frame.remove.mock.callCount(), 1);
  connect();
  assert.equal(child.postMessage.mock.callCount(), 0);
});

test('legacy pages have no message bridge and never claim verified health', t => {
  const { frame, child, failures, reports, connect } = frameEnvironment(t, false);
  frame.onload();
  connect();
  t.mock.timers.tick(30000);
  assert.equal(child.postMessage.mock.callCount(), 0);
  assert.deepEqual(failures, []);
  assert.equal(reports.at(-1).level, 'warning');
});

test('replacement releases a dirty frame checkpoint and ignores late status and invalidations', { timeout: 3000 }, async t => {
  const old = frameSession(t);
  const updates = [];
  t.after(subscribeDataChanges(names => updates.push(names)));
  old.send('APP_READY');
  await old.receive();
  old.send('APP_STATE', { state: { draft: 'unsaved' }, dirty: true });
  old.send('APP_CONFIRM', { requestId: 'draft', title: 'Review', message: 'Review draft?' });
  await old.receive();
  assert.equal(old.snapshot().dirty, true);
  const closed = new Promise(resolve => old.peer.once('close', resolve));
  old.bridge.close();
  old.send('APP_STATUS', { status: { level: 'ready', summary: 'Stale' } });
  old.send('DATA_CHANGED', { resources: ['nodes'] });
  await closed;
  const next = frameSession(t);
  next.send('APP_READY');
  await next.receive();
  assert.equal(old.snapshot(), undefined);
  assert.equal(next.snapshot(), undefined);
  assert.equal(old.reports.length, 1);
  assert.equal(next.reports[0].level, 'initializing');
  assert.deepEqual(updates, []);
});
