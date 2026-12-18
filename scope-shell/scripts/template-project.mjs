import { execFile } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { createServer } from 'vite';

export function openProject(root) {
  return createServer({
    root, configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
}

export async function project(t) {
  // Keep the fixture beside src so it can use the installed packages without entering the catalog.
  const root = await mkdtemp(join(import.meta.dirname, '..', '.template-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  // Exclude developer-generated apps so following a README example cannot
  // occupy one of the test IDs. Keep the built-in apps and real registry.
  const builtins = new Set(['blos', 'calibration', 'display', 'registry.ts', 'catalog.ts']);
  await cp('src', join(root, 'src'), {
    recursive: true,
    filter: path => dirname(resolve(path)) !== resolve('src/apps') || builtins.has(basename(path)),
  });
  await cp('tsconfig.json', join(root, 'tsconfig.json'));
  await cp('scripts/create-app.mjs', join(root, 'scripts/create-app.mjs'));
  await cp('scripts/prompt-app.mjs', join(root, 'scripts/prompt-app.mjs'));
  const node = (...args) => promisify(execFile)(process.execPath, args, { cwd: root, windowsHide: true });
  const generate = (...args) => node('scripts/create-app.mjs', ...args);
  function interactive(...answers) {
    const result = generate();
    result.child.stdin.end(answers.join('\n') + '\n');
    return result;
  }
  return { root, node, apps: join(root, 'src/apps'), generate, interactive };
}
