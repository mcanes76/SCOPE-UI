import { connectionLabel, initializing, inventory } from './health';
import { API_BASE_URL, API_MODE } from '../api/client';
import { statusTone, type HealthLevel } from '../shared/status';
import { StatusTag } from '../shared/ui';
import type { ScopeAppManifest } from './contracts';
import { LinkIcon, ListIcon, PulseIcon } from './icons';
import { useShellState } from './ShellContext';
import { SidePane } from './SidePane';
import { useSystemStatus } from './systemApi';
import type { PaneController } from './usePaneState';

function InventoryRing({ ready, warning, unavailable, initializing, reconnecting }: Record<HealthLevel, number>) {
  const total = ready + warning + unavailable + initializing + reconnecting;
  const circumference = 2 * Math.PI * 30;
  let offset = 0;
  const segment = (count: number, color: string) => {
    const length = total ? (circumference * count) / total : 0;
    const el = <circle key={color} cx="40" cy="40" r="30" fill="none" stroke={color} strokeWidth="9" strokeDasharray={`${length} ${circumference}`} strokeDashoffset={-offset} transform="rotate(-90 40 40)" />;
    offset += length;
    return el;
  };
  return (
    <svg width="80" height="80" viewBox="0 0 80 80" role="img" aria-label={`${ready} ready, ${warning} attention, ${unavailable} unavailable, ${initializing} initializing, ${reconnecting} reconnecting`}>
      <circle cx="40" cy="40" r="30" fill="none" stroke="var(--row-line)" strokeWidth="9" />
      {segment(ready, statusTone('ready'))}
      {segment(warning, statusTone('warning'))}
      {segment(unavailable, statusTone('unavailable'))}
      {segment(initializing, statusTone('initializing'))}
      {segment(reconnecting, statusTone('reconnecting'))}
      <text x="40" y="45" textAnchor="middle" fontSize="16" fill="var(--text)">{String(total).padStart(2, '0')}</text>
    </svg>
  );
}

export function StatusPane({ apps, pane, active }: { apps: readonly ScopeAppManifest[]; pane: PaneController; active?: ScopeAppManifest }) {
  const { statuses, events } = useShellState();
  const system = useSystemStatus();
  const activeStatus = active ? statuses[active.id] ?? initializing : undefined;

  const { counts, level, summary } = inventory(apps, statuses);
  const connected = system.data?.connected === true && !system.isError;

  return (
    <SidePane
      side="right"
      label="Status"
      pane={pane}
      heading={<><div className="eyebrow">Status</div><span className="pane-sub">Shell-owned</span></>}
      rail={
        <div className="rail-status">
          <span className="rail-badge" style={{ ['--st' as string]: connected ? statusTone('ready') : system.isError ? statusTone('unavailable') : 'var(--muted)' }} title={connectionLabel(system.isLoading, system.isError, connected)}><LinkIcon /><i /></span>
          <span className="rail-badge" style={{ ['--st' as string]: statusTone(level) }} title={summary}>{apps.length}<i /></span>
          <span className="rail-badge" style={{ ['--st' as string]: statusTone(activeStatus?.level ?? initializing.level) }} title={`${active?.name ?? ''}: ${activeStatus?.summary ?? 'No status'}`}><PulseIcon /><i /></span>
          <span className="rail-badge" style={{ ['--st' as string]: 'var(--accent)' }} title={`${events.length} recent events`}><ListIcon /><i /></span>
        </div>
      }
    >
      <div className="status-scroll">
        <section className="card">
          <div className="eyebrow">Connection</div>
          <h3>System link</h3>
          <dl className="kv">
            <dt>Backend</dt>
            <dd>{system.isLoading ? 'Checking…' : <StatusTag level={connected ? 'ready' : system.isError ? 'unavailable' : 'warning'}>{connected ? 'Connected' : system.isError ? 'API unreachable' : 'Not connected'}</StatusTag>}</dd>
            <dt>Data source</dt>
            <dd>{API_MODE === 'mock' ? 'Mock API (JSON files)' : 'Live REST'}</dd>
            <dt>API root</dt>
            <dd className="mono">{API_BASE_URL}</dd>
          </dl>
          {system.data?.message && <p className="card-note">{system.data.message}</p>}
        </section>

        <section className="card">
          <div className="eyebrow">Inventory</div>
          <h3>Applications</h3>
          <div className="ring-row">
            <InventoryRing {...counts} />
            <div className="legend">
              <StatusTag level="ready">{counts.ready} ready</StatusTag>
              <StatusTag level="warning">{counts.warning} attention</StatusTag>
              <StatusTag level="unavailable">{counts.unavailable} unavailable</StatusTag>
              {counts.initializing > 0 && <StatusTag level="initializing">{counts.initializing} initializing</StatusTag>}
              {counts.reconnecting > 0 && <StatusTag level="reconnecting">{counts.reconnecting} reconnecting</StatusTag>}
            </div>
          </div>
        </section>

        <section className="card">
          <div className="eyebrow">Active application</div>
          <h3>{active?.name ?? 'None'}</h3>
          {activeStatus ? (
            <>
              <p className="card-line"><StatusTag level={activeStatus.level} /> <span className="muted">· {activeStatus.summary}</span></p>
              <dl className="kv">
                {Object.entries(activeStatus.details ?? {}).map(([k, v]) => (
                  <div key={k} className="kv-row"><dt>{k}</dt><dd className="mono">{v}</dd></div>
                ))}
              </dl>
            </>
          ) : (
            <p className="card-note">No status published yet.</p>
          )}
        </section>

        <section className="card">
          <div className="eyebrow">Shell events</div>
          <h3>Recent activity</h3>
          <ul className="events">
            {events.slice(-8).reverse().map((e) => (
              <li key={e.id}><time>{e.time.toLocaleTimeString()}</time>{e.text}</li>
            ))}
          </ul>
        </section>
      </div>
    </SidePane>
  );
}
