import { memo, type ReactNode } from 'react';
import type { NetworkNode } from '../../shared/api/nodes';
import { DataTable, LayerBadge } from '../../shared/ui';

export const NodeTable = memo(function NodeTable({ label, nodes, ownshipBlosAction, nativeLosPeers }: {
  label: string;
  nodes: NetworkNode[];
  ownshipBlosAction?: ReactNode;
  nativeLosPeers?: (nodeId: string) => string;
}) {
  return (
    <DataTable label={label} wrapperClass="blos-node-table" empty="No nodes in this group."
      columns={['Platform / Label', 'Mission App ID', 'Native-LOS ID', 'BLOS', 'Native-LOS', 'Lat', 'Lon',
        ...(nativeLosPeers ? ['Direct Native-LOS Peers'] : [])]}>
      {nodes.map((node) => (
        <tr key={node.id}>
          <td>{node.label}</td>
          <td className="mono">{node.missionAppId ?? '—'}</td>
          <td className="mono">{node.nativeLosId ?? '—'}</td>
          <td>
            <div className="actions">
              <LayerBadge active={node.layers?.blos} />
              {node.ownship && ownshipBlosAction}
            </div>
          </td>
          <td><LayerBadge active={node.layers?.nativeLos} /></td>
          <td className="mono">{node.lat?.toFixed(5) ?? '—'}</td>
          <td className="mono">{node.lon?.toFixed(5) ?? '—'}</td>
          {nativeLosPeers && <td>{nativeLosPeers(node.id) || '—'}</td>}
        </tr>
      ))}
    </DataTable>
  );
});
