import type { AppStatus, EventSeverity } from './contracts';

export interface ShellEvent {
  id: number;
  time: Date;
  text: string;
  severity: EventSeverity;
  appId?: string;
  details?: string;
}

export interface ShellState {
  statuses: Record<string, AppStatus>;
  changedAt: Record<string, Date>;
  events: ShellEvent[];
  nextId: number;
}

type Action =
  | { type: 'status'; appId: string; name: string; status: AppStatus; time: Date }
  | { type: 'unregister'; appId: string }
  | { type: 'event'; event: Omit<ShellEvent, 'id'> }
  | { type: 'clear'; ids: ReadonlySet<number> };

export function initialShellState(time: Date): ShellState {
  return {
    statuses: {}, changedAt: {}, nextId: 2,
    events: [{ id: 1, time, severity: 'info', text: 'Shell started.' }],
  };
}

function append(state: ShellState, event: Omit<ShellEvent, 'id'>): ShellState {
  const events = [...state.events, { ...event, id: state.nextId }].slice(-50);
  return { ...state, events, nextId: state.nextId + 1 };
}

export function reducer(state: ShellState, action: Action): ShellState {
  switch (action.type) {
    case 'status': {
      const { appId, name, status, time } = action;
      const previous = state.statuses[appId];
      const sameReport = previous && previous.level === status.level && previous.summary === status.summary &&
        JSON.stringify(previous.details) === JSON.stringify(status.details);
      if (sameReport && previous.dataUpdatedAt === status.dataUpdatedAt) return state;
      const next = {
        ...state,
        statuses: { ...state.statuses, [appId]: status },
        changedAt: sameReport ? state.changedAt : { ...state.changedAt, [appId]: time },
      };
      // Record transitions once. Selection and counter changes only update the card.
      if (previous?.level === status.level && (status.level !== 'unavailable' || status.summary === previous.summary)) return next;
      if (status.level === 'unavailable') {
        return append(next, { time, appId, severity: 'error', text: `${name}: ${status.summary}` });
      }
      if (status.level === 'warning') {
        return append(next, { time, appId, severity: 'warning', text: `${name} needs attention.`, details: status.summary });
      }
      if (status.level === 'ready' && previous) {
        return append(next, { time, appId, severity: 'info', text: `${name} is ready.`, details: status.summary });
      }
      return next;
    }
    case 'unregister': {
      if (!Object.hasOwn(state.statuses, action.appId)) return state;
      const statuses = { ...state.statuses };
      const changedAt = { ...state.changedAt };
      delete statuses[action.appId];
      delete changedAt[action.appId];
      return { ...state, statuses, changedAt };
    }
    case 'event':
      return append(state, action.event);
    case 'clear':
      return { ...state, events: state.events.filter(event => !action.ids.has(event.id)) };
  }
}

export function filterEvents(events: readonly ShellEvent[], severity: string, source: string, query: string) {
  const term = query.trim().toLowerCase();
  return events.filter(event =>
    (!severity || event.severity === severity) &&
    (!source || source === (event.appId ?? 'shell')) &&
    (!term || [event.text, event.details].some(value => value?.toLowerCase().includes(term)))
  ).reverse();
}
