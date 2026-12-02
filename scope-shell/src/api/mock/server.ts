/**
 * Mock REST API. Runs inside the Vite dev server (Node), not in the browser:
 * scripts/mockApiPlugin.ts loads this module and sends every /api request here.
 *
 * - A GET with no matching route returns mock-api/<path>.json
 *   (GET /nodes -> mock-api/nodes.json).
 * - Writes and computed reads are handled by the routes each application
 *   exports from src/apps/<app>/mock/routes.ts (and shared endpoints in
 *   src/shared/mock/routes.ts). Their changes are saved to the
 *   JSON files on disk, so data persists across reloads and restarts.
 * - Requests are processed one at a time, so two writes never interleave.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import type { HttpMethod } from '../client';
import { ApiError } from '../errors';
import type { MockDb, MockRoute } from './types';

const routeModules = import.meta.glob<{ routes: MockRoute[] }>(['../../apps/*/mock/routes.ts', '../../shared/mock/routes.ts'], { eager: true });
const routes: MockRoute[] = Object.values(routeModules).flatMap((m) => m.routes);

export interface MockRequest {
  method: string;
  path: string;
  body: unknown;
}

export interface MockResponse {
  status: number;
  body: unknown;
}

function fileDb(dataDir: string): MockDb {
  const fileFor = (fixture: string) => {
    const file = resolve(dataDir, `${fixture}.json`);
    const rel = relative(dataDir, file);
    if (rel.startsWith('..') || resolve(rel) === rel) throw new ApiError(400, `Invalid resource path /${fixture}`);
    return file;
  };
  return {
    async read<T>(fixture: string): Promise<T> {
      try {
        return JSON.parse(await readFile(fileFor(fixture), 'utf8')) as T;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new ApiError(404, `No resource at /${fixture}`);
        throw error;
      }
    },
    async write<T>(fixture: string, value: T): Promise<void> {
      const file = fileFor(fixture);
      await mkdir(dirname(file), { recursive: true });
      // Write to a temp file and rename, so a crash never leaves half a file.
      const temp = `${file}.tmp`;
      await writeFile(temp, JSON.stringify(value, null, 2) + '\n', 'utf8');
      await rename(temp, file);
    },
  };
}

function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean);
  const b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

const latency = () => new Promise((r) => setTimeout(r, 120 + Math.random() * 180));

let queue: Promise<unknown> = Promise.resolve();

export function handleMockRequest(request: MockRequest, dataDir: string): Promise<MockResponse> {
  const run = async (): Promise<MockResponse> => {
    await latency();
    const db = fileDb(dataDir);
    const method = request.method.toUpperCase() as HttpMethod;
    const path = request.path.split('?')[0] || '/';
    try {
      for (const route of routes) {
        if (route.method !== method) continue;
        const params = match(route.path, path);
        if (params) return { status: 200, body: (await route.handle({ params, body: request.body, db })) ?? null };
      }
      if (method === 'GET') return { status: 200, body: await db.read(path.replace(/^\/+/, '')) };
      throw new ApiError(404, `No mock route for ${method} ${path}`);
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { message: error.message } };
      return { status: 500, body: { message: error instanceof Error ? error.message : String(error) } };
    }
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}
