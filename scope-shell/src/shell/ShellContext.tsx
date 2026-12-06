/**
 * Shell-owned state: per-application status, the recent activity list and
 * the confirmation dialog. Applications reach this only through the ShellApi
 * object handed to them as a prop.
 */
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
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
  | { type: 'unregister'; appId: string }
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
    case 'unregister': {
      if (!Object.hasOwn(state.statuses, action.appId)) return state;
      const statuses = { ...state.statuses };
      delete statuses[action.appId];
      return { ...state, statuses };
    }
    case 'event':
      return { ...state, events: [...state.events, { id: ++eventId, time: new Date(), text: action.text }].slice(-MAX_EVENTS) };
  }
}

interface ShellActions {
  createAppSession(appId: string): AppSession;
  logEvent(text: string): void;
}

interface AppSession {
  api: ShellApi;
  activate(): void;
  dispose(): void;
}

const StateContext = createContext<ShellState | null>(null);
const ActionsContext = createContext<ShellActions | null>(null);

interface PendingConfirm {
  owner: symbol;
  resolve: (ok: boolean) => void;
}

export function ShellProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, {
    statuses: {},
    events: [{ id: ++eventId, time: new Date(), text: 'Shell started.' }],
  });
  const [confirmOptions, setConfirmOptions] = useState<ConfirmOptions | null>(null);
  const pending = useRef<PendingConfirm | null>(null);
  const settle = useCallback((ok: boolean) => {
    const current = pending.current;
    if (!current) return;
    pending.current = null;
    setConfirmOptions(null);
    current.resolve(ok);
  }, []);

  const actions = useMemo<ShellActions>(() => ({
    logEvent: (text) => dispatch({ type: 'event', text }),
    createAppSession(appId) {
      const owner = Symbol(appId);
      let active = false;
      return {
        api: {
          setStatus(status) {
            if (active) dispatch({ type: 'status', appId, status });
          },
          logEvent(text) {
            if (active) dispatch({ type: 'event', text });
          },
          confirm(options) {
            if (!active || pending.current) return Promise.resolve(false);
            return new Promise<boolean>((resolve) => {
              pending.current = { owner, resolve };
              setConfirmOptions(options);
            });
          },
        },
        activate() {
          active = true;
        },
        dispose() {
          active = false;
          if (pending.current?.owner === owner) settle(false);
          dispatch({ type: 'unregister', appId });
        },
      };
    },
  }), [settle]);

  return (
    <ActionsContext.Provider value={actions}>
      <StateContext.Provider value={state}>
        {children}
        <ConfirmDialog options={confirmOptions} onSettle={settle} />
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

export function useAppShellApi(appId: string): ShellApi {
  const { createAppSession } = useShellActions();
  const session = useMemo(() => createAppSession(appId), [appId, createAppSession]);
  useLayoutEffect(() => {
    session.activate();
    return session.dispose;
  }, [session]);
  return session.api;
}
