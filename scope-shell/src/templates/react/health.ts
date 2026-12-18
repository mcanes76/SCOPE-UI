import { useEffect } from 'react';
import { useNodes } from '../../shared/api/nodes';
import type { ScopeAppProps, ShellApi } from '../../shell/contracts';

// Both the background monitor and the view subscribe to the same resource.
export function useAppData(shell: ShellApi) {
  const query = useNodes();
  const { data, isError, updatedAt } = query;
  useEffect(() => {
    if (isError) {
      shell.setStatus({ level: 'unavailable', summary: 'Could not load nodes', dataUpdatedAt: updatedAt });
    } else if (!data) {
      shell.setStatus({ level: 'initializing', summary: 'Loading nodes' });
    } else {
      const warnings = data.filter(node => node.status === 'warning').length;
      shell.setStatus({
        level: warnings ? 'warning' : 'ready',
        summary: warnings ? warnings + ' need attention' : data.length + ' nodes',
        dataUpdatedAt: updatedAt,
      });
    }
  }, [shell, data, isError, updatedAt]);
  return query;
}

export default function Monitor({ shell }: ScopeAppProps) {
  useAppData(shell);
  return null;
}
