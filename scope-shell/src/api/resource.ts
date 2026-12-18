import { useSyncExternalStore } from 'react';

interface ResourceSnapshot<T> {
  readonly data: T | undefined;
  /** Last successful read or write, retained while revalidating or offline. */
  readonly updatedAt?: number;
  readonly error: unknown;
  readonly isError: boolean;
  readonly isLoading: boolean;
}

interface Resource<T> {
  subscribe(listener: () => void): () => void;
  getSnapshot(): ResourceSnapshot<T>;
  refetch(): Promise<void>;
  invalidate(): Promise<void>;
  update(updater: (data: T) => T): Promise<void>;
}

const STALE_TIME = 30_000;
const RETRY_DELAY = 1_000;

async function readWithRetry<T>(read: (signal: AbortSignal) => Promise<T>, signal: AbortSignal) {
  try {
    return await read(signal);
  } catch {
    signal.throwIfAborted();
    await new Promise<void>((resolve) => setTimeout(resolve, RETRY_DELAY));
    signal.throwIfAborted();
    return read(signal);
  }
}

/** One cache and one in-flight read per resource in this browser document. */
export function createResource<T>(read: (signal: AbortSignal) => Promise<T>, pollInterval?: number, sourceKey?: () => string): Resource<T> {
  let source = sourceKey?.();
  const listeners = new Set<() => void>();
  const loading: ResourceSnapshot<T> = { data: undefined, error: null, isError: false, isLoading: true };
  let snapshot = loading;
  let updatedAt = -Infinity;
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let pending: { controller: AbortController; promise: Promise<void> } | undefined;

  function publish(next: ResourceSnapshot<T>) {
    snapshot = next;
    for (const listener of listeners) listener();
  }

  function publishData(data: T) {
    updatedAt = Date.now();
    publish({ data, updatedAt, error: null, isError: false, isLoading: false });
  }

  function discardPendingRead() {
    const discarded = pending;
    pending = undefined;
    discarded?.controller.abort();
  }

  function resetSource() {
    const next = sourceKey?.();
    if (next === source) return;
    discardPendingRead();
    source = next;
    updatedAt = -Infinity;
    publish(loading);
  }

  function refetch() {
    resetSource();
    if (pending) return pending.promise;

    const controller = new AbortController();
    const { signal } = controller;
    const promise = readWithRetry(read, signal).then(
      (data) => {
        if (!signal.aborted && source === sourceKey?.()) publishData(data);
      },
      (error: unknown) => {
        if (!signal.aborted && source === sourceKey?.()) publish({ ...snapshot, error, isError: true, isLoading: false });
      },
    ).finally(() => {
      if (pending?.controller === controller) pending = undefined;
    });
    pending = { controller, promise };
    if (snapshot.data === undefined && snapshot !== loading) publish(loading);
    return promise;
  }

  function invalidate() {
    updatedAt = -Infinity;
    discardPendingRead();
    return listeners.size > 0 ? refetch() : Promise.resolve();
  }

  return {
    subscribe(listener) {
      resetSource();
      listeners.add(listener);
      if (Date.now() - updatedAt >= STALE_TIME) void refetch();
      if (pollInterval !== undefined && pollTimer === undefined) {
        pollTimer = setInterval(() => {
          if (document.visibilityState === 'visible') void refetch();
        }, pollInterval);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          clearInterval(pollTimer);
          pollTimer = undefined;
        }
      };
    },
    getSnapshot: () => source === sourceKey?.() ? snapshot : loading,
    refetch,
    invalidate,
    update(updater) {
      if (source !== sourceKey?.()) return invalidate();
      if (snapshot.data === undefined) return invalidate();
      const data = updater(snapshot.data);
      if (Object.is(data, snapshot.data)) return Promise.resolve();

      // A read begun before the write must not replace its result. Restart it
      // if someone is still observing the list so other records can refresh.
      const wasReading = pending !== undefined;
      discardPendingRead();
      publishData(data);
      return wasReading && listeners.size > 0 ? refetch() : Promise.resolve();
    },
  };
}

export function useResource<T>(resource: Resource<T>) {
  const snapshot = useSyncExternalStore(resource.subscribe, resource.getSnapshot);
  return { ...snapshot, refetch: resource.refetch };
}
