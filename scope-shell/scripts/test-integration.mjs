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
