import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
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

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[SCOPE] ${this.props.appName} crashed:`, error, info.componentStack);
  }

  private reset = () => {
    if (this.state.error) this.setState({ error: null });
  };

  componentDidMount() {
    import.meta.hot?.on('vite:afterUpdate', this.reset);
  }

  componentWillUnmount() {
    import.meta.hot?.off('vite:afterUpdate', this.reset);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="query-state error-state">
        <strong>{this.props.appName} stopped working.</strong>
        <span>{this.state.error.message}</span>
        <button className="btn" type="button" onClick={this.reset}>Reload application</button>
      </div>
    );
  }
}
