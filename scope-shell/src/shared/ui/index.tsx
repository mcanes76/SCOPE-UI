import type { ReactNode } from 'react';

export { IconButton } from './Tooltip';
export { Button } from './Button';
export { DataTable } from './DataTable';
export { Dialog } from './Dialog';
export { Tabs, TabPanel, useTabs, type TabItem } from './Tabs';
export { StatusTag } from './StatusTag';
export { LoadingState, EmptyState, ErrorState, QueryGate } from './QueryState';

export function LayerBadge({ active }: { active?: boolean }) {
  if (active === undefined) return <span className="muted" title="Unavailable">—</span>;
  return <span className={active ? 'layer-badge active' : 'layer-badge'}>{active ? 'Active' : 'Inactive'}</span>;
}

export function ConnectionLegend() {
  return <span className="overlay-hint connection-legend"><span>BLOS</span><span className="native-los-key">Native-LOS</span></span>;
}

/** Overlay button group used by the globe and the topology view. */
export function OverlayControls({ children, position = 'top-right' }: { children: ReactNode; position?: 'top-right' | 'top-left' | 'bottom-left' | 'bottom-right' }) {
  return <div className={`overlay overlay-${position}`}>{children}</div>;
}

export { ContextMenu, ContextMenuItem, ContextMenuLabel, ContextMenuNote } from './ContextMenu';
