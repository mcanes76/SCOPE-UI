import assert from 'node:assert/strict';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { createElement as h } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { Element } from './test-dom.mjs';
import { openProject, project } from './template-project.mjs';

const variants = [
  ['local-view', 'react'],
  ['list-view', 'react', '--endpoint', '/records'],
  ['local-module', 'adapter'],
  ['list-module', 'adapter', '--endpoint', '/records'],
  ['new-page', 'embedded'],
  ['legacy-page', 'embedded', '--url', 'https://legacy.invalid/'],
  ['managed-page', 'embedded', '--url', 'https://managed.invalid/', '--bridge'],
];

test('generated applications share one shell project', async t => {
  const { root, node, generate, interactive } = await project(t);
  for (const file of ['index.html', 'standalone.html', 'package.json', 'vite.config.ts',
    'scripts/check-boundaries.mjs', 'scripts/mockApiPlugin.ts', 'public/scope-bridge.js', 'public/scope-apps.json']) {
    await cp(file, join(root, file));
  }
  for (const [id, hosting, ...args] of variants) await generate(id, '--hosting', hosting, ...args);

  await t.test('switching hosts cannot overwrite a registration or leave public assets', async () => {
    const manifest = join(root, 'src/apps/local-view/manifest.ts');
    const before = await readFile(manifest);
    await assert.rejects(generate('local-view', '--hosting', 'embedded'), /already registered/);
    await assert.rejects(generate('new-page', '--hosting', 'adapter'), /already registered/);
    await interactive('Cancelled', 'cancelled', 'embedded', 'new', '', '', 'no');
    assert.deepEqual(await readFile(manifest), before);
    assert.deepEqual(await readdir(join(root, 'public/applications')), ['new-page']);
    assert.ok(!(await readdir(join(root, 'src/apps'))).includes('cancelled'));
  });

  const vite = await openProject(root);
  try {
    const load = path => vite.ssrLoadModule('/src/' + path);
    const { defaultApps, findBundledApp, loadRegisteredApps } = await load('apps/registry.ts');

    await t.test('all variants register once and deployment overrides leave standalone lookup intact', async t => {
      const expected = ['blos', 'calibration', 'display', ...variants.map(([id]) => id)];
      assert.deepEqual(defaultApps.map(app => app.id).sort(), expected.sort());
      for (const [id, hosting] of variants) {
        const app = findBundledApp(id);
        assert.equal(app.hosting ?? 'react', hosting);
        if (hosting === 'react') {
          assert.equal(typeof (await app.load()).default, 'function');
          assert.equal(typeof (await app.loadMonitor()).default, 'function');
        } else if (hosting === 'adapter') {
          assert.equal(typeof (await app.loadAdapter()).default, 'function');
        } else {
          assert.equal(app.bridge, id !== 'legacy-page');
        }
      }
      const apps = { 'new-page': { order: -1 }, 'local-module': { enabled: false } };
      t.mock.method(globalThis, 'fetch', async () => Response.json({ apps }));
      const enabled = await loadRegisteredApps(new AbortController().signal);
      assert.equal(enabled[0].id, 'new-page');
      assert.ok(!enabled.some(app => app.id === 'local-module'));
      assert.equal(findBundledApp('local-module').hosting, 'adapter');
    });

    await t.test('shell dispatch restores the active React view and retains hidden external hosts', async () => {
      const { ShellProvider } = await load('shell/ShellContext.tsx');
      const { AppHost } = await load('shell/AppHost.tsx');
      const apps = ['local-view', 'local-module', 'new-page'].map(findBundledApp);
      const popOut = {
        windows: new Map(), returnedViews: new Map([['local-view', { count: 12 }]]),
        registerView: () => () => {},
      };
      const errors = [];
      const stream = await renderToReadableStream(h(ShellProvider, null,
        h(AppHost, { apps, popOut, activeId: 'local-view' })), { onError: error => errors.push(error) });
      await stream.allReady;
      const markup = (await new Response(stream).text()).replaceAll('<!-- -->', '');
      assert.deepEqual(errors, []);
      assert.match(markup, /Actions completed: 12/);
      assert.match(markup, /Loading Local Module/);
      assert.match(markup, /Loading New Page/);
      assert.equal(markup.match(/<section [^>]*class="app-host"[^>]*hidden/g)?.length, 2);
    });

    await t.test('the adapter host captures, disposes and restores a generated workspace', { timeout: 5000 }, async () => {
      const { mountAdapter } = await load('shell/adapterHost.ts');
      const app = findBundledApp('local-module');
      const doc = new EventTarget();
      doc.createElement = () => new Element(doc);
      async function open(initialState) {
        const container = doc.createElement();
        const ready = Promise.withResolvers();
        let capture;
        const session = mountAdapter(container, {
          app, active: () => true, fail: ready.reject,
          shell: { setStatus() {}, logEvent() {} },
          loading(value) { if (!value) ready.resolve(); },
          viewTransfer: { initialState, register(fn) { capture = fn; return () => { capture = undefined; }; } },
        });
        await ready.promise;
        const [root] = container.children;
        const [, actions] = root.children[0].children[0].children;
        const [total, run] = actions.children;
        return { ...session, total, run, snapshot: () => capture?.() };
      }
      const shell = await open();
      shell.run.dispatchEvent(new Event('click'));
      const outgoing = shell.snapshot();
      assert.deepEqual(outgoing, { state: { count: 1 }, busy: false });
      shell.dispose();
      assert.equal(shell.snapshot(), undefined);
      const detached = await open(structuredClone(outgoing.state));
      assert.equal(detached.total.textContent, 'Actions completed: 1');
      detached.run.dispatchEvent(new Event('click'));
      const returned = detached.snapshot();
      detached.dispose();
      const restored = await open(structuredClone(returned.state));
      assert.equal(restored.total.textContent, 'Actions completed: 2');
      restored.dispose();
    });

    await t.test('generated page and real host bridge exchange checkpoints, events and confirmations',
      { timeout: 5000 }, async t => {
        const { connectFrame, embeddedUrl, protocol } = await load('shell/embeddedBridge.ts');
        const app = findBundledApp('new-page');
        const base = 'https://shell.invalid/scope/';
        const page = embeddedUrl(app.url, base);
        assert.equal(page.pathname, '/scope/applications/new-page/index.html');
        const file = join(root, 'public', app.url);
        const html = await readFile(file, 'utf8');
        const appId = html.match(/data-app-id="([^"]+)"/)[1];
        const fields = Object.fromEntries(['run', 'reset', 'count', 'message', 'connection'].map(id => [id, {}]));
        const parent = { postMessage: t.mock.fn() };
        const child = Object.assign(new EventTarget(), { parent, location: page });
        globalThis.window = child;
        globalThis.document = {
          body: {}, readyState: 'complete', documentElement: { dataset: { appId } },
          getElementById: id => fields[id],
        };
        t.after(() => {
          child.dispatchEvent(new Event('pagehide'));
          delete globalThis.window;
          delete globalThis.document;
        });

        await import(new URL('./main.js', pathToFileURL(file)).href);
        assert.deepEqual(parent.postMessage.mock.calls[0].arguments,
          [{ protocol, appId: app.id, type: 'APP_CONNECT' }, page.origin]);
        const reports = [], events = [], snapshots = [];
        const initialized = Promise.withResolvers();
        const completed = Promise.withResolvers();
        let capture;
        const target = {
          postMessage(data, origin, ports) {
            assert.equal(origin, page.origin);
            child.dispatchEvent(Object.assign(new Event('message'), { data, origin, ports, source: parent }));
          },
        };
        const bridge = connectFrame(target, page.origin, {
          app, active: true, ready() {}, fail: initialized.reject,
          shell: {
            setStatus: status => reports.push(status),
            logEvent(text) {
              events.push(text);
            },
            async confirm({ title }) {
              assert.equal(title, 'New Page / Reset count');
              assert.equal(capture().busy, true);
              return true;
            },
          },
          transfer: {
            initialState: { count: 8 },
            register(fn) { capture = fn; return () => { capture = undefined; }; },
            onChange() {
              const { state, busy } = capture();
              snapshots.push([state.count, busy]);
              if (state.count === 8) initialized.resolve();
              if (state.count === 0) completed.resolve();
            },
          },
        });
        try {
          await initialized.promise;
          assert.equal(reports.at(-1).summary, 'Workspace ready');
          fields.run.onclick();
          await fields.reset.onclick();
          await completed.promise;
          assert.deepEqual(events, ['Sample action completed', 'Action count reset']);
          assert.deepEqual(snapshots, [[8, false], [9, false], [9, true], [0, false]]);
        } finally {
          bridge.close();
        }
        assert.equal(capture, undefined);
      });

    await t.test('both REST variants use the same mock service and recover from malformed data', { timeout: 5000 }, async t => {
      const { handleMockRequest } = await load('api/mock/server.ts');
      const { readRecordCount } = await load('apps/list-view/health.ts');
      const { default: mount } = await findBundledApp('list-module').loadAdapter();
      const dir = join(root, 'mock-api');
      await mkdir(dir);
      const file = join(dir, 'records.json');
      await writeFile(file, '{}');
      const requests = [];
      t.mock.method(globalThis, 'fetch', async (url, options) => {
        const method = options.method ?? 'GET';
        requests.push([method, url]);
        const { status, body } = await handleMockRequest({ method, path: '/records' }, dir);
        return Response.json(body, { status });
      });
      const lifetime = new AbortController();
      const { signal } = lifetime;
      await assert.rejects(readRecordCount(signal), /JSON array/);
      const doc = { createElement: () => new Element(doc) };
      const { API_BASE_URL } = await load('api/client.ts');
      let report = Promise.withResolvers();
      const view = mount(doc.createElement(), {
        signal, active: true, apiBaseUrl: API_BASE_URL, setState() {},
        setStatus(status) { if (status.level !== 'initializing') report.resolve(status); },
      });
      try {
        assert.equal((await report.promise).level, 'unavailable');
        await writeFile(file, '[{},{}]');
        assert.equal(await readRecordCount(signal), 2);
        report = Promise.withResolvers();
        view.onDataChanged();
        assert.equal((await report.promise).summary, '2 records');
        assert.deepEqual(requests, Array(4).fill(['GET', API_BASE_URL + '/records']));
        assert.equal(await readFile(file, 'utf8'), '[{},{}]');
      } finally {
        lifetime.abort();
        view.dispose();
      }
    });
  } finally {
    await vite.close();
  }

  await t.test('generated sources pass TypeScript and import boundary checks', async () => {
    await node('../node_modules/typescript/bin/tsc', '--noEmit', '-p', 'tsconfig.json');
    await node('scripts/check-boundaries.mjs');
  });

  await t.test('production build ships both entries, generated chunks, static page and bridge under a deployment base', async () => {
    await node('../node_modules/vite/bin/vite.js', 'build', '--base', '/scope/', '--manifest');
    const dist = join(root, 'dist');
    const read = file => readFile(join(dist, file), 'utf8');
    const manifest = JSON.parse(await read('.vite/manifest.json'));
    for (const entry of ['index.html', 'standalone.html']) {
      assert.ok(manifest[entry].isEntry);
      assert.ok((await read(entry)).includes('/scope/' + manifest[entry].file));
    }
    for (const [id, hosting] of variants) {
      if (hosting === 'embedded') continue;
      const files = hosting === 'react' ? ['App.tsx', 'health.ts'] : ['mount.js'];
      for (const file of files) {
        const key = 'src/apps/' + id + '/' + file;
        assert.ok(manifest[key]?.isDynamicEntry, key);
        assert.ok((await read(manifest[key].file)).length > 0);
      }
    }
    const page = 'applications/new-page/';
    assert.deepEqual(await readdir(join(dist, 'applications')), ['new-page']);
    for (const file of ['scope-bridge.js', page + 'index.html', page + 'app.css', page + 'app.js', page + 'main.js']) {
      assert.equal(await read(file), await readFile(join(root, 'public', file), 'utf8'));
    }
    assert.match(await read(page + 'main.js'), /\.\.\/\.\.\/scope-bridge\.js/);
    assert.ok(!Object.keys(manifest).some(key => /^src\/(examples|templates)\//.test(key)));
  });
});
