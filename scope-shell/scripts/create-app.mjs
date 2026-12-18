import { join } from 'node:path';
import { createServer } from 'vite';
import { generateApp } from '../src/templates/common/generate.mjs';

async function createApp(id, name, ...extra) {
  if (!id || extra.length) throw new Error('Usage: npm run create:app -- <id> ["Display name"]');

  // Include the example catalog so development-only IDs stay reserved.
  const vite = await createServer({
    root: join(import.meta.dirname, '..'), mode: 'examples', configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { findBundledApp } = await vite.ssrLoadModule('/src/apps/registry.ts');
    await generateApp({ id, name }, findBundledApp);
  } finally {
    await vite.close();
  }
  console.log('Created src/apps/' + id + '. Run npm run dev and open /apps/' + id);
  console.log('Standalone: /standalone.html?app=' + id);
}

try {
  await createApp(...process.argv.slice(2));
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'Refusing to overwrite ' + error.path : error.message);
  process.exitCode = 1;
}
