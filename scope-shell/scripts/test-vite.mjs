import { after } from 'node:test';
import { createServer } from 'vite';

// Transform the app's TSX with the existing toolchain, without opening a port.
export const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
