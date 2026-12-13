import type { ReactNode } from 'react';
import type { NetworkNode } from '../../shared/api/nodes';
import { LayerBadge } from '../../shared/ui';

export function NodeTable({ nodes, ownshipBlosAction, nativeLosPeers }: {
  nodes: NetworkNode[];
  ownshipBlosAction?: ReactNode;
  nativeLosPeers?: (nodeId: string) => string;
}) {
  return (
    <div className="table-wrap blos-node-table">
      <table>
        <thead><tr>
          <th>Platform / Label</th><th>Mission App ID</th><th>Native-LOS ID</th><th>BLOS</th><th>Native-LOS</th><th>Lat</th><th>Lon</th>
          {nativeLosPeers && <th>Direct Native-LOS Peers</th>}
        </tr></thead>
        <tbody>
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
          {!nodes.length && <tr><td colSpan={nativeLosPeers ? 8 : 7} className="muted">No nodes in this group.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
