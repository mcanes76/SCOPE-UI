import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { CaptureAppView } from '../shared/appView';
import type { AppStatus } from './contracts';
import { CHECKPOINT_INTERVAL, isPopOutToken, POP_OUT_TIMEOUT, readPopOut, sendPopOut } from './popOutMessages';

type Phase = 'standalone' | 'connecting' | 'unavailable' | 'active' | 'requesting' | 'returning' | 'returned';

export function usePopOut(token: string | null, status: AppStatus | undefined, implementation: string) {
  const opener = window.opener as Window | null;
  const [phase, setPhase] = useState<Phase>(() => token === null ? 'standalone' : isPopOutToken(token) && opener ? 'connecting' : 'unavailable');
  const [notice, setNotice] = useState<string>();
  const [initialState, setInitialState] = useState<unknown>();
  const [appReady, setAppReady] = useState(false);
  const view = useRef<CaptureAppView | undefined>(undefined);
  const lastCheckpoint = useRef({ serialized: '', sentAt: 0 });
  const lastView = useRef<unknown>(undefined);
  const finalView = useRef<unknown>(undefined);
  const current = useRef({ phase, status });
  useLayoutEffect(() => { current.current = { phase, status }; }, [phase, status]);

  const registerView = useCallback((_appId: string, capture: CaptureAppView) => {
    view.current = capture;
    setAppReady(true);
    return () => {
      if (view.current === capture) {
        view.current = undefined;
        setAppReady(false);
      }
    };
  }, []);

  const receive = useEffectEvent((event: MessageEvent<unknown>) => {
    const message = readPopOut(event);
    if (!opener || event.source !== opener || !message || message.token !== token) return;

    if (message.type === 'attach' && phase === 'connecting') {
      lastView.current = message.state;
      setInitialState(() => message.state);
      setPhase('active');
    } else if (message.type === 'return-declined' && phase === 'requesting') {
      setNotice(message.message);
      setPhase('active');
    } else if (message.type === 'prepare-return' && phase === 'requesting') {
      const snapshot = view.current?.();
      if (!snapshot || snapshot.busy) {
        setNotice('Wait for the application to finish its current action.');
        setPhase('active');
        return;
      }
      finalView.current = snapshot.state;
      // Freeze the source before the opener is allowed to mount the editor.
      flushSync(() => setPhase('returning'));
      sendPopOut(opener, message.token, { type: 'return', state: snapshot.state }, implementation);
    } else if (message.type === 'returned' && phase === 'returning') {
      setPhase('returned');
      window.close();
    }
  });

  useEffect(() => {
    if (!opener || !isPopOutToken(token)) return;
    const listener = (event: MessageEvent<unknown>) => receive(event);
    window.addEventListener('message', listener);
    sendPopOut(opener, token, { type: 'ready' }, implementation);
    return () => window.removeEventListener('message', listener);
  }, [opener, token, implementation]);

  useEffect(() => {
    if (phase !== 'connecting' && phase !== 'requesting' && phase !== 'returning') return;
    const timer = window.setTimeout(() => {
      if (phase === 'connecting') setPhase('unavailable');
      else if (phase === 'requesting' || opener?.closed) {
        setNotice('The shell did not respond. Your edits are still in this window.');
        setPhase('active');
      } else {
        setNotice('The shell did not confirm the return. Try again when the shell is available.');
      }
    }, POP_OUT_TIMEOUT);
    return () => window.clearTimeout(timer);
  }, [opener, phase]);

  const checkpoint = useCallback((force = false) => {
    const { phase, status } = current.current;
    if (!opener || opener.closed || !isPopOutToken(token) || (phase !== 'active' && phase !== 'requesting')) return;
    const snapshot = view.current?.();
    // A failed component unregisters its view. Keep its last draft while reporting health.
    if (snapshot) lastView.current = snapshot.state;
    const payload = { type: 'checkpoint' as const, state: lastView.current, status };
    const serialized = JSON.stringify(payload);
    const now = Date.now();
    // An unchanged heartbeat lets a reloaded shell reconnect to this window.
    if (force || serialized !== lastCheckpoint.current.serialized || now - lastCheckpoint.current.sentAt >= 2_000) {
      sendPopOut(opener, token, payload, implementation);
      lastCheckpoint.current = { serialized, sentAt: now };
    }
  }, [opener, token, implementation]);

  const editing = phase === 'active' || phase === 'requesting';
  useEffect(() => {
    if (!editing) return;
    const pageHidden = () => checkpoint(true);
    const timer = window.setInterval(() => checkpoint(), CHECKPOINT_INTERVAL);
    window.addEventListener('pagehide', pageHidden);
    return () => {
      window.removeEventListener('pagehide', pageHidden);
      window.clearInterval(timer);
    };
  }, [editing, checkpoint]);

  function requestReturn() {
    if (!opener || opener.closed || !isPopOutToken(token)) {
      setNotice('The original shell window is closed. Your edits are still in this window.');
      if (phase === 'returning') setPhase('active');
      return;
    }
    if (phase === 'returning') {
      sendPopOut(opener, token, { type: 'return', state: finalView.current }, implementation);
      return;
    }
    const snapshot = view.current?.();
    if (!snapshot || snapshot.busy) {
      setNotice('Wait for the application to finish its current action.');
      return;
    }
    setNotice(undefined);
    setPhase('requesting');
    sendPopOut(opener, token, { type: 'request-return' }, implementation);
  }

  return { phase, notice, initialState, appReady, registerView, requestReturn, checkpoint };
}
