import { useEffect, useState } from 'react';
import { defaultApps, loadRegisteredApps } from '../apps/registry';
import type { ScopeAppManifest } from './contracts';
import { useShellActions } from './ShellContext';

export function useRegisteredApps() {
  const [apps, setApps] = useState<readonly ScopeAppManifest[] | null>(null);
  const { logEvent } = useShellActions();

  useEffect(() => {
    const lifetime = new AbortController();
    let refreshing = false;
    let lastError: string | undefined;

    async function refresh() {
      if (refreshing) return;
      refreshing = true;
      try {
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(5_000)]);
        const next = await loadRegisteredApps(signal);
        if (lifetime.signal.aborted) return;
        setApps((current) => current?.length === next.length && current.every((app, index) => app === next[index])
          ? current
          : next);
        lastError = undefined;
      } catch (error) {
        if (lifetime.signal.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        if (message !== lastError) logEvent('Application configuration could not be loaded.', 'error', undefined, message);
        lastError = message;
        setApps((current) => current ?? defaultApps);
      } finally {
        refreshing = false;
      }
    }

    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      lifetime.abort();
    };
  }, [logEvent]);

  return apps;
}
