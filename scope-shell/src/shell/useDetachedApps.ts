import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { blockedChanges } from './catalogChanges';
import { identity } from '../apps/registry';
import type { CaptureAppView } from '../shared/appView';
import type { AppStatus, ScopeAppManifest } from './contracts';
import { CHECKPOINT_INTERVAL, isPopOutToken, newPopOutToken, POP_OUT_TIMEOUT, readPopOut, sendPopOut, standaloneUrl } from './popOutMessages';

export function matchesImplementation(app: ScopeAppManifest | undefined, implementation?: string) {
  return !!app && implementation === identity(app);
}

interface AppWindowState {
  phase: 'opening' | 'detached' | 'reconnecting' | 'conflict';
  status?: AppStatus;
}

interface DetachedSession extends AppWindowState {
  token: string;
  popup: Window | null;
  state: unknown;
  startedAt: number;
  closedAt?: number;
}

const STORAGE_KEY = 'scope.shell.pop-outs.v1';

function loadDetachedSessions(): Map<string, DetachedSession> {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null');
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      const sessions = new Map<string, DetachedSession>();
      for (const [appId, token] of Object.entries(stored)) {
        if (isPopOutToken(token)) {
          sessions.set(appId, { token, phase: 'reconnecting', popup: null, state: undefined, startedAt: Date.now() });
        }
      }
      return sessions;
    }
  } catch {
    // Session storage is optional. An open shell can still manage its windows.
  }
  return new Map();
}

function saveDetachedSessions(sessions: Map<string, DetachedSession>) {
  try {
    const entries = Array.from(sessions).flatMap(([appId, session]) => session.phase === 'opening' ? [] : [[appId, session.token]]);
    if (entries.length) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Only the opaque window IDs are stored. Drafts stay in memory.
  }
}

function windowStates(sessions: Map<string, DetachedSession>): ReadonlyMap<string, AppWindowState> {
  return new Map(Array.from(sessions, ([id, { phase, status }]) => [id, { phase, status }]));
}

export function useDetachedApps(apps: readonly ScopeAppManifest[], onReturn: (appId: string) => void) {
  const [sessions] = useState(loadDetachedSessions);
  const [windows, setWindows] = useState(() => windowStates(sessions));
  const [returnedViews, setReturnedViews] = useState<ReadonlyMap<string, unknown>>(() => new Map());
  const [notice, setNotice] = useState<{ appId: string; message: string }>();
  const [readyApps, setReadyApps] = useState<ReadonlySet<string>>(() => new Set());
  const views = useRef(new Map<string, CaptureAppView>());

  const registerView = useCallback((appId: string, capture: CaptureAppView) => {
    views.current.set(appId, capture);
    setReadyApps(new Set(views.current.keys()));
    return () => {
      if (views.current.get(appId) === capture) {
        views.current.delete(appId);
        setReadyApps(new Set(views.current.keys()));
      }
    };
  }, []);

  function finish(appId: string, session: DetachedSession, message?: string) {
    sessions.delete(appId);
    if (session.phase !== 'opening' && session.phase !== 'conflict') setReturnedViews((current) => new Map(current).set(appId, session.state));
    if (message) setNotice({ appId, message });
    setWindows(windowStates(sessions));
    saveDetachedSessions(sessions);
  }

  const onMessage = useEffectEvent((event: MessageEvent<unknown>) => {
    const message = readPopOut(event);
    if (!message || !event.source || !('closed' in event.source)) return;
    const entry = Array.from(sessions).find(([, session]) => session.token === message.token);
    if (!entry) return;
    const [appId, session] = entry;
    const popup = event.source as Window;
    if (session.popup && session.popup !== popup) return;

    const app = apps.find(item => item.id === appId);
    if (session.phase === 'conflict') return;
    if (!matchesImplementation(app, message.implementation)) {
      if (session.phase === 'opening') {
        finish(appId, session, 'Configuration changed. Check Applications before detaching.');
        popup.close();
      } else {
        // A reloaded opener must never import a checkpoint from another implementation.
        session.popup = popup;
        session.phase = 'conflict';
        session.status = { level: 'warning', summary: 'Different implementation in pop-out' };
        setWindows(windowStates(sessions));
        setNotice({ appId, message: 'Save work and close the old pop-out before using this version.' });
      }
      return;
    }

    switch (message.type) {
      case 'ready': {
        if (session.phase === 'reconnecting') return;
        if (session.phase === 'opening') {
          const current = views.current.get(appId)?.();
          if (!current || current.busy || !apps.some((app) => app.id === appId)) {
            finish(appId, session, 'The application could not be detached.');
            popup.close();
            return;
          }
          session.state = current.state;
          session.phase = 'detached';
          setWindows(windowStates(sessions));
          saveDetachedSessions(sessions);
        }
        sendPopOut(popup, session.token, { type: 'attach', state: session.state });
        break;
      }
      case 'checkpoint': {
        if (session.phase === 'opening') return;
        const reconnected = session.phase === 'reconnecting';
        session.popup = popup;
        session.phase = 'detached';
        session.state = message.state;
        if (reconnected || JSON.stringify(session.status) !== JSON.stringify(message.status)) {
          session.status = message.status;
          setWindows(windowStates(sessions));
        }
        break;
      }
      case 'request-return': {
        if (session.phase === 'opening') return;
        if (apps.some((app) => app.id === appId)) {
          session.popup = popup;
          sendPopOut(popup, session.token, { type: 'prepare-return' });
        } else {
          sendPopOut(popup, session.token, { type: 'return-declined', message: 'Enable this application in SCOPE before returning it.' });
        }
        break;
      }
      case 'return': {
        if (session.phase === 'opening') return;
        session.state = message.state;
        sendPopOut(popup, session.token, { type: 'returned' });
        finish(appId, session, 'Returned from the pop-out.');
        popup.close();
        if (apps.some((app) => app.id === appId)) onReturn(appId);
        window.focus();
        break;
      }
    }
  });

  const checkWindows = useEffectEvent(() => {
    for (const [appId, session] of sessions) {
      const waiting = session.phase === 'opening' || session.phase === 'reconnecting';
      const now = Date.now();
      if (session.popup?.closed) session.closedAt ??= now;
      // A final pagehide checkpoint can already be queued when closed becomes true.
      const closed = session.closedAt !== undefined && now - session.closedAt >= CHECKPOINT_INTERVAL;
      if (closed || (waiting && now - session.startedAt >= POP_OUT_TIMEOUT)) {
        // A popup that never completed startup has no app state of its own.
        if (waiting) session.popup?.close();
        finish(appId, session, waiting ? 'The pop-out did not connect.'
          : session.phase === 'conflict' ? 'Previous version closed. Starting a new view.' : 'Restored after the pop-out closed.');
      }
    }
  });

  useEffect(() => {
    const listener = (event: MessageEvent<unknown>) => onMessage(event);
    window.addEventListener('message', listener);
    const timer = window.setInterval(() => checkWindows(), CHECKPOINT_INTERVAL);
    return () => {
      window.removeEventListener('message', listener);
      window.clearInterval(timer);
    };
  }, []);

  function open(appId: string) {
    const existing = sessions.get(appId);
    if (existing) {
      existing.popup?.focus();
      return;
    }
    const current = views.current.get(appId)?.();
    if (!current || current.busy) {
      setNotice({ appId, message: 'Wait for the application to finish its current action.' });
      return;
    }
    const token = newPopOutToken();
    const popup = window.open(standaloneUrl(appId, token), '_blank', 'popup,width=1100,height=800');
    if (!popup) {
      setNotice({ appId, message: 'The browser blocked the pop-out. Allow pop-ups for this site and try again.' });
      return;
    }
    setNotice(undefined);
    sessions.set(appId, { token, phase: 'opening', popup, state: current.state, startedAt: Date.now() });
    setWindows(windowStates(sessions));
  }

  function blockers(ids: string[]) {
    return blockedChanges(ids, sessions, id => views.current.get(id)?.());
  }

  function forget(ids: string[]) {
    setReturnedViews(current => {
      const next = new Map(current);
      for (const id of ids) next.delete(id);
      return next;
    });
    setNotice(undefined);
  }
  return { windows, returnedViews, readyApps, notice, registerView, open, blockers, forget };
}
