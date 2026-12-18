import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

const root = join(import.meta.dirname, '..');

async function createApp(id, label, ...extra) {
  if (!id || extra.length) throw new Error('Usage: npm run create:app -- <id> ["Display name"]');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(id)) {
    throw new Error('Use a portable folder name with lowercase letters, digits and single hyphens between words.');
  }
  const name = label?.trim() ?? id.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
  if (!name) throw new Error('Provide a nonempty display name.');

  // Use the registry itself so IDs in differently named folders and example apps are reserved.
  const vite = await createServer({
    root, mode: 'examples', configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { findBundledApp } = await vite.ssrLoadModule('/src/apps/registry.ts');
    if (findBundledApp(id)) throw new Error('Application ID already registered: ' + id);
  } finally {
    await vite.close();
  }

  const source = join(root, 'src/templates/react');
  const target = join(root, 'src/apps', id);
  // Read everything first and write the manifest last so discovery sees a complete app.
  const files = [];
  for (const file of ['icon.tsx', 'health.ts', 'App.tsx', 'manifest.ts']) {
    let code = await readFile(join(source, file), 'utf8');
    if (file === 'manifest.ts') {
      code = code.replace("'app-template'", JSON.stringify(id)).replace("'App Template'", () => JSON.stringify(name));
    }
    files.push([file, code]);
  }
  await mkdir(target);
  for (const [file, code] of files) await writeFile(join(target, file), code, { flag: 'wx' });
  console.log('Created src/apps/' + id + '. Run npm run dev and open /apps/' + id);
  console.log('Standalone: /standalone.html?app=' + id);
}

try {
  await createApp(...process.argv.slice(2));
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'Refusing to overwrite ' + error.path : error.message);
  process.exitCode = 1;
}
