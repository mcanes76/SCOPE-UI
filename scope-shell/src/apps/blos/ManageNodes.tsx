import { Button } from '../../shared/ui';
import { useEffect, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { networkMode } from '../../api/profiles';
import type { AddNetworkNode, NetworkGroup, UpdateNetworkNode } from '../../shared/api/network';
import type { NetworkNode } from '../../shared/api/nodes';
import { isValidNodeId, MAX_NODE_ID, MIN_NODE_ID, nodesInGroup, supportsBlosLink } from './topologyNodes';

const layerFields = [['blos', 'BLOS'], ['nativeLos', 'Native-LOS'], ['type3', 'Type-3']] as const;

export interface NodeDraft {
  role: AddNetworkNode['role'];
  missionAppId: string;
  nativeLosId: string;
  layers: AddNetworkNode['layers'];
  layer: 'none' | 'blos';
  targetId: string;
  configuredId: string;
}

export const initialNodeDraft: NodeDraft = {
  role: 'Host', missionAppId: '', nativeLosId: '', layers: { blos: true, nativeLos: false, type3: false },
  layer: 'none', targetId: '', configuredId: '',
};

interface Props {
  groups: NetworkGroup[];
  group: NetworkGroup | null;
  inventory: readonly NetworkNode[];
  selectGroup: (id: string) => void;
  draft: NodeDraft;
  setDraft: Dispatch<SetStateAction<NodeDraft>>;
  busy: boolean;
  add: (groupId: string, node: AddNetworkNode) => void;
  update: (groupId: string, nodeId: string, node: UpdateNetworkNode) => void;
  remove: (groupId: string, nodeId: string) => void;
}

export function ManageNodes({ groups, group, inventory, selectGroup, draft, setDraft, busy, add, update, remove }: Props) {
  const canEdit = networkMode === 'mock';
  const configured = groups.flatMap((owner) => (owner.managedNodes ?? []).map((node) => ({ owner, node })));
  const selected = configured.find(({ node }) => node.id === draft.configuredId);
  const targets = group && draft.layer === 'blos' && draft.layers.blos ? nodesInGroup(group, inventory).filter(supportsBlosLink) : [];
  const targetId = targets.some((node) => node.id === draft.targetId) ? draft.targetId : '';
  const groupId = selected?.owner.id ?? group?.id;
  const isEditing = Boolean(selected);

  useEffect(() => {
    if (draft.configuredId && !isEditing) setDraft(initialNodeDraft);
    else if (draft.targetId !== targetId) setDraft((current) => ({ ...current, targetId }));
  }, [draft.configuredId, draft.targetId, isEditing, targetId, setDraft]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const missionAppId = Number(draft.missionAppId);
    const nativeLosId = Number(draft.nativeLosId);
    if (!canEdit || busy || !groupId || !isValidNodeId(missionAppId) || !isValidNodeId(nativeLosId)) return;
    const fields = { role: draft.role, missionAppId, nativeLosId, layers: draft.layers };
    if (selected) {
      update(groupId, selected.node.id, fields);
      return;
    }
    if (draft.layer === 'blos' && !targetId) return;
    add(groupId, {
      ...fields,
      connection: draft.layer === 'blos' ? { layer: 'blos', targetId } : undefined,
    });
  }

  return (
    <section className="card node-management" aria-label="Configured Topology Nodes">
      <h3>Configured Topology Nodes</h3>
      <label>Configured node
        <select value={selected?.node.id ?? ''} disabled={busy} onChange={(event) => {
          const entry = configured.find(({ node }) => node.id === event.target.value);
          setDraft(entry ? {
            ...initialNodeDraft, configuredId: entry.node.id, role: entry.node.role,
            missionAppId: String(entry.node.missionAppId), nativeLosId: String(entry.node.nativeLosId), layers: entry.node.layers,
          } : initialNodeDraft);
        }}>
          <option value="">New node</option>
          {configured.map(({ owner, node }) => (
            <option key={node.id} value={node.id}>{node.label} · Mission App ID {node.missionAppId} · {owner.name}</option>
          ))}
        </select>
      </label>
      <label>Network group
        <select value={groupId ?? ''} onChange={(event) => selectGroup(event.target.value)} disabled={busy || !groups.length || Boolean(selected)}>
          {!groups.length && <option value="">No groups available</option>}
          {groups.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
      </label>
      <p className="note">{canEdit ? 'Configure simulated topology nodes here. Use Join for network membership.' : 'Topology node editing is unavailable in Live API mode.'}</p>
      <form onSubmit={submit}>
        <fieldset className="node-fields" disabled={!canEdit || !groupId || busy}>
          <label className="node-field-wide">Role
            <select value={draft.role} onChange={(event) => setDraft({ ...draft, role: event.target.value === 'Support' ? 'Support' : 'Host' })}>
              <option>Host</option><option>Support</option>
            </select>
          </label>
          {([['missionAppId', 'Mission App ID'], ['nativeLosId', 'Native-LOS ID']] as const).map(([field, label]) => (
            <label key={field}>{label} ({MIN_NODE_ID}–{MAX_NODE_ID})
              <input type="number" required min={MIN_NODE_ID} max={MAX_NODE_ID} step={1} value={draft[field]} onChange={(event) => setDraft({ ...draft, [field]: event.target.value })} />
            </label>
          ))}
          {layerFields.map(([field, label]) => (
            <label key={field} className={field === 'type3' ? 'node-field-wide' : undefined}>{label}
              <select value={String(draft.layers[field])} onChange={(event) => {
                const active = event.target.value === 'true';
                setDraft({ ...draft, layers: { ...draft.layers, [field]: active }, targetId: field === 'blos' && !active ? '' : draft.targetId });
              }}>
                <option value="true">Active</option><option value="false">Inactive</option>
              </select>
            </label>
          ))}
          {!isEditing && (
            <>
              <label className="node-field-wide">Connect Layer
                <select value={draft.layer} onChange={(event) => setDraft({ ...draft, layer: event.target.value === 'blos' ? 'blos' : 'none', targetId: '' })}>
                  <option value="none">None (just add)</option>
                  <option value="blos">BLOS</option>
                  <option disabled>Native-LOS (unavailable)</option>
                  <option disabled>Type-3 (unavailable)</option>
                </select>
              </label>
              <label className="node-field-wide">Connect To
                <select value={targetId} onChange={(event) => setDraft({ ...draft, targetId: event.target.value })} disabled={draft.layer === 'none' || targets.length === 0} required={draft.layer === 'blos'}>
                  <option value="">{draft.layer === 'none' ? 'No link' : targets.length ? 'Select a compatible node' : 'No compatible nodes'}</option>
                  {targets.map((node) => <option key={node.id} value={node.id}>{node.label} ({node.missionAppId ?? node.id})</option>)}
                </select>
              </label>
              {draft.layer === 'blos' && <p className="note node-field-wide">Both nodes must have BLOS set to Active.</p>}
            </>
          )}
          <Button type="button" className="node-field-wide" onClick={() => setDraft(initialNodeDraft)}>Clear node draft</Button>
          <Button variant="primary" className="node-field-wide" type="submit" disabled={!selected && draft.layer === 'blos' && !targetId}>
            {selected ? 'Update Node' : 'Add Node'}
          </Button>
        </fieldset>
      </form>
      {selected && (
        <fieldset className="node-fields node-removal" disabled={!canEdit || busy}>
          <Button variant="action" className="group-leave node-field-wide" onClick={() => remove(selected.owner.id, selected.node.id)}>Remove Selected Node</Button>
        </fieldset>
      )}
    </section>
  );
}
