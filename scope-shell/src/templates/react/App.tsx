import { useState } from 'react';
import type { ScopeAppProps } from '../../shell/contracts';
import { useAppView } from '../../shared/appView';
import { Button, DataTable, QueryGate, StatusTag } from '../../shared/ui';
import { useAppData } from './health';

export default function App({ shell, viewTransfer }: ScopeAppProps) {
  const nodes = useAppData(shell);
  const [filter, setFilter] = useState(() => {
    const saved = viewTransfer?.initialState;
    return saved && typeof saved === 'object' && 'filter' in saved && typeof saved.filter === 'string'
      ? saved.filter : '';
  });
  // Transfer view preferences only. Read the latest records in each window.
  useAppView(viewTransfer, () => ({ state: { filter } }));

  const search = filter.trim().toLowerCase();
  const rows = (nodes.data ?? []).filter(node => (node.id + ' ' + node.label).toLowerCase().includes(search));
  return (
    <div className="app-root">
      <div className="tab-panel scroll">
        <div className="app-body">
          <QueryGate loading={nodes.isLoading} error={nodes.error} onRetry={() => nodes.refetch()}>
            <div className="summary">
              <label>Filter nodes <input type="search" value={filter} placeholder="Name or ID"
                onChange={event => setFilter(event.target.value)} /></label>
              <Button small onClick={() => nodes.refetch()}>Refresh</Button>
            </div>
            <DataTable label="Nodes" columns={['ID', 'Name', 'Status']}
              empty={search ? 'No nodes match this filter.' : 'No nodes returned.'}>
              {rows.map(node => (
                <tr key={node.id}>
                  <th scope="row">{node.id}</th>
                  <td>{node.label}</td>
                  <td><StatusTag level={node.status} /></td>
                </tr>
              ))}
            </DataTable>
          </QueryGate>
        </div>
      </div>
    </div>
  );
}
