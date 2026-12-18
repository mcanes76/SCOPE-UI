import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createServer } from 'vite';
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

test('create:app generates a discoverable React app without overwriting an existing folder or ID', async t => {
  // Keep the fixture beside src so it can use the installed packages without entering the catalog.
  const root = await mkdtemp(join(import.meta.dirname, '..', '.template-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp('src', join(root, 'src'), { recursive: true });
  await cp('scripts/create-app.mjs', join(root, 'scripts/create-app.mjs'));
  const generate = (...args) => promisify(execFile)(process.execPath, ['scripts/create-app.mjs', ...args], { cwd: root });
  const apps = join(root, 'src/apps');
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

  const vite = await createServer({
    root, configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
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
    assert.equal(typeof (await app.load()).default, 'function');
  } finally {
    await vite.close();
  }
});
