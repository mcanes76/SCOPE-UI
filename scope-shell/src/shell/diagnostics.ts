import type { ShellState } from './activity';
import type { ScopeAppManifest } from './contracts';
import { initializing, inventory } from './health';
import type { useSystemStatus } from './systemApi';
import type { useDetachedApps } from './useDetachedApps';

export interface DiagnosticInput {
  apps: readonly ScopeAppManifest[];
  activeId?: string;
  source: 'mock' | 'live' | 'mixed';
  system: ReturnType<typeof useSystemStatus>;
  windows: ReturnType<typeof useDetachedApps>['windows'];
}

function timestamp(ms?: number) {
  return ms === undefined ? null : new Date(ms).toJSON();
}

// Select fields explicitly. API responses, app summaries and event messages
// can contain user input or backend details that should stay in the shell.
export function captureDiagnostics(
  { apps, activeId, source, system, windows }: DiagnosticInput,
  { statuses, changedAt, events }: ShellState,
  now = new Date(),
) {
  const activity = { info: 0, warning: 0, error: 0 };
  for (const event of events) activity[event.severity]++;
  return {
    schemaVersion: 1,
    capturedAt: now.toISOString(),
    source,
    connection: {
      state: system.isError ? 'unreachable' : system.isLoading ? 'checking'
        : system.data?.connected === true ? 'connected' : 'disconnected',
      lastSuccessAt: timestamp(system.updatedAt),
    },
    activeApp: activeId ?? null,
    counts: inventory(apps, statuses).counts,
    applications: apps.map(({ id }) => ({
      id,
      level: (statuses[id] ?? initializing).level,
      window: windows.get(id)?.phase ?? 'shell',
      statusChangedAt: changedAt[id]?.toJSON() ?? null,
      dataUpdatedAt: timestamp(statuses[id]?.dataUpdatedAt),
    })),
    activity,
  };
}
