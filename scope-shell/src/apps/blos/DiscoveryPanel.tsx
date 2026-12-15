import type { NodeRecord } from '../../shared/api/nodes';
import { Button, DataTable, StatusTag } from '../../shared/ui';
import type { MulticastGroup } from './api';
import type { NativeLosIndex } from './topologyNodes';

interface Props {
  nodeList: NodeRecord[];
  groupList: MulticastGroup[];
  membership: ReadonlyMap<string, MulticastGroup>;
  nativeLos: NativeLosIndex;
  unassigned: number;
  notice: string;
  error: string;
  joining: boolean;
  leaving: boolean;
  targetFor(id: string): MulticastGroup | null | undefined;
  chooseTarget(id: string, groupId: string): void;
  onAssign(id: string): void;
  onLeave(group: MulticastGroup, id: string): void;
}

export default function DiscoveryPanel({
  nodeList, groupList, membership, nativeLos, unassigned, notice, error,
  joining, leaving, targetFor, chooseTarget, onAssign, onLeave,
}: Props) {
  return (
    <div className="app-body">
      <div className="summary">
        <strong>{nodeList.length} nodes</strong>
        <span>{unassigned} without a BLOS group · {groupList.length} BLOS group{groupList.length === 1 ? '' : 's'}</span>
      </div>
      <p className={error ? 'error-text' : 'note'} role="status">{error || notice}</p>
      <DataTable label="Discovered nodes" empty="No nodes discovered."
        columns={['Node', 'BLOS Group', 'Native-LOS Network', 'Availability / action']}>
        {nodeList.map((n) => {
          const g = membership.get(n.id);
          const networks = nativeLos.memberships.get(n.id) ?? [];
          const peers = nativeLos.peers(n.id);
          return (
            <tr key={n.id}>
              <td><strong>{n.id}</strong><small>{n.label}</small></td>
              <td>{g ? g.name : <span className="muted">Unassigned</span>}</td>
              <td>
                {networks.map((network) => network.name).join(', ') || '—'}
                {peers && <small>Direct peers: {peers}</small>}
              </td>
              <td>
                <div className="actions">
                  <StatusTag level={n.status} />
                  {g && (
                    <Button small variant="action" className="group-leave" disabled={leaving} aria-label={`Leave ${g.name} for ${n.id}`} title={`Remove ${n.id} from ${g.name}`} onClick={() => void onLeave(g, n.id)}>
                      <span aria-hidden="true">−</span>
                      Leave {g.name}
                    </Button>
                  )}
                  {!g && groupList.length > 0 && (
                    <span className="assign">
                      <select
                        aria-label={`BLOS group for ${n.id}`}
                        value={targetFor(n.id)?.id ?? ''}
                        onChange={(e) => chooseTarget(n.id, e.target.value)}
                        disabled={joining || leaving}
                      >
                        <option value="" disabled>Choose a BLOS group</option>
                        {groupList.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                      </select>
                      <Button small variant="action" className="group-join" disabled={!targetFor(n.id) || joining || leaving} aria-label={`Join group for ${n.id}`} onClick={() => onAssign(n.id)}>
                        <span aria-hidden="true">+</span>
                        Join Group
                      </Button>
                    </span>
                  )}
                  {!g && groupList.length === 0 && (
                    <span className="muted small-text">Create a group to assign this node</span>
                  )}
                </div>
              </td>
            </tr>
          );
        })}
      </DataTable>
    </div>
  );
}
