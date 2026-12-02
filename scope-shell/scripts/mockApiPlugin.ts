/**
 * Vite plugin that serves the mock REST API from the dev server.
 *
 * The browser sends real HTTP requests to /api/... exactly as it will to the
 * live backend. This plugin answers them with src/api/mock/server.ts, which
 * reads and writes the JSON files in mock-api/. Route code is loaded through
 * Vite, so edits to mock routes apply without restarting the dev server.
 */
import type { IncomingMessage } from 'node:http';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

interface Options {
  /** URL prefix the API is served under. */
  prefix: string;
  /** Folder that holds the JSON data files. */
  dataDir: string;
}

type ServerModule = typeof import('../src/api/mock/server');

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolveBody, reject) => {
    let text = '';
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => { text += chunk; });
    req.on('end', () => {
      if (!text) return resolveBody(undefined);
      try { resolveBody(JSON.parse(text)); } catch { reject(new Error('Request body is not valid JSON.')); }
    });
    req.on('error', reject);
  });
}

export function mockApi({ prefix, dataDir }: Options): Plugin {
  const dir = resolve(dataDir);
  return {
    name: 'scope-mock-api',
    apply: 'serve',
    config: () => ({
      // Saving a data file should not reload the page.
      server: { watch: { ignored: [`${dir.replace(/\\/g, '/')}/**`] } },
    }),
    configureServer(server) {
      server.middlewares.use(prefix, (req, res) => {
        void (async () => {
          let status = 500;
          let body: unknown;
          try {
            const mod = (await server.ssrLoadModule('/src/api/mock/server.ts')) as ServerModule;
            ({ status, body } = await mod.handleMockRequest({ method: req.method ?? 'GET', path: req.url ?? '/', body: await readBody(req) }, dir));
          } catch (error) {
            status = 400;
            body = { message: error instanceof Error ? error.message : String(error) };
          }
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(body));
        })();
      });
      server.config.logger.info(`  Mock API: ${prefix} -> ${dir}`);
    },
  };
}
