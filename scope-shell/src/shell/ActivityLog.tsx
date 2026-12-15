import { useState } from 'react';
import { filterEvents, type ShellEvent } from './activity';
import type { EventSeverity, ScopeAppManifest } from './contracts';
import { useShellActions, useShellState } from './ShellContext';

const labels: Record<EventSeverity, string> = { info: 'Info', warning: 'Warning', error: 'Error' };
const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

export function LocalTime({ time }: { time: Date }) {
  return <time className="mono" dateTime={time.toISOString()} title={time.toLocaleString()}>{clock.format(time)}</time>;
}

function Entry({ event, source }: { event: ShellEvent; source: string }) {
  return (
    <li>
      <details>
        <summary>
          <LocalTime time={event.time} />
          <span className={`event-level ${event.severity}`}>{labels[event.severity]}</span>
          <span className="event-text">{event.text}</span>
        </summary>
        <div className="event-detail">
          <span>{source} / {event.time.toLocaleDateString()}</span>
          {event.details && <div>{event.details}</div>}
        </div>
      </details>
    </li>
  );
}

export function ActivityLog({ apps }: { apps: readonly ScopeAppManifest[] }) {
  const { events } = useShellState();
  const { clearEvents } = useShellActions();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [severity, setSeverity] = useState('');
  const [source, setSource] = useState('');
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<Set<number>>();
  const [limit, setLimit] = useState(8);
  const filtered = Boolean(severity || source || query.trim());
  const matches = filterEvents(events, severity, source, query);
  const names = new Map(apps.map(app => [app.id, app.name]));
  // A disabled app can still have entries in this session.
  for (const event of events) if (event.appId && !names.has(event.appId)) names.set(event.appId, event.appId);
  if (source && source !== 'shell' && !names.has(source)) names.set(source, source);

  function reset() {
    setSeverity('');
    setSource('');
    setQuery('');
    setLimit(8);
  }

  return (
    <section className="card activity" aria-label="Recent activity">
      <div className="status-heading">
        <h3>Recent activity</h3>
        <span className="mono muted" role="status">{matches.length} of {events.length}</span>
      </div>
      {pending ? (
        <div className="clear-events">
          <p>Clear {pending.size} {filtered ? 'matching ' : ''}{pending.size === 1 ? 'event' : 'events'} from this session?</p>
          <div className="actions">
            <button className="btn small" type="button" onClick={() => setPending(undefined)}>Cancel</button>
            <button className="btn small error-text" type="button" onClick={() => {
              clearEvents(pending);
              setPending(undefined);
            }}>Confirm clear</button>
          </div>
        </div>
      ) : (
        <>
          <div className="actions">
            <button type="button" className="btn small" aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen(!filtersOpen)}>{filtered ? 'Filtered' : 'Filter'}</button>
            <button type="button" className="btn small" disabled={!matches.length}
              onClick={() => setPending(new Set(matches.map(event => event.id)))}>{filtered ? 'Clear matches' : 'Clear'}</button>
          </div>
          {filtersOpen && (
            <div className="event-filters" onChange={() => setLimit(8)}>
              <select aria-label="Event severity" value={severity} onChange={e => setSeverity(e.target.value)}>
                <option value="">All levels</option>
                {Object.entries(labels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
              <select aria-label="Event source" value={source} onChange={e => setSource(e.target.value)}>
                <option value="">All sources</option>
                <option value="shell">Shell</option>
                {Array.from(names, ([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
              <input type="search" aria-label="Search activity" placeholder="Search activity" value={query} onChange={e => setQuery(e.target.value)} />
              {filtered && <button className="btn small" type="button" onClick={reset}>Reset filters</button>}
            </div>
          )}
        </>
      )}
      {!matches.length && <p className="card-note">{events.length ? 'No matching events.' : 'No recent activity.'}</p>}
      <ul className="events">
        {matches.slice(0, limit).map(event => (
          <Entry key={event.id} event={event} source={event.appId ? names.get(event.appId) ?? event.appId : 'Shell'} />
        ))}
      </ul>
      {matches.length > limit && <button type="button" className="btn small" onClick={() => setLimit(limit + 8)}>Show more ({matches.length - limit})</button>}
    </section>
  );
}
