import { readFile } from 'node:fs/promises';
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
  'No rebuild: npm run create:app -- <id> ["Display name"] --catalog --url <URL> [--bridge]',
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
    const registry = await vite.ssrLoadModule('/src/apps/registry.ts');
    const path = join(root, 'public/scope-apps.json');
    const raw = existsSync(path) ? registry.readCatalog(await readFile(path, 'utf8')) : { apps: {} };
    const resolve = data => registry.resolveCatalog(data, registry.defaultApps);
    const { catalog } = resolve(raw);
    const findBundledApp = id => registry.findBundledApp(id) || catalog.apps.some(app => app.id === id);
    return { findBundledApp, resolve, catalog };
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
      catalog: { type: 'boolean' }, url: { type: 'string' }, bridge: { type: 'boolean' },
    },
  });
  const [id, name] = positionals;
  if (positionals.length > 2 || (args.length && !id)) throw new Error(usage);

  const { findBundledApp, resolve, catalog } = await loadCatalog();
  if (values.catalog) {
    if (!values.url || values.endpoint || (values.hosting && values.hosting !== 'embedded')) throw new Error(usage);
    if (findBundledApp(id) || existsSync(join(root, 'src/apps', id))) throw new Error('Choose an unused application ID.');
    const entry = { id, name: name ?? id, hosting: 'embedded', identityColor: '#49E2CD',
      order: 40, url: values.url, bridge: values.bridge ?? false, resources: [] };
    const next = resolve({ version: 1, apps: [...catalog.apps, entry] });
    console.log(JSON.stringify(next.catalog, null, 2));
    return;
  }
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
