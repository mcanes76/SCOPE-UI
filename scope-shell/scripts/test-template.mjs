import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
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

test('invalid settings and unavailable hosts cannot fall back to a React template', () => {
  const resolve = options => resolveConfig({ id: 'mission-board', ...options });
  for (const hosting of ['adapter', 'embedded']) {
    assert.throws(() => resolve({ hosting }), /not available yet/);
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
