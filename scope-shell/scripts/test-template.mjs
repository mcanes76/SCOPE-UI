import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import { Element } from './test-dom.mjs';
import { promisify } from 'node:util';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { resolveConfig } from '../src/templates/common/config.mjs';

test('shared configuration derives a name and preserves the React defaults', () => {
  const config = resolveConfig({ id: 'mission-board' });
  assert.equal(config.hosting, 'react');
  assert.deepEqual(config.identity, {
    id: 'mission-board', name: 'Mission Board', order: 40, identityColor: '#49E2CD',
  });
});

test('invalid settings and unknown hosts cannot fall back to a React template', () => {
  const resolve = options => resolveConfig({ id: 'mission-board', ...options });
  assert.throws(() => resolve({ url: '/index.html' }), /require embedded/);
  assert.throws(() => resolve({ hosting: 'embedded', endpoint: '/items' }), /API path/);
  for (const url of ['', 'javascript:alert(1)', 'data:text/html,test', 'https://user:pass@host/', '//host/page']) {
    assert.throws(() => resolve({ hosting: 'embedded', url }), /without credentials/);
  }
  assert.throws(() => resolve({ hosting: '../react' }), /Unknown hosting/);
  assert.throws(() => resolve({ id: 'con' }), /portable folder/);
  assert.throws(() => resolve({ name: '  ' }), /nonempty/);
  assert.throws(() => resolve({ order: 1.5 }), /integer/);
  assert.throws(() => resolve({ identityColor: 'blue' }), /hex color/);
});

function openProject(root) {
  return createServer({
    root, configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
}

async function project(t) {
  // Keep the fixture beside src so it can use the installed packages without entering the catalog.
  const root = await mkdtemp(join(import.meta.dirname, '..', '.template-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp('src', join(root, 'src'), { recursive: true });
  await cp('tsconfig.json', join(root, 'tsconfig.json'));
  await cp('scripts/create-app.mjs', join(root, 'scripts/create-app.mjs'));
  await cp('scripts/prompt-app.mjs', join(root, 'scripts/prompt-app.mjs'));
  const generate = (...args) => promisify(execFile)(process.execPath, ['scripts/create-app.mjs', ...args], { cwd: root });
  function interactive(...answers) {
    const result = generate();
    result.child.stdin.end(answers.join('\n') + '\n');
    return result;
  }
  return { root, apps: join(root, 'src/apps'), generate, interactive };
}

test('interactive generator derives defaults and waits for explicit approval', async t => {
  const { apps, interactive } = await project(t);
  const initial = await readdir(apps);
  for (const answers of [['/cancel'], ['Mission Board'], ['Mission Board', '', '', '', '', '', '']]) {
    const { stdout } = await interactive(...answers);
    assert.match(stdout, /Cancelled. No files created/);
    assert.deepEqual(await readdir(apps), initial);
  }
  const { stdout } = await interactive('Mission Board', '', '', '', '', '', 'yes');
  assert.match(stdout, /Mission Board \(React\)/);
  assert.match(stdout, /standalone.html\?app=mission-board/);
  const manifest = await readFile(join(apps, 'mission-board/manifest.ts'), 'utf8');
  assert.match(manifest, /id: "mission-board"/);
  assert.match(manifest, /identityColor: "#49E2CD"/);
  assert.match(manifest, /order: 40,/);
  assert.match(stdout, /Local only/);
  const health = await readFile(join(apps, 'mission-board/health.ts'), 'utf8');
  assert.doesNotMatch(health, /api\/|fetch\(/);
});

test('interactive generator retries invalid answers and applies custom settings', async t => {
  const { root, apps, interactive } = await project(t);
  await mkdir(join(apps, 'reserved'));
  const { stdout } = await interactive(
    '', 'Team "A"', '../bad', 'session-notes', 'reserved', 'team-workspace',
    'unknown', 'react', 'https://invalid.example', '/reports/daily', 'red', '#aabbcc', '1.5', '0', 'maybe', 'Y',
  );
  for (const message of ['display name', 'portable folder', 'already registered', 'Folder already exists',
    'listed hosting model', 'API path', 'hex color', 'whole number', 'yes or no']) {
    assert.ok(stdout.includes(message), message);
  }
  const manifest = await readFile(join(apps, 'team-workspace/manifest.ts'), 'utf8');
  assert.ok(manifest.includes(JSON.stringify('Team "A"')));
  assert.match(manifest, /order: 0,/);
  assert.match(manifest, /identityColor: "#aabbcc"/);
  assert.deepEqual(await readdir(join(apps, 'reserved')), []);
  const health = await readFile(join(apps, 'team-workspace/health.ts'), 'utf8');
  assert.ok(health.includes('const endpoint = "/reports/daily";'));
  assert.doesNotMatch(health, /\/items|useNodes/);
  const vite = await openProject(root);
  try {
    const { readRecordCount } = await vite.ssrLoadModule('/src/apps/team-workspace/health.ts');
    const responses = [[], [{ key: 'a' }, { key: 'b' }], { unexpected: true }];
    const signal = new AbortController().signal;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      assert.ok(url.endsWith('/reports/daily'));
      assert.equal(options.method, 'GET');
      assert.equal(options.signal, signal);
      return Response.json(responses.shift());
    });
    assert.equal(await readRecordCount(signal), 0);
    assert.equal(await readRecordCount(signal), 2);
    await assert.rejects(readRecordCount(signal), /Expected a JSON array/);
  } finally {
    await vite.close();
  }
});

test('create:app generates a discoverable React app without overwriting an existing folder or ID', async t => {
  const { root, apps, generate } = await project(t);
  await mkdir(join(apps, 'reserved'));
  await assert.rejects(generate('../escape'), /portable folder name/);
  await assert.rejects(generate('reserved'), /Refusing to overwrite/);
  await assert.rejects(generate('session-notes'), /already registered/);

  const name = 'Team "A" & $&';
  await generate('team-board', name);
  const file = join(apps, 'team-board/manifest.ts');
  const before = await readFile(file, 'utf8');
  await assert.rejects(generate('team-board', 'Replacement'), /already registered/);
  assert.equal(await readFile(file, 'utf8'), before);

  const { generateApp } = await import(pathToFileURL(join(root, 'src/templates/common/generate.mjs')).href);
  await generateApp({
    id: 'custom-board', hosting: 'react', order: 0, identityColor: '#aa44DD',
  }, () => false);
  assert.doesNotMatch(before, /app-identity|app-template|templates\//);

  const vite = await openProject(root);
  try {
    const { findBundledApp } = await vite.ssrLoadModule('/src/apps/registry.ts');
    assert.equal(findBundledApp('app-template'), undefined);
    const custom = findBundledApp('custom-board');
    assert.equal(custom.name, 'Custom Board');
    assert.equal(custom.order, 0);
    assert.equal(custom.identityColor, '#aa44DD');
    const app = findBundledApp('team-board');
    assert.equal(app.name, name);
    assert.equal(typeof app.icon, 'function');
    assert.equal(typeof (await app.loadMonitor()).default, 'function');
    const { default: App } = await app.load();
    const render = initialState => renderToStaticMarkup(createElement(App, {
      shell: {}, viewTransfer: { initialState },
    }));
    const restored = render({ count: 7 });
    assert.match(restored, /Local workspace/);
    assert.match(restored, /Actions completed: 7/);
    assert.match(restored, /Run sample action/);
    assert.doesNotMatch(restored, /nodes|Refresh/i);
    for (const state of [undefined, { count: -1 }, { count: '5' }, { count: 1.5 }]) {
      assert.match(render(state), /Actions completed: 0/);
    }
  } finally {
    await vite.close();
  }
});

test('generated DOM apps restore local actions, confirm reset and clean up without React', async t => {
  const { root, apps, interactive } = await project(t);
  const { stdout } = await interactive('Local Desk', '', '2', '', '', '', 'yes');
  assert.match(stdout, /Local Desk \(DOM adapter\)/);
  assert.deepEqual((await readdir(join(apps, 'local-desk'))).sort(), ['health.js', 'manifest.ts', 'mount.js']);
  const vite = await openProject(root);
  t.after(() => vite.close());
  const { findBundledApp } = await vite.ssrLoadModule('/src/apps/registry.ts');
  assert.equal(findBundledApp('adapter-template'), undefined);
  const app = findBundledApp('local-desk');
  assert.equal(app.hosting, 'adapter');
  const { default: mount } = await app.loadAdapter();
  const doc = { createElement: () => new Element(doc) };
  const container = doc.createElement();
  const lifetime = new AbortController();
  const events = [];
  let saved, approved = false;
  const view = mount(container, {
    signal: lifetime.signal, initialState: { count: 2 },
    setState: (state, busy) => { saved = { ...state, busy }; },
    logEvent: message => events.push(message),
    confirm: async () => approved,
    setStatus: status => assert.equal(status.level, 'ready'),
  });
  const [workspace] = container.children;
  const [, actions] = workspace.children[0].children;
  const [total, run, reset] = actions.children;
  assert.equal(total.textContent, 'Actions completed: 2');
  run.dispatchEvent(new Event('click'));
  assert.deepEqual(saved, { count: 3, busy: false });
  reset.dispatchEvent(new Event('click'));
  assert.ok(saved.busy && run.disabled);
  await tick();
  assert.deepEqual(saved, { count: 3, busy: false });
  approved = true;
  reset.dispatchEvent(new Event('click'));
  await tick();
  assert.deepEqual(saved, { count: 0, busy: false });
  lifetime.abort();
  view.dispose();
  run.dispatchEvent(new Event('click'));
  assert.ok(workspace.removed);
  assert.deepEqual(events, ['Sample action completed', 'Action count reset']);
});

test('direct adapter command configures GET, retry, deferred refresh and cancellation', async t => {
  const { root, generate } = await project(t);
  await assert.rejects(generate('unsafe', '--hosting', 'adapter', '--endpoint', '/../outside'), /API path/);
  await generate('service-desk', '--hosting', 'adapter', '--endpoint', '/reports/daily');
  const vite = await openProject(root);
  t.after(() => vite.close());
  const { findBundledApp } = await vite.ssrLoadModule('/src/apps/registry.ts');
  const { default: mount } = await findBundledApp('service-desk').loadAdapter();
  const doc = { createElement: () => new Element(doc) };
  const container = doc.createElement();
  const lifetime = new AbortController();
  const calls = [], statuses = [];
  let finish;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    if (calls.length === 1) return Response.json({ invalid: true });
    if (calls.length === 2) return Response.json([{}, {}]);
    return new Promise(resolve => { finish = resolve; });
  });
  const view = mount(container, {
    active: false, signal: lifetime.signal, apiBaseUrl: '/test-api',
    setStatus: status => statuses.push(status), setState() {},
  });
  await tick();
  assert.equal(calls[0].url, '/test-api/reports/daily');
  assert.equal(calls[0].options.signal, lifetime.signal);
  assert.equal(statuses.at(-1).level, 'unavailable');
  const [, refresh] = container.children[0].children[0].children[0].children;
  assert.equal(refresh.textContent, 'Retry');
  view.onActiveChange(true);
  refresh.dispatchEvent(new Event('click'));
  await tick();
  assert.equal(statuses.at(-1).summary, '2 records');
  view.onActiveChange(false);
  view.onDataChanged();
  view.onDataChanged();
  assert.equal(calls.length, 2);
  view.onActiveChange(true);
  assert.equal(calls.length, 3);
  lifetime.abort();
  view.dispose();
  finish(Response.json([]));
  await tick();
  assert.equal(statuses.at(-1).summary, '2 records');
});

test('existing embedded pages only register a URL and require explicit bridge opt-in', async t => {
  const { root, apps, generate, interactive } = await project(t);
  await generate('legacy', '--hosting', 'embedded', '--url', 'tools/reports/index.html');
  const url = 'https://reports.example.org/tool?layout=compact';
  const { stdout } = await interactive('Reports', 'reports', '3', 'existing', 'file:///test', url, 'yes', '', '', 'yes');
  assert.match(stdout, /without credentials/);
  assert.doesNotMatch(stdout, /REST list path/);
  assert.deepEqual(await readdir(join(apps, 'reports')), ['manifest.ts']);
  assert.ok(!(await readdir(root)).includes('public'));
  const vite = await openProject(root);
  t.after(() => vite.close());
  const { findBundledApp } = await vite.ssrLoadModule('/src/apps/registry.ts');
  assert.equal(findBundledApp('legacy').bridge, false);
  assert.equal(findBundledApp('legacy').url, 'tools/reports/index.html');
  assert.equal(findBundledApp('reports').hosting, 'embedded');
  assert.equal(findBundledApp('reports').url, url);
  assert.equal(findBundledApp('reports').bridge, true);
  assert.equal(findBundledApp('embedded-template'), undefined);
});

test('new page protects existing assets and runs directly or over the SCOPE bridge', { timeout: 15000 }, async t => {
  const { root, apps, generate, interactive } = await project(t);
  const pages = join(root, 'public/applications');
  await mkdir(join(pages, 'reserved'), { recursive: true });
  await assert.rejects(generate('reserved', '--hosting', 'embedded'), /Refusing to overwrite/);
  assert.ok(!(await readdir(apps)).includes('reserved'));
  assert.deepEqual(await readdir(join(pages, 'reserved')), []);
  await cp('public/scope-bridge.js', join(root, 'public/scope-bridge.js'));
  await interactive('A & B </title><script>', 'desk', 'embedded', 'new', '', '', 'yes');
  const directory = join(pages, 'desk');
  assert.deepEqual((await readdir(directory)).sort(), ['app.css', 'app.js', 'index.html', 'main.js']);
  const html = await readFile(join(directory, 'index.html'), 'utf8');
  assert.ok(html.includes('A &amp; B &lt;/title&gt;&lt;script&gt;'));
  assert.ok(html.includes('data-app-id="desk"'));
  const manifest = await readFile(join(apps, 'desk/manifest.ts'), 'utf8');
  assert.ok(manifest.includes('url: "applications/desk/index.html"'));
  assert.ok(manifest.includes('bridge: true'));

  const elements = Object.fromEntries(['run', 'reset', 'count', 'message', 'connection'].map(id => [id, {}]));
  const origin = 'https://shell.invalid';
  const parent = { postMessage: t.mock.fn() };
  globalThis.document = {
    readyState: 'complete', documentElement: { dataset: { appId: 'desk' } }, body: {},
    getElementById: id => elements[id],
  };
  globalThis.window = Object.assign(new EventTarget(), { location: { origin }, confirm: () => true });
  t.after(() => {
    window.dispatchEvent(new Event('pagehide'));
    delete globalThis.window;
    delete globalThis.document;
  });
  const entry = pathToFileURL(join(directory, 'main.js')).href;
  window.parent = window;
  await import(entry + '?direct');
  elements.run.onclick();
  assert.equal(elements.count.textContent, '1');
  await elements.reset.onclick();
  assert.equal(elements.count.textContent, '0');

  window.parent = parent;
  await import(entry + '?embedded');
  const identity = { protocol: 'scope-embed-v1', appId: 'desk' };
  assert.deepEqual(parent.postMessage.mock.calls[0].arguments, [{ ...identity, type: 'APP_CONNECT' }, origin]);
  const { port1, port2 } = new MessageChannel();
  t.after(() => port1.close());
  const receive = () => new Promise(resolve => port1.once('message', resolve));
  window.dispatchEvent(Object.assign(new Event('message'), {
    origin, source: parent, ports: [port2],
    data: { ...identity, type: 'APP_INIT', active: true, state: { count: 5 } },
  }));
  assert.equal((await receive()).type, 'APP_READY');
  assert.equal((await receive()).status.level, 'ready');
  assert.equal((await receive()).state.count, 5);
  elements.run.onclick();
  assert.equal((await receive()).state.count, 6);
  assert.equal((await receive()).type, 'APP_EVENT');
  const reset = elements.reset.onclick();
  assert.equal((await receive()).busy, true);
  const { requestId } = await receive();
  port1.postMessage({ ...identity, type: 'APP_CONFIRM_RESULT', requestId, confirmed: false });
  await reset;
  assert.deepEqual(await receive(), { ...identity, type: 'APP_STATE', state: { count: 6 }, busy: false });
});
