import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createServer } from 'vite';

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

  const vite = await createServer({
    root, configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { findBundledApp } = await vite.ssrLoadModule('/src/apps/registry.ts');
    assert.equal(findBundledApp('app-template'), undefined);
    const app = findBundledApp('team-board');
    assert.equal(app.name, name);
    assert.equal(typeof app.icon, 'function');
    assert.equal(typeof (await app.loadMonitor()).default, 'function');
    assert.equal(typeof (await app.load()).default, 'function');
  } finally {
    await vite.close();
  }
});
