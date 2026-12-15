import type { ReactNode } from 'react';
import { errorMessage } from '../../api/errors';
import { Button } from './Button';

export function LoadingState({ children = 'Loading...' }: { children?: ReactNode }) {
  return <div role="status" className="query-state">{children}</div>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <span className="muted">{children}</span>;
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="query-state error-state">
      <strong role="alert">Could not load data. {errorMessage(error)}</strong>
      {onRetry && <Button onClick={onRetry}>Retry</Button>}
    </div>
  );
}

export function QueryGate({ loading, error, onRetry, children }: {
  loading: boolean; error: unknown; onRetry?: () => void; children: ReactNode;
}) {
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (loading) return <LoadingState />;
  return <>{children}</>;
}
