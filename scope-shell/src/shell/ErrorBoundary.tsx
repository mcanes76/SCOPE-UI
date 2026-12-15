import { Component, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';

import type { ShellApi } from './contracts';
import { initializing } from './health';

export class AppLoadError extends Error {}

function Failure({ appName, shell, error, retry }: Pick<Props, 'appName' | 'shell'> & { error: Error; retry(): void }) {
  const [copy, setCopy] = useState<'success' | 'manual'>();
  const reported = useRef(false);
  const [time] = useState(() => new Date().toISOString());
  const summary = error instanceof AppLoadError ? 'Application module failed to load' : 'Application stopped working';
  const diagnostics = [appName, time, summary, error.stack ?? error.message, String(error.cause ?? '')].join('\n');
  // Passive effects run after the parent session is activated, even on first mount.
  useEffect(() => {
    shell.setStatus({ level: 'unavailable', summary });
    if (!reported.current) shell.logEvent(`${appName}: ${summary}.`);
    reported.current = true;
  }, [appName, shell, summary]);

  async function copyDiagnostics() {
    try {
      await navigator.clipboard.writeText(diagnostics);
      setCopy('success');
    } catch {
      setCopy('manual');
    }
  }

  return (
    <div className="query-state error-state">
      <strong role="alert">{appName} {error instanceof AppLoadError ? 'could not load.' : 'stopped working.'}</strong>
      <span>{error.message}</span>
      <div className="actions">
        <button className="btn" type="button" onClick={retry}>Reload application</button>
        <button className="btn" type="button" onClick={copyDiagnostics}>Copy diagnostics</button>
      </div>
      <span role="status">{copy === 'success' ? 'Diagnostics copied.' : copy === 'manual' ? 'Select and copy the diagnostics below.' : ''}</span>
      {copy === 'manual' && <textarea readOnly aria-label="Diagnostics" value={diagnostics} onFocus={e => e.target.select()} />}
    </div>
  );
}

interface Props {
  shell: ShellApi;
  onRetry(): void;
  appName: string;
  children: ReactNode;
}

/**
 * Keeps a failing application from taking the shell down with it.
 *
 * Applications stay mounted for the whole session, so without a reset a crash
 * would stay on screen until the page is reloaded. The boundary therefore
 * retries the application when the user clicks Reload application and, during
 * development, after every hot code update.
 */
export class AppErrorBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[SCOPE] ${this.props.appName} crashed:`, error, info.componentStack);
  }

  private reset = () => {
    if (!this.state.error) return;
    this.props.shell.setStatus(initializing);
    this.props.onRetry();
    this.setState({ error: null });
  };

  componentDidMount() {
    import.meta.hot?.on('vite:afterUpdate', this.reset);
  }

  componentWillUnmount() {
    import.meta.hot?.off('vite:afterUpdate', this.reset);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <Failure appName={this.props.appName} shell={this.props.shell} error={this.state.error} retry={this.reset} />;
  }
}
