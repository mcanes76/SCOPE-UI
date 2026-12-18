import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { join } from 'node:path';
import { createServer } from 'vite';
import { generateApp } from '../src/templates/common/generate.mjs';
import { promptApp } from './prompt-app.mjs';

const root = join(import.meta.dirname, '..');
const usage = [
  'Interactive: npm run create:app',
  'Direct: npm run create:app -- <id> ["Display name"] [--hosting react|adapter] [--endpoint /items]',
  'Embedded: npm run create:app -- <id> ["Display name"] --hosting embedded [--url <URL> [--bridge]]',
].join('\n');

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
  const { positionals, values } = parseArgs({
    args, allowPositionals: true,
    options: {
      hosting: { type: 'string' }, endpoint: { type: 'string' },
      url: { type: 'string' }, bridge: { type: 'boolean' },
    },
  });
  const [id, name] = positionals;
  if (positionals.length > 2 || (args.length && !id)) throw new Error(usage);

  const findBundledApp = await loadCatalog();
  const options = args.length ? { id, name, ...values } : await promptApp(id => {
    if (findBundledApp(id)) throw new Error('Application ID already registered: ' + id);
    if (existsSync(join(root, 'src/apps', id))) throw new Error('Folder already exists: src/apps/' + id);
  });
  if (!options) return console.log('\nCancelled. No files created.');

  const page = await generateApp(options, findBundledApp);
  console.log('Created src/apps/' + options.id + '. Run npm run dev and open /apps/' + options.id);
  if (page?.create) console.log('Independent page: /' + page.url);
  console.log('Standalone: /standalone.html?app=' + options.id);
}

try {
  await createApp(process.argv.slice(2));
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'Refusing to overwrite ' + error.path : error.message);
  process.exitCode = 1;
}
