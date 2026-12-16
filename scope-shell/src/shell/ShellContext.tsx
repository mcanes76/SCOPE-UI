/**
 * Shell-owned state: per-application status, the recent activity list and
 * the confirmation dialog. Applications reach this only through the ShellApi
 * object handed to them as a prop.
 */
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { EventSeverity, ConfirmOptions, ShellApi } from './contracts';
import { ConfirmDialog } from './ConfirmDialog';
import { initialShellState, reducer, type ShellState } from './activity';

interface ShellActions {
  createAppSession(appId: string, name: string): AppSession;
  logEvent(text: string, severity?: EventSeverity, appId?: string, details?: string): void;
  clearEvents(ids: ReadonlySet<number>): void;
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
  const [state, dispatch] = useReducer(reducer, undefined, () => initialShellState(new Date()));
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
    logEvent: (text, severity = 'info', appId, details) =>
      dispatch({ type: 'event', event: { text, time: new Date(), severity, appId, details } }),
    clearEvents: ids => dispatch({ type: 'clear', ids }),
    createAppSession(appId, name) {
      const owner = Symbol(appId);
      let active = false;
      return {
        api: {
          setStatus(status) {
            if (active) dispatch({ type: 'status', appId, name, status, time: new Date() });
          },
          logEvent(text, severity = 'info') {
            if (active) dispatch({ type: 'event', event: { text, time: new Date(), severity, appId } });
          },
          confirm(options, signal) {
            if (!active || pending.current || signal?.aborted) return Promise.resolve(false);
            return new Promise<boolean>((resolve) => {
              const cancel = () => {
                if (pending.current?.owner === owner) settle(false);
              };
              signal?.addEventListener('abort', cancel, { once: true });
              pending.current = { owner, resolve: value => {
                signal?.removeEventListener('abort', cancel);
                resolve(value);
              } };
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

export function useAppShellApi(appId: string, name: string): ShellApi {
  const { createAppSession } = useShellActions();
  const session = useMemo(() => createAppSession(appId, name), [appId, name, createAppSession]);
  useLayoutEffect(() => {
    session.activate();
    return session.dispose;
  }, [session]);
  return session.api;
}
