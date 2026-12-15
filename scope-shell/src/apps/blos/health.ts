import { useEffect, useMemo } from 'react';
import type { ScopeAppProps, ShellApi } from '../../shell/contracts';
import { useConnectivity } from '../../shared/api/network';
import { useNodes } from '../../shared/api/nodes';
import { useGroups, type MulticastGroup } from './api';

export function useBlosData(shell: ShellApi) {
  const nodes = useNodes();
  const groups = useGroups();
  const connectivity = useConnectivity();
  const membership = useMemo(() => {
    const index = new Map<string, MulticastGroup>();
    for (const group of groups.data ?? []) {
      for (const id of group.members) if (!index.has(id)) index.set(id, group);
    }
    return index;
  }, [groups.data]);
  const unassigned = useMemo(() => nodes.data?.filter(node => !membership.has(node.id)).length ?? 0,
    [nodes.data, membership]);
  useEffect(() => {
    if (nodes.isError || groups.isError || connectivity.isError) {
      shell.setStatus({ level: 'unavailable', summary: 'Could not load BLOS data' });
      return;
    }
    if (!nodes.data || !groups.data || !connectivity.data) {
      shell.setStatus({ level: 'initializing', summary: 'Waiting for application data' });
      return;
    }
    const attention = nodes.data.filter((n) => n.status !== 'ready').length;
    shell.setStatus({
      dataUpdatedAt: Math.max(nodes.updatedAt ?? 0, groups.updatedAt ?? 0, connectivity.updatedAt ?? 0),
      level: attention ? 'warning' : 'ready',
      summary: `${groups.data.length} groups · ${unassigned} ungrouped`,
      details: {
        Groups: groups.data.length,
        'Discovered nodes': nodes.data.length,
        'Configured nodes': groups.data.reduce((total, group) => total + (group.managedNodes?.length ?? 0), 0),
        Unassigned: unassigned,
        'Nodes needing attention': attention,
      },
    });
  }, [shell, nodes.updatedAt, groups.updatedAt, connectivity.updatedAt, nodes.data, groups.data, nodes.isError, groups.isError, connectivity.data, connectivity.isError, unassigned]);
  return { nodes, groups, connectivity, membership, unassigned };
}

export default function BlosMonitor({ shell }: ScopeAppProps) {
  useBlosData(shell);
  return null;
}
