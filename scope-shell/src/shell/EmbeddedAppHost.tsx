import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { LoadingState } from '../shared/ui';
import type { EmbeddedAppManifest, ScopeAppProps } from './contracts';
import { mountFrame } from './embeddedFrame';
import { AppLoadError } from './ErrorBoundary';

interface Props extends ScopeAppProps {
  app: EmbeddedAppManifest;
  active: boolean;
}

export function EmbeddedAppHost({ app, shell, active, viewTransfer }: Props) {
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
    const session = mountFrame(container.current!, {
      app, shell, viewTransfer, active: isActive, loading: setLoading,
      fail: message => setFailure(new AppLoadError(message)),
    });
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
