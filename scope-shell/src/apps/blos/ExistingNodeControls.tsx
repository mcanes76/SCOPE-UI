import { useState } from 'react';
import { API_MODE } from '../../api/client';
import { errorMessage } from '../../api/errors';
import type { NetworkGroup } from '../../shared/api/network';
import type { NodeRecord } from '../../shared/api/nodes';
import { LayerBadge } from '../../shared/ui';

export interface ExistingNodeSelection {
  nodeId: string;
  groupId: string;
}

interface Props {
  inventory: readonly NodeRecord[];
  groups: readonly NetworkGroup[];
  selection: ExistingNodeSelection;
  onSelectionChange: (selection: ExistingNodeSelection) => void;
  busy: boolean;
  onAssign: (nodeId: string, groupId: string, expectedGroupId: string | null) => Promise<string | undefined>;
  onSetBlos: (nodeId: string, active: boolean) => Promise<void>;
}

export function ExistingNodeControls({ inventory, groups, selection, onSelectionChange, busy, onAssign, onSetBlos }: Props) {
  const [feedback, setFeedback] = useState<{ text: string; failed?: boolean } | null>(null);
  const node = inventory.find((entry) => entry.id === selection.nodeId);
  const group = groups.find((entry) => entry.members.includes(selection.nodeId));
  const destination = groups.find((entry) => entry.id === selection.groupId);
  const canEdit = API_MODE === 'mock';
  const blosActive = node?.layers?.blos === true;

  async function update(action: () => Promise<string | void>, success: string) {
    setFeedback(null);
    try {
      const notice = await action();
      setFeedback({ text: notice ? `${success} ${notice}` : success });
    } catch (error) {
      setFeedback({ text: errorMessage(error), failed: true });
    }
  }

  return (
    <section className="card node-management existing-node-controls" aria-label="Existing Nodes">
      <h3>Existing Nodes</h3>
      <label>Node
        <select value={node?.id ?? ''} disabled={busy || !inventory.length} onChange={(event) => {
          const nodeId = event.target.value;
          setFeedback(null);
          onSelectionChange({ nodeId, groupId: groups.find((entry) => entry.members.includes(nodeId))?.id ?? '' });
        }}>
          <option value="" disabled>Choose a discovered node</option>
          {inventory.map((entry) => <option key={entry.id} value={entry.id}>{entry.label} ({entry.id})</option>)}
        </select>
      </label>
      {!canEdit && <p className="note">Node changes in this panel are available in Mock API mode.</p>}
      {node && (
        <>
          <dl className="kv">
            <dt>Current BLOS group</dt><dd>{group?.name ?? 'Unassigned'}</dd>
            <dt>BLOS</dt><dd><LayerBadge active={node.layers?.blos} /></dd>
            <dt>Native-LOS</dt><dd><LayerBadge active={node.layers?.nativeLos} /></dd>
          </dl>
          <label>Destination BLOS group
            <select value={destination?.id ?? ''} disabled={!canEdit || busy || !groups.length} onChange={(event) => {
              setFeedback(null);
              onSelectionChange({ ...selection, groupId: event.target.value });
            }}>
              <option value="" disabled>Choose a BLOS group</option>
              {groups.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
          </label>
          <div className="actions">
            <button className="btn small action group-join" type="button" disabled={!canEdit || busy || !destination || destination.id === group?.id}
              onClick={() => {
                if (destination) void update(() => onAssign(node.id, destination.id, group?.id ?? null), `${node.label} joined ${destination.name}.`);
              }}>
              {group ? 'Move to group' : 'Assign to group'}
            </button>
            <button className="btn small" type="button" disabled={!canEdit || busy}
              onClick={() => void update(() => onSetBlos(node.id, !blosActive), `BLOS ${blosActive ? 'deactivated' : 'activated'} for ${node.label}.`)}>
              {blosActive ? 'Deactivate BLOS' : 'Activate BLOS'}
            </button>
          </div>
          <p className={feedback?.failed ? 'error-text' : 'note'} role="status">{feedback?.text}</p>
        </>
      )}
    </section>
  );
}
