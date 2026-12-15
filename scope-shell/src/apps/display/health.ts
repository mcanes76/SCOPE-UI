import { useEffect, useMemo } from 'react';
import type { ScopeAppProps, ShellApi } from '../../shell/contracts';
import { useConnectivity } from '../../shared/api/network';
import { useNodes } from '../../shared/api/nodes';

export function useDisplayData(shell: ShellApi, selectedId: string | null = null) {
  const nodes = useNodes();
  const connectivity = useConnectivity();
  const byId = useMemo(() => new Map(nodes.data?.map(node => [node.id, node])), [nodes.data]);
  // The globe draws a link only if both endpoints are in the inventory.
  const visibleLinks = useMemo(() => connectivity.data?.links.filter(link =>
    byId.has(link.from) && byId.has(link.to)) ?? [], [byId, connectivity.data]);
  const connections = visibleLinks.length;
  useEffect(() => {
    if (nodes.isError || connectivity.isError) {
      shell.setStatus({ level: 'unavailable', summary: nodes.isError ? 'Could not load node data' : 'Could not load connections' });
      return;
    }
    if (!nodes.data || !connectivity.data) {
      shell.setStatus({ level: 'initializing', summary: 'Waiting for application data' });
      return;
    }
    const attention = nodes.data.filter((n) => n.status !== 'ready').length;
    shell.setStatus({
      dataUpdatedAt: Math.max(nodes.updatedAt ?? 0, connectivity.updatedAt ?? 0),
      level: attention ? 'warning' : 'ready',
      summary: `${nodes.data.length} nodes · ${connections} connections`,
      details: {
        'Selected node': selectedId ?? 'None',
        'Nodes needing attention': attention,
        Connections: connections,
      },
    });
  }, [shell, nodes.updatedAt, connectivity.updatedAt, nodes.data, nodes.isError, connections, connectivity.data, connectivity.isError, selectedId]);
  return { nodes, connectivity, byId, visibleLinks };
}

export default function DisplayMonitor({ shell }: ScopeAppProps) {
  useDisplayData(shell);
  return null;
}
