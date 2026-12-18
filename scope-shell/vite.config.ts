import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { mockApi } from './scripts/mockApiPlugin.ts';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const live = env.VITE_API_MODE === 'live';
  const apiPrefix = (env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

  const mixed = !!env.VITE_SCOPE_LIVE_SERVICES?.trim();
  if (mixed && (live || apiPrefix !== '/api' || !env.SCOPE_LIVE_TARGET)) {
    throw new Error('Mixed mode needs a mock /api and SCOPE_LIVE_TARGET.');
  }
  return {
    plugins: [
      react(),
      // Mock mode: the dev server answers /api from the JSON files in mock-api/.
      ...(live ? [] : [mockApi({ prefix: apiPrefix, dataDir: 'mock-api' })]),
    ],
    build: {
      rolldownOptions: {
        input: {
          shell: fileURLToPath(new URL('./index.html', import.meta.url)),
          standalone: fileURLToPath(new URL('./standalone.html', import.meta.url)),
        },
      },
    },
    server: {
      port: 5173,
      // Defer disruptive catalog changes to the in-app review flow.
      watch: { ignored: ['**/public/scope-apps.json'] },
      // Live mode: forward /api to the real REST service so the browser sees
      // same-origin requests. Set VITE_API_PROXY_TARGET in .env.live.
      proxy: mixed ? {
        '/scope-live/': {
          target: env.SCOPE_LIVE_TARGET, changeOrigin: true,
          rewrite: (path: string) => path.slice('/scope-live'.length),
          bypass(req) { if (req.method !== 'GET') return false; },
        },
      } : live && env.VITE_API_PROXY_TARGET
        ? { [apiPrefix]: { target: env.VITE_API_PROXY_TARGET, changeOrigin: true } }
        : undefined,
    },
  };
});
