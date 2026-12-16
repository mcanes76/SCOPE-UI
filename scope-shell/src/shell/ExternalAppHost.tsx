import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { LoadingState } from '../shared/ui';
import { mountAdapter } from './adapterHost';
import type { AdapterAppManifest, EmbeddedAppManifest, ScopeAppProps } from './contracts';
import { mountFrame } from './embeddedFrame';
import { AppLoadError } from './ErrorBoundary';

interface Props extends ScopeAppProps {
  app: EmbeddedAppManifest | AdapterAppManifest;
  active: boolean;
}

export function ExternalAppHost({ app, shell, active, viewTransfer }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [failure, setFailure] = useState<Error>();
  const [loading, setLoading] = useState(true);
  const host = useRef<ReturnType<typeof mountFrame> | undefined>(undefined);
  const isActive = useEffectEvent(() => active && !document.hidden);

  useEffect(() => {
    // Stop recursion if a missing frame URL falls back to the shell's index.html.
    if (window.frameElement?.hasAttribute('data-scope-frame')) {
      throw new AppLoadError('The embedded URL opened another copy of the shell.');
    }
    const options = {
      shell, viewTransfer, active: isActive, loading: setLoading,
      fail: (message: string) => setFailure(new AppLoadError(message)),
    };
    const session = app.hosting === 'adapter'
      ? mountAdapter(container.current!, { ...options, app })
      : mountFrame(container.current!, { ...options, app });
    host.current = session;
    return () => {
      session.dispose();
      host.current = undefined;
    };
  }, [app, shell, viewTransfer]);

  useEffect(() => { host.current?.visibility(); }, [active]);

  if (failure) throw failure;
  return (
    <div className="embedded-host" aria-busy={loading}>
      {loading && <LoadingState>Loading {app.name}...</LoadingState>}
      <div className="embedded-content" ref={container} hidden={loading} />
    </div>
  );
}
