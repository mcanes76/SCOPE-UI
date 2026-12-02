/**
 * Shell-owned state: per-application status, the recent activity list and
 * the confirmation dialog. Applications reach this only through the ShellApi
 * object handed to them as a prop.
 */
import { createContext, useCallback, useContext, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { AppStatus, ConfirmOptions, ShellApi } from './contracts';
import { ConfirmDialog } from './ConfirmDialog';

export interface ShellEvent {
  id: number;
  time: Date;
  text: string;
}

interface ShellState {
  statuses: Record<string, AppStatus>;
  events: ShellEvent[];
}

type Action =
  | { type: 'status'; appId: string; status: AppStatus }
  | { type: 'event'; text: string };

const MAX_EVENTS = 50;
let eventId = 0;

function reducer(state: ShellState, action: Action): ShellState {
  switch (action.type) {
    case 'status': {
      const previous = state.statuses[action.appId];
      if (previous && JSON.stringify(previous) === JSON.stringify(action.status)) return state;
      return { ...state, statuses: { ...state.statuses, [action.appId]: action.status } };
    }
    case 'event':
      return { ...state, events: [...state.events, { id: ++eventId, time: new Date(), text: action.text }].slice(-MAX_EVENTS) };
  }
}

interface ShellActions {
  apiFor(appId: string): ShellApi;
  logEvent(text: string): void;
}

const StateContext = createContext<ShellState | null>(null);
const ActionsContext = createContext<ShellActions | null>(null);

interface PendingConfirm {
  options: ConfirmOptions;
  resolve: (ok: boolean) => void;
}

export function ShellProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, {
    statuses: {},
    events: [{ id: ++eventId, time: new Date(), text: 'Shell started.' }],
  });
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const apis = useRef(new Map<string, ShellApi>());

  const confirm = useCallback(
    (options: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ options, resolve })),
    [],
  );

  const actions = useMemo<ShellActions>(() => ({
    logEvent: (text) => dispatch({ type: 'event', text }),
    // One stable object per app, so apps can safely list it in effect dependencies.
    apiFor(appId) {
      let shellApi = apis.current.get(appId);
      if (!shellApi) {
        shellApi = {
          setStatus: (status) => dispatch({ type: 'status', appId, status }),
          logEvent: (text) => dispatch({ type: 'event', text }),
          confirm,
        };
        apis.current.set(appId, shellApi);
      }
      return shellApi;
    },
  }), [confirm]);

  const settle = (ok: boolean) => {
    pending?.resolve(ok);
    setPending(null);
  };

  return (
    <ActionsContext.Provider value={actions}>
      <StateContext.Provider value={state}>
        {children}
        <ConfirmDialog options={pending?.options ?? null} onSettle={settle} />
      </StateContext.Provider>
    </ActionsContext.Provider>
  );
}

export function useShellState(): ShellState {
  const value = useContext(StateContext);
  if (!value) throw new Error('useShellState must be used inside ShellProvider');
  return value;
}

export function useShellActions(): ShellActions {
  const value = useContext(ActionsContext);
  if (!value) throw new Error('useShellActions must be used inside ShellProvider');
  return value;
}
