import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { vite } from './test-vite.mjs';

const load = path => vite.ssrLoadModule('/src/' + path);
const { defaults, defaultApps, readCatalog, resolveCatalog, identity, disrupted, catalogReader } = await load('apps/registry.ts');
const { changes, blockedChanges, editEntry, exportCatalog } = await load('shell/catalogChanges.ts');
const { createProfiles, owner } = await load('api/profiles.ts');
const policy = { base: 'https://deck.invalid/scope/', origins: ['https://trusted.invalid'], development: false };
const resolve = (raw, prior) => resolveCatalog(raw, defaultApps, policy, prior);
const sample = async name => readCatalog(await readFile('examples/catalog/' + name + '.json', 'utf8'));
const native = await sample('native-los');
const page = native.apps[0];
const catalog = (...apps) => ({ version: 1, apps });
const get = (result, id) => result.apps.find(app => app.id === id);

test('legacy normalization, all replacement IDs, reorder without remount and bundled rollback', async () => {
  const legacy = resolve({ apps: { display: { order: -10 }, calibration: { enabled: false } } });
  assert.equal(legacy.apps[0], get(defaults, 'display'));
  assert.equal(get(legacy, 'calibration'), undefined);
  const added = resolve(native);
  assert.equal(get(added, page.id).url, policy.base + page.url);
  const reordered = resolve(catalog({ ...page, order: 0 }), added);
  assert.equal(reordered.apps[0], get(added, page.id));
  assert.deepEqual(disrupted(added, reordered), []);
  const swapped = resolve(await sample('all-fixtures'), reordered);
  const restored = resolve(await sample('bundled'), swapped);
  for (const id of ['blos', 'display', 'calibration']) {
    const app = get(swapped, id);
    assert.equal(app.hosting, 'embedded');
    assert.equal(app.loadMonitor, undefined);
    assert.notEqual(identity(app), identity(get(defaults, id)));
    assert.equal(get(restored, id), get(defaults, id));
    assert.ok(disrupted(swapped, restored).includes(id));
  }
  assert.equal(get(restored, page.id), undefined);
  assert.deepEqual(disrupted(added, resolve(catalog({ ...page, version: '2' }))), [page.id]);
});

test('closed schema, escaped duplicate keys, origin policy and explicit bridge capabilities', () => {
  assert.throws(() => readCatalog(String.raw`{"apps":{"blos":{},"bl\u006fs":{}}}`), /Duplicate/);
  for (const raw of [catalog(page, page), { version: 3, apps: [] }, { apps: {}, origins: [] },
    ...[{ id: 'UPPER' }, { hosting: 'adapter' }, { order: 1.2 }, { identityColor: 'blue' },
      { bridge: false }, { resources: ['typo'] }, { resources: ['nodes','nodes'] },
      { load: 'remote' }, { secret: 'blocked' }, { enabled: null }, { name: '' },
      ...['javascript:alert(1)', 'http://localhost:9000/', 'https://trusted.invalid.fake/',
        'https://user:pass@trusted.invalid/', 'https://trusted.invalid/?token=hidden', '//trusted.invalid'].map(url => ({ url }))]
      .map(patch => catalog({ ...page, ...patch }))]) assert.throws(() => resolve(raw));
  const local = { ...policy, development: true, origins: ['http://localhost:9000'] };
  assert.equal(get(resolveCatalog(catalog({ ...page, url: 'http://localhost:9000/' }), defaultApps, local), page.id).url,
    'http://localhost:9000/');
  assert.throws(() => resolveCatalog(native, defaultApps, { ...local, base: 'http://prod.invalid/' }));
  assert.equal(get(resolve(catalog({ ...page, resources: [], bridge: false })), page.id).bridge, false);
});

test('cold failure and invalid refresh keep safe state, latest response wins and deletion waits for activation', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', () => new Promise(resolve => requests.push(resolve)));
  const reader = catalogReader();
  const refresh = response => {
    const promise = reader.refresh();
    requests.shift()(response);
    return promise;
  };
  const cold = await refresh(new Response(null, { status: 500 }));
  assert.equal(cold.current, defaults);
  assert.match(cold.error, /500/);
  const late = reader.refresh();
  const release = requests.shift();
  const valid = (await refresh(Response.json(native))).current;
  release(Response.json({ apps: {} }));
  assert.equal(await late, undefined);
  assert.ok(get(valid, page.id));
  for (const response of [new Response('bad json'), Response.json(catalog(page, page)), new Response(null, { status: 403 })]) {
    const state = await refresh(response);
    assert.equal(state.current, valid);
    assert.ok(state.error);
  }
  const missing = await refresh(new Response(null, { status: 404 }));
  assert.equal(missing.current, valid);
  assert.equal(missing.pending, defaults);
  reader.accept(missing.pending);
  assert.equal((await refresh(new Response(null, { status: 404 }))).current, defaults);
});

test('manager edits are immutable, validation and export round trip without deployment', async () => {
  const file = await readFile('public/scope-apps.json', 'utf8');
  const draft = resolve(editEntry(defaults.catalog, page.id, page));
  assert.equal(get(defaults, page.id), undefined);
  assert.deepEqual(changes(defaults, draft)[0].actions, ['Add']);
  assert.equal(resolve(readCatalog(exportCatalog(draft))).revision, draft.revision);
  assert.equal(resolve(editEntry(draft.catalog, page.id)).revision, defaults.revision);
  const replacement = resolve(await sample('replace-blos'));
  const change = changes(draft, replacement).find(c => c.id === 'blos');
  assert.equal(change.disruptive, true);
  assert.ok(change.resources.includes('groups'));
  assert.ok(changes(replacement, draft).some(c => c.actions.includes('Restore bundled')));
  assert.equal(await readFile('public/scope-apps.json', 'utf8'), file);
  const { ApplicationManager } = await load('shell/ApplicationManager.tsx');
  const { ShellProvider } = await load('shell/ShellContext.tsx');
  const html = renderToStaticMarkup(h(ShellProvider, null, h(ApplicationManager, {
    registration: { current: draft, pending: replacement, affected: ['blos'], error: '' },
  })));
  for (const text of ['Application Manager', 'Deployment is read-only', 'Restore bundled', 'Export JSON',
    'Discard draft', 'Review', 'aria-labelledby="manager-title"', 'aria-label="Order blos"']) {
    assert.ok(html.toLowerCase().includes(text.toLowerCase()), text);
  }
});

test('pending writes, dirty checkpoints, inaccessible views and detached editors block affected swaps only', () => {
  const states = { blos: { dirty: true }, calibration: { busy: true }, inactive: { state: null } };
  const blocked = ids => blockedChanges(ids, new Set(['display']), id => {
    if (id === 'broken') throw new Error();
    return states[id];
  });
  assert.deepEqual(blocked(['blos','display','calibration','inactive','broken']), ['blos','display','calibration','broken']);
  states.blos.dirty = false;
  assert.deepEqual(blocked(['blos']), []);
});

test('network ownership is shared and live routing cannot silently fall back to mock', async t => {
  const routes = createProfiles('mock', '/api', 'system,network,app:planner');
  for (const path of ['/nodes','/network/connectivity','/blos/groups','/blos/nodes/one/group']) {
    assert.equal(owner(path), 'network');
    assert.equal(routes.profile(owner(path)).base, '/scope-live');
  }
  assert.equal(routes.profile('sensors').mode, 'mock');
  assert.equal(routes.profile('app:planner').mode, 'live');
  assert.notEqual(routes.profile('sensors').key, routes.profile('network').key);
  assert.throws(() => createProfiles('mock', '/api', 'nodes'));
  assert.equal(createProfiles('live', '/api').profile('sensors').mode, 'live');
  const server = await createServer({ mode: 'mixed', configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
  t.after(() => server.close());
  const { api } = await server.ssrLoadModule('/src/api/client.ts');
  const urls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    urls.push(url);
    return url.startsWith('/scope-live') ? new Response(null, { status: 503 }) : Response.json([]);
  });
  await assert.rejects(api.get('/system/status'), /503/);
  await assert.rejects(api.post('/system/status', {}), /read-only/);
  assert.deepEqual(await api.get('/nodes'), []);
  assert.deepEqual(urls, ['/scope-live/system/status', '/api/nodes']);
});

test('a returning window cannot restore an old implementation or a removed application', async () => {
  const { matchesImplementation } = await load('shell/useDetachedApps.ts');
  const previous = identity(get(defaults, 'blos'));
  const replaced = get(resolve(await sample('replace-blos')), 'blos');
  const current = identity(replaced);
  assert.equal(matchesImplementation(replaced, previous), false);
  assert.equal(matchesImplementation(undefined, current), false);
  assert.equal(matchesImplementation(get(defaults, 'blos'), current), false);
  assert.equal(matchesImplementation(replaced, current), true);
  assert.equal(matchesImplementation(replaced, undefined), false);
});

test('mixed Vite gateway serves independent loopback status and mock records, with no fallback', async t => {
  const { fixture } = await import('./profile-fixture.mjs');
  await new Promise(resolve => fixture.listen(0, '127.0.0.1', resolve));
  const previous = process.env.SCOPE_LIVE_TARGET;
  t.after(() => {
    fixture.close();
    if (previous === undefined) delete process.env.SCOPE_LIVE_TARGET;
    else process.env.SCOPE_LIVE_TARGET = previous;
  });
  process.env.SCOPE_LIVE_TARGET = 'http://127.0.0.1:' + fixture.address().port;
  const server = await createServer({
    mode: 'mixed', logLevel: 'silent', optimizeDeps: { noDiscovery: true },
    server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null },
  });
  t.after(() => server.close());
  await server.listen();
  const url = 'http://127.0.0.1:' + server.httpServer.address().port;
  const status = () => fetch(url + '/scope-live/system/status');
  assert.equal((await (await status()).json()).environment, 'Loopback fixture');
  for (const path of ['/nodes', '/network/connectivity', '/blos/groups', '/calibration/sensors']) {
    const response = await fetch(url + '/api' + path);
    assert.equal(response.status, 200, path);
    assert.ok(await response.json());
  }
  assert.match(await (await fetch(url + '/integration/native-los.html')).text(), /data-id="native-los"/);
  await new Promise(resolve => fixture.close(resolve));
  assert.equal((await status()).ok, false);
});
