import type { AppStatus } from './contracts';
import type { HealthLevel } from '../shared/status';

export const initializing: AppStatus = { level: 'initializing', summary: 'Waiting for application data' };
export const reconnecting: AppStatus = { level: 'reconnecting', summary: 'Restoring the pop-out connection' };

export function inventory(apps: readonly { id: string }[], statuses: Record<string, AppStatus>) {
  const counts: Record<HealthLevel, number> = { ready: 0, warning: 0, unavailable: 0, initializing: 0, reconnecting: 0 };
  for (const app of apps) counts[(statuses[app.id] ?? initializing).level]++;
  const attention = counts.warning + counts.unavailable;
  const level: HealthLevel = counts.unavailable ? 'unavailable' : attention ? 'warning'
    : counts.reconnecting ? 'reconnecting' : counts.initializing || !apps.length ? 'initializing' : 'ready';
  const summary = [
    attention && `${attention} need${attention === 1 ? 's' : ''} attention`,
    counts.initializing && `${counts.initializing} initializing`,
    counts.reconnecting && `${counts.reconnecting} reconnecting`,
  ].filter(Boolean).join(' / ');
  return { counts, level, summary: summary || (apps.length ? 'All applications ready' : 'No applications enabled') };
}

export function connectionLabel(loading: boolean, failed: boolean, connected?: boolean) {
  return loading ? 'Checking connection...' : failed ? 'API unreachable' : connected ? 'System connected' : 'No system connection';
}
