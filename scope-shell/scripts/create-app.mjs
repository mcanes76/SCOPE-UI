import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { generateApp } from '../src/templates/common/generate.mjs';
import { promptApp } from './prompt-app.mjs';

const root = join(import.meta.dirname, '..');
const usage = 'Interactive: npm run create:app\nDirect: npm run create:app -- <id> ["Display name"]';

async function loadCatalog() {
  // Include the example catalog so development-only IDs stay reserved.
  const vite = await createServer({
    root, mode: 'examples', configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { findBundledApp } = await vite.ssrLoadModule('/src/apps/registry.ts');
    return findBundledApp;
  } finally {
    await vite.close();
  }
}

async function createApp(args) {
  if (args.length === 1 && ['-h', '--help'].includes(args[0])) return console.log(usage);
  if (args.length > 2 || args[0] === '') throw new Error(usage);

  const findBundledApp = await loadCatalog();
  const options = args.length ? { id: args[0], name: args[1] } : await promptApp(id => {
    if (findBundledApp(id)) throw new Error('Application ID already registered: ' + id);
    if (existsSync(join(root, 'src/apps', id))) throw new Error('Folder already exists: src/apps/' + id);
  });
  if (!options) return console.log('\nCancelled. No files created.');

  await generateApp(options, findBundledApp);
  console.log('Created src/apps/' + options.id + '. Run npm run dev and open /apps/' + options.id);
  console.log('Standalone: /standalone.html?app=' + options.id);
}

try {
  await createApp(process.argv.slice(2));
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'Refusing to overwrite ' + error.path : error.message);
  process.exitCode = 1;
}
