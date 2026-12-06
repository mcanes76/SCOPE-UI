/**
 * REST client used by the shell and every application.
 *
 * Code calls `api.get('/nodes')`, `api.post('/blos/groups', body)` and so on.
 * Every call is a real HTTP request to VITE_API_BASE_URL (default /api).
 *
 * In "mock" mode the Vite dev server answers /api itself (scripts/mockApiPlugin.ts)
 * and saves changes to the JSON files in mock-api/. In "live" mode /api goes to
 * the real backend. The client code is the same either way.
 */
import { ApiError } from './errors';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export const API_MODE: 'mock' | 'live' = import.meta.env.VITE_API_MODE === 'live' ? 'live' : 'mock';
export const API_BASE_URL: string = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(/\/$/, '');

async function send<T>(method: HttpMethod, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(API_BASE_URL + path, {
    method,
    headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new ApiError(response.status, `${method} ${path} did not return JSON (${response.status}).`);
  }
  if (!response.ok) {
    const message = (data as { message?: string } | null)?.message ?? `${method} ${path} failed (${response.status})`;
    throw new ApiError(response.status, message);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => send<T>('GET', path, undefined, signal),
  post: <T>(path: string, body?: unknown) => send<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => send<T>('PUT', path, body),
  patch: <T>(path: string, body?: unknown) => send<T>('PATCH', path, body),
  delete: <T>(path: string) => send<T>('DELETE', path),
};
