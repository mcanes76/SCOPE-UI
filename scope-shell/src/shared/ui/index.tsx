/** Small presentational pieces shared by the shell and applications. */
import type { ReactNode } from 'react';
import { errorMessage } from '../../api/errors';
import { statusColor, statusWord, type StatusLevel } from '../status';

export function StatusTag({ level, children }: { level: StatusLevel; children?: ReactNode }) {
  return (
    <span className="status-tag" style={{ ['--st' as string]: statusColor[level] }}>
      {children ?? statusWord[level]}
    </span>
  );
}

export interface TabItem<T extends string> {
  id: T;
  label: string;
}

export function Tabs<T extends string>({ items, value, onChange }: { items: TabItem<T>[]; value: T; onChange: (id: T) => void }) {
  return (
    <nav className="app-tabs" role="tablist">
      {items.map((item) => (
        <button key={item.id} type="button" role="tab" aria-selected={item.id === value} onClick={() => onChange(item.id)}>
          {item.label}
        </button>
      ))}
    </nav>
  );
}

/** Loading and error placeholder for a query. Renders children once data is ready. */
export function QueryGate({ loading, error, onRetry, children }: { loading: boolean; error: unknown; onRetry?: () => void; children: ReactNode }) {
  if (error) {
    return (
      <div className="query-state error-state">
        <strong>Could not load data.</strong>
        <span>{errorMessage(error)}</span>
        {onRetry && <button className="btn" type="button" onClick={onRetry}>Retry</button>}
      </div>
    );
  }
  if (loading) return <div className="query-state">Loading…</div>;
  return <>{children}</>;
}

/** Overlay button group used by the globe and the topology view. */
export function OverlayControls({ children, position = 'top-right' }: { children: ReactNode; position?: 'top-right' | 'top-left' | 'bottom-left' | 'bottom-right' }) {
  return <div className={`overlay overlay-${position}`}>{children}</div>;
}

export { ContextMenu, ContextMenuItem, ContextMenuLabel, ContextMenuNote } from './ContextMenu';
