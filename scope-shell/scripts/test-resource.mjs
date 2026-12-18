import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createResource } from '../src/api/resource.ts';

function controlledReads() {
  const requests = [];
  const resource = createResource((signal) => new Promise((resolve) => {
    requests.push({ signal, resolve });
  }));
  return { resource, requests };
}

test('subscribers share a read and a remount reuses fresh data', async (context) => {
  let now = 100_000;
  context.mock.method(Date, 'now', () => now);
  const { resource, requests } = controlledReads();
  const unsubscribeFirst = resource.subscribe(() => {});
  assert.equal(resource.getSnapshot().updatedAt, undefined);
  const firstRead = resource.refetch();
  const unsubscribeSecond = resource.subscribe(() => {});
  assert.equal(resource.refetch(), firstRead);
  assert.equal(requests.length, 1);

  unsubscribeFirst();
  unsubscribeSecond();
  requests[0].resolve(['node']);
  await firstRead;
  assert.equal(resource.getSnapshot().updatedAt, now);

  const unsubscribeRemount = resource.subscribe(() => {});
  assert.equal(requests.length, 1);
  assert.deepEqual(resource.getSnapshot().data, ['node']);
  unsubscribeRemount();

  now += 30_001;
  const unsubscribeStale = resource.subscribe(() => {});
  assert.equal(requests.length, 2);
  assert.equal(resource.getSnapshot().updatedAt, 100_000);
  requests[1].resolve(['updated node']);
  await resource.refetch();
  assert.deepEqual(resource.getSnapshot().data, ['updated node']);
  assert.equal(resource.getSnapshot().updatedAt, now);
  unsubscribeStale();
});

test('invalidating after writes prevents an older read from overwriting the shared snapshot', async () => {
  const { resource, requests } = controlledReads();
  const snapshots = [];
  const unsubscribe = resource.subscribe(() => snapshots.push(resource.getSnapshot().data));
  const beforeWrite = resource.refetch();
  const firstRefresh = resource.invalidate();
  const secondRefresh = resource.invalidate();
  assert.equal(requests.length, 3);
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(requests[1].signal.aborted, true);

  requests[2].resolve(['latest connectivity']);
  await secondRefresh;
  requests[1].resolve(['earlier connectivity']);
  requests[0].resolve(['old connectivity']);
  await Promise.all([beforeWrite, firstRefresh]);
  assert.deepEqual(snapshots, [['latest connectivity']]);
  unsubscribe();
});

test('a write publishes the returned record before refreshing a superseded list read', async () => {
  const { resource, requests } = controlledReads();
  const unsubscribe = resource.subscribe(() => {});
  requests[0].resolve([1, 2]);
  await resource.refetch();

  const earlierRead = resource.refetch();
  const update = resource.update(([first, second]) => [first + 1, second]);
  assert.equal(requests[1].signal.aborted, true);
  assert.deepEqual(resource.getSnapshot().data, [2, 2]);

  requests[1].resolve([1, 2]);
  await earlierRead;
  assert.deepEqual(resource.getSnapshot().data, [2, 2]);

  requests[2].resolve([2, 3]);
  await update;
  assert.deepEqual(resource.getSnapshot().data, [2, 3]);
  unsubscribe();
});

test('an inactive resource waits for a subscriber before revalidating', async () => {
  const { resource, requests } = controlledReads();
  const unsubscribe = resource.subscribe(() => {});
  requests[0].resolve('old');
  await resource.refetch();
  unsubscribe();

  await resource.invalidate();
  assert.equal(requests.length, 1);
  const unsubscribeRemount = resource.subscribe(() => {});
  assert.equal(requests.length, 2);
  requests[1].resolve('new');
  await resource.refetch();
  assert.equal(resource.getSnapshot().data, 'new');
  unsubscribeRemount();
});

test('GET retries once and a manual retry can recover', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let reads = 0;
  const resource = createResource(async () => {
    reads++;
    if (reads <= 2) throw new Error('Offline');
    return 'online';
  });

  const attempt = resource.refetch();
  await Promise.resolve();
  context.mock.timers.tick(1_000);
  await attempt;
  assert.equal(reads, 2);
  assert.equal(resource.getSnapshot().isError, true);
  assert.equal(resource.getSnapshot().error.message, 'Offline');

  await resource.refetch();
  assert.equal(resource.getSnapshot().isError, false);
  assert.equal(resource.getSnapshot().data, 'online');
});

test('polling is shared, pauses in a hidden tab, and ends with the last subscriber', async (context) => {
  context.mock.timers.enable({ apis: ['setInterval'] });
  globalThis.document = { visibilityState: 'visible' };
  context.after(() => { delete globalThis.document; });

  let reads = 0;
  const resource = createResource(async () => ++reads, 30_000);
  const unsubscribeHeader = resource.subscribe(() => {});
  const unsubscribePane = resource.subscribe(() => {});
  await resource.refetch();
  assert.equal(reads, 1);

  context.mock.timers.tick(30_000);
  await resource.refetch();
  assert.equal(reads, 2);
  document.visibilityState = 'hidden';
  context.mock.timers.tick(30_000);
  assert.equal(reads, 2);

  unsubscribeHeader();
  document.visibilityState = 'visible';
  context.mock.timers.tick(30_000);
  await resource.refetch();
  assert.equal(reads, 3);
  unsubscribePane();
  context.mock.timers.tick(30_000);
  assert.equal(reads, 3);
});

test('failed refresh retains the last successful data and timestamp until recovery', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 100 });
  let online = true;
  const resource = createResource(async () => {
    if (!online) throw new Error('Offline');
    return Date.now();
  });
  await resource.refetch();
  online = false;
  const refresh = resource.refetch();
  await Promise.resolve();
  t.mock.timers.tick(1000);
  await refresh;
  assert.equal(resource.getSnapshot().isError, true);
  assert.equal(resource.getSnapshot().updatedAt, 100);
  assert.equal(resource.getSnapshot().data, 100);
  online = true;
  await resource.refetch();
  assert.equal(resource.getSnapshot().isError, false);
  assert.equal(resource.getSnapshot().updatedAt, 1100);
  assert.equal(resource.getSnapshot().data, 1100);
});

test('profile change hides cached records, aborts obsolete reads and rejects late results', async () => {
  let key = 'mock';
  const reads = [];
  const resource = createResource(signal => new Promise(resolve => reads.push({ signal, resolve })), undefined, () => key);
  const first = resource.refetch();
  reads[0].resolve(['mock']);
  await first;
  const old = resource.refetch();
  key = 'live';
  assert.equal(resource.getSnapshot().data, undefined);
  const next = resource.refetch();
  assert.equal(reads[1].signal.aborted, true);
  reads[2].resolve(['live']);
  await next;
  reads[1].resolve(['stale']);
  await old;
  assert.deepEqual(resource.getSnapshot().data, ['live']);
});
