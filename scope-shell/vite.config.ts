import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { mockApi } from './scripts/mockApiPlugin.ts';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const live = env.VITE_API_MODE === 'live';
  const apiPrefix = (env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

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
      // Live mode: forward /api to the real REST service so the browser sees
      // same-origin requests. Set VITE_API_PROXY_TARGET in .env.live.
      proxy: live && env.VITE_API_PROXY_TARGET
        ? { [apiPrefix]: { target: env.VITE_API_PROXY_TARGET, changeOrigin: true } }
        : undefined,
    },
  };
});
