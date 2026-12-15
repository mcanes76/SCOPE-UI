import type { NodeRecord } from '../../shared/api/nodes';
import { statusWord } from '../../shared/status';
import { Button, DataTable, LayerBadge, StatusTag } from '../../shared/ui';

interface Props {
  nodeList: NodeRecord[];
  selectedId: string | null;
  onSelect(id: string): void;
  onCenter(node: NodeRecord): void;
}

export default function NodeInventory({ nodeList, selectedId, onSelect, onCenter }: Props) {
  return (
    <div className="app-body">
      <DataTable label="Node inventory" empty="No nodes in the inventory."
        columns={['Node', 'Latitude', 'Longitude', 'Status', 'Native-LOS', 'Action']}>
        {nodeList.map((n) => (
          <tr key={n.id} className={`selectable ${n.id === selectedId ? 'selected' : ''}`} onClick={() => onSelect(n.id)}>
            <td>
              <button className="node-select" type="button" aria-pressed={n.id === selectedId}
                onClick={event => { event.stopPropagation(); onSelect(n.id); }}>
                <strong>{n.id}</strong><small>{n.label}</small>
              </button>
            </td>
            <td className="mono">{n.lat.toFixed(2)}°</td>
            <td className="mono">{n.lon.toFixed(2)}°</td>
            <td><StatusTag level={n.status}>{statusWord[n.status]}</StatusTag></td>
            <td><LayerBadge active={n.layers?.nativeLos} /></td>
            <td>
              <Button small variant="action" className="action-purple" aria-label={`Center on globe: ${n.id}`} onClick={(e) => {
                e.stopPropagation();
                onCenter(n);
              }}>
                Center on globe
              </Button>
            </td>
          </tr>
        ))}
      </DataTable>
      <p className="note">Display draws connections from BLOS topology when both nodes have positions in the node inventory.</p>
    </div>
  );
}
