import { useEffect, useState } from 'react';
import { catalogReader, type Resolution } from '../apps/registry';
import { useShellActions } from './ShellContext';

export interface Registration {
  current: Resolution;
  pending?: Resolution;
  affected: string[];
  error: string;
  accept(): void;
}

export function useRegisteredApps() {
  const [reader] = useState(catalogReader);
  const [result, setResult] = useState<Awaited<ReturnType<typeof reader.refresh>>>();
  const { logEvent } = useShellActions();
  useEffect(() => {
    let lastError = '';
    async function refresh() {
      const next = await reader.refresh();
      if (!next) return;
      if (next.error && next.error !== lastError) {
        logEvent('Application configuration could not be loaded.', 'error', undefined, next.error);
      }
      lastError = next.error;
      setResult(next);
    }
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      reader.cancel();
    };
  }, [reader, logEvent]);

  if (!result) return null;
  return {
    ...result,
    accept() {
      if (!result.pending) return;
      reader.accept(result.pending);
      setResult({ current: result.pending, pending: undefined, affected: [], error: '' });
    },
  } satisfies Registration;
}
