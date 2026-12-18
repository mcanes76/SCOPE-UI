import { Link } from 'react-router-dom';
import { Diagnostics } from './SystemDiagnostics';
import type { DiagnosticInput } from './diagnostics';
import { ActivityLog, LocalTime } from './ActivityLog';
import { connectionLabel, initializing, inventory } from './health';
import { mixed, sourceLabel, systemProfile } from '../api/profiles';
import { statusTone, type HealthLevel } from '../shared/status';
import { Button, StatusTag } from '../shared/ui';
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
    <svg width="44" height="44" viewBox="0 0 80 80" role="img" aria-label={`${ready} ready, ${warning} attention, ${unavailable} unavailable, ${initializing} initializing, ${reconnecting} reconnecting`}>
      <circle cx="40" cy="40" r="30" fill="none" stroke="var(--row-line)" strokeWidth="9" />
      {segment(ready, statusTone('ready'))}
      {segment(warning, statusTone('warning'))}
      {segment(unavailable, statusTone('unavailable'))}
      {segment(initializing, statusTone('initializing'))}
      {segment(reconnecting, statusTone('reconnecting'))}
      <text x="40" y="45" textAnchor="middle" fontSize="23" fill="var(--text)">{String(total).padStart(2, '0')}</text>
    </svg>
  );
}

export function StatusPane({ apps, pane, active, windows }: { windows: DiagnosticInput['windows']; apps: readonly ScopeAppManifest[]; pane: PaneController; active?: ScopeAppManifest }) {
  const { statuses, changedAt, events } = useShellState();
  const system = useSystemStatus();
  const activeStatus = active ? statuses[active.id] ?? initializing : undefined;

  const changed = active && changedAt[active.id];
  const latest = active && events.findLast(event => event.appId === active.id);
  const { counts, level, summary } = inventory(apps, statuses);
  const connected = system.data?.connected === true && !system.isError;

  return (
    <SidePane
      side="right"
      label="Status"
      pane={pane}
      heading={<><div className="eyebrow">Status</div><span className="pane-sub">System and activity</span></>}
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
          <div className="status-heading">
            <h3>System link</h3>
            {system.isLoading ? <span className="muted">Checking...</span> :
              <StatusTag level={connected ? 'ready' : system.isError ? 'unavailable' : 'warning'}>
                {connected ? 'Connected' : system.isError ? 'API unreachable' : 'Not connected'}
              </StatusTag>}
          </div>
          <dl className="kv">
            <dt>Source</dt><dd>{sourceLabel + ' / system ' + systemProfile.mode}</dd>
            <dt>Last response</dt><dd>{system.updatedAt !== undefined ? <LocalTime time={new Date(system.updatedAt)} /> : system.isError ? 'None' : 'Pending'}</dd>
          </dl>
          {system.isError && <p className="card-note error-text">Status check failed. {system.data && 'Showing the last successful response.'}</p>}
          <details className="status-details">
            <summary>Connection details</summary>
            <dl className="kv">
              <dt>API root</dt><dd className="mono">{systemProfile.base}</dd>
              {system.data?.environment && <><dt>Environment</dt><dd>{system.data.environment}</dd></>}
            </dl>
            {!system.isError && system.data?.message && <p className="card-note">{system.data.message}</p>}
          </details>
          <div className="actions">
            {system.isError && <Button small onClick={() => void system.refetch()}>Retry connection</Button>}
            <Diagnostics apps={apps} activeId={active?.id} source={mixed ? 'mixed' : systemProfile.mode} system={system} windows={windows} />
          </div>
        </section>

        <section className="card">
          <div className="ring-row">
            <InventoryRing {...counts} />
            <div>
              <h3>Applications</h3>
              <span className="muted">{counts.ready} of {apps.length} ready</span>
            </div>
          </div>
          {apps.map(app => {
            const report = statuses[app.id] ?? initializing;
            return (
              <Link key={app.id} className="app-health" to={`/apps/${app.id}`} title={report.summary}
                aria-current={active?.id === app.id ? 'page' : undefined}
                onClick={() => { if (pane.mode === 'overlay') pane.collapse(); }}>
                <span>{app.name}</span><StatusTag level={report.level} />
              </Link>
            );
          })}
        </section>

        {active && activeStatus && (
          <section className="card" key={active.id}>
            <div className="eyebrow">Active application</div>
            <div className="status-heading"><h3>{active.name}</h3><StatusTag level={activeStatus.level} /></div>
            <p className="card-line">{activeStatus.summary}</p>
            {activeStatus.dataUpdatedAt !== undefined && (
              <div className="status-stamp" title="Most recent data update from any application resource">
                Data updated <LocalTime time={new Date(activeStatus.dataUpdatedAt)} />
              </div>
            )}
            {changed && <div className="status-stamp">Status changed <LocalTime time={changed} /></div>}
            {(latest || Object.keys(activeStatus.details ?? {}).length > 0) && (
              <details className="status-details">
                <summary>Application details</summary>
                <dl className="kv">
                  {Object.entries(activeStatus.details ?? {}).map(([key, value]) => (
                    <div key={key} className="kv-row"><dt>{key}</dt><dd className="mono">{value}</dd></div>
                  ))}
                </dl>
                {latest && <p className="card-note">Latest activity at <LocalTime time={latest.time} /> {latest.text}</p>}
              </details>
            )}
          </section>
        )}

        <ActivityLog apps={apps} />
      </div>
    </SidePane>
  );
}
