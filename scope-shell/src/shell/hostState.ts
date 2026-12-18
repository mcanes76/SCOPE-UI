import type { AppViewSnapshot, AppViewTransfer } from '../shared/appView';
import type { AppStatus } from './contracts';

export function record(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function text(value: unknown, max = 512): value is string {
  return typeof value === 'string' && value.length <= max && value.trim().length > 0;
}

export function validStatus(value: unknown): value is AppStatus {
  if (!record(value) || !text(value.summary) || !text(value.level) ||
      !['ready', 'warning', 'unavailable', 'initializing', 'reconnecting'].includes(value.level)) return false;
  const { details, dataUpdatedAt } = value;
  if (dataUpdatedAt !== undefined && (typeof dataUpdatedAt !== 'number' ||
      !Number.isFinite(new Date(dataUpdatedAt).getTime()))) return false;
  return details === undefined || (record(details) && Object.keys(details).length <= 24 &&
    Object.entries(details).every(([key, item]) => text(key, 80) &&
      (typeof item === 'string' ? item.length <= 512 : Number.isFinite(item))));
}

// Checkpoints are serialized by both hosts. Reject cycles, non-JSON values
// and excessively large snapshots before they reach the pop-out machinery.
function validState(value: unknown) {
  let remaining = 65536;
  function visit(item: unknown, depth: number): boolean {
    if (depth > 24 || --remaining < 0) return false;
    if (typeof item === 'string') return (remaining -= item.length) >= 0;
    if (Array.isArray(item)) return item.length <= remaining && item.every(v => visit(v, depth + 1));
    if (record(item)) return Object.entries(item).every(([key, v]) =>
      (remaining -= key.length) >= 0 && visit(v, depth + 1));
    return item === null || typeof item === 'boolean' || Number.isFinite(item);
  }
  return visit(value, 0) && JSON.stringify(value).length <= 65536;
}

export function createCheckpoint(transfer?: AppViewTransfer) {
  let snapshot: AppViewSnapshot = { state: undefined, busy: true };
  let unregister: (() => void) | undefined;
  return {
    update(state: unknown, busy: unknown = false, dirty: unknown = false) {
      if (!transfer) return;
      // A rejected update must never leave a stale editable snapshot.
      snapshot.busy = true;
      if (typeof busy !== 'boolean' || typeof dirty !== 'boolean' || !validState(state)) return;
      snapshot = { state: structuredClone(state), busy, ...(dirty ? { dirty } : {}) };
      unregister ??= transfer.register(() => snapshot);
      transfer.onChange?.();
    },
    dispose() { unregister?.(); },
  };
}
