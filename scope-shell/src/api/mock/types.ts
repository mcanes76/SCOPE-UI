import type { HttpMethod } from '../client';

/**
 * File-backed data store used by the mock API. Each "fixture" is a JSON file
 * in scope-shell/mock-api: read('blos/groups') reads mock-api/blos/groups.json,
 * and write('blos/groups', value) saves that file, the way a real backend
 * would persist to its database.
 */
export interface MockDb {
  read<T>(fixture: string): Promise<T>;
  write<T>(fixture: string, value: T): Promise<void>;
}

export interface MockContext {
  params: Record<string, string>;
  body: unknown;
  db: MockDb;
}

export interface MockRoute {
  method: HttpMethod;
  /** Express-style pattern, e.g. "/blos/groups/:groupId/members". */
  path: string;
  /** Return the response body (sent as 200 JSON). Throw ApiError for 4xx responses. */
  handle(context: MockContext): Promise<unknown> | unknown;
}
