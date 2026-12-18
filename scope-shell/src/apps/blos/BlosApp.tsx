import { lazy, Suspense, useMemo, useRef, useState, type FormEvent } from 'react';
import { networkMode } from '../../api/profiles';
import { errorMessage } from '../../api/errors';
import type { ScopeAppProps } from '../../shell/contracts';
import DiscoveryPanel from './DiscoveryPanel';
import { useVisited } from '../../shared/useVisited';
import { useAppView } from '../../shared/appView';
import { useSetNodeBlos } from '../../shared/api/nodes';
import { Button, LoadingState, QueryGate, Tabs, TabPanel, useTabs } from '../../shared/ui';
import { useAddTopologyNode, useCreateGroup, useDeleteGroup, useJoinGroup, useLeaveGroup, useRemoveTopologyNode, useRenameGroup, useSetNodeGroup, useUpdateTopologyNode, type MulticastGroup } from './api';
import { ExistingNodeControls, type ExistingNodeSelection } from './ExistingNodeControls';
import { initialNodeDraft, ManageNodes, type NodeDraft } from './ManageNodes';
import { NodeTable } from './NodeTable';
import { indexNativeLos, nodesInGroup } from './topologyNodes';
import { DEFAULT_TOPOLOGY_CAMERA, type TopologyCamera } from './topology/camera';
import { useBlosData } from './health';
import './blos.css';

type Tab = 'groups' | 'discovery' | 'topology' | 'manage';
interface BlosView {
  tab: Tab;
  selectedGroupId: string | null;
  selectedNodeId: string | null;
  newName: string;
  assignTo: Record<string, string>;
  renaming: { id: string; name: string } | null;
  topologyCamera: TopologyCamera;
  topologyGroupId: string | null;
  collapsedGroups: string[];
  nodeDraft: NodeDraft;
  existingNodeSelection: ExistingNodeSelection;
}

export default function BlosApp({ shell, viewTransfer }: ScopeAppProps) {
  const initial = viewTransfer?.initialState as BlosView | undefined;
  const { nodes, groups, connectivity, membership, unassigned } = useBlosData(shell);
  const setNodeBlos = useSetNodeBlos();
  const createGroup = useCreateGroup();
  const joinGroup = useJoinGroup();
  const leaveGroup = useLeaveGroup();
  const renameGroup = useRenameGroup();
  const deleteGroup = useDeleteGroup();
  const addNode = useAddTopologyNode();
  const updateNode = useUpdateTopologyNode();
  const removeNode = useRemoveTopologyNode();
  const setNodeGroup = useSetNodeGroup();

  const [tab, setTab] = useState<Tab>(initial?.tab ?? 'groups');
  const tabs = useTabs(tab);
  const discoveryVisited = useVisited(tab === 'discovery');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(initial?.selectedGroupId ?? null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(initial?.selectedNodeId ?? null);
  const [newName, setNewName] = useState(initial?.newName ?? '');
  const [error, setError] = useState('');
  const [membershipNotice, setMembershipNotice] = useState('');
  // Target group chosen in each Discovery row's dropdown, keyed by node id.
  const [assignTo, setAssignTo] = useState<Record<string, string>>(initial?.assignTo ?? {});
  // Group being renamed on the Table tab, with the name being typed.
  const [renaming, setRenaming] = useState<BlosView['renaming']>(initial?.renaming ?? null);
  const topologyCamera = useRef(initial?.topologyCamera ?? DEFAULT_TOPOLOGY_CAMERA);
  const [TopologyPanel] = useState(() => lazy(() => import('./topology/TopologyPanel')));
  const [topologyGroupId, setTopologyGroupId] = useState(initial?.topologyGroupId ?? null);
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>(initial?.collapsedGroups ?? []);
  const [nodeDraft, setNodeDraft] = useState(initial?.nodeDraft ?? initialNodeDraft);
  const [existingNodeSelection, setExistingNodeSelection] = useState(initial?.existingNodeSelection ?? { nodeId: '', groupId: '' });
  const [nodeMessage, setNodeMessage] = useState('');
  const nodeWritePending = addNode.isPending || updateNode.isPending || removeNode.isPending;
  useAppView(viewTransfer, () => ({
    state: { tab, selectedGroupId, selectedNodeId, newName, assignTo, renaming, topologyCamera: topologyCamera.current, topologyGroupId, collapsedGroups, nodeDraft, existingNodeSelection } satisfies BlosView,
    dirty: !!newName || !!renaming || JSON.stringify(nodeDraft) !== JSON.stringify(initialNodeDraft),
    busy: createGroup.isPending || joinGroup.isPending || leaveGroup.isPending || renameGroup.isPending || deleteGroup.isPending || nodeWritePending || setNodeBlos.isPending || setNodeGroup.isPending,
  }));

  const groupList = groups.data ?? [];
  const nodeList = nodes.data ?? [];
  const nativeLos = useMemo(() => indexNativeLos(connectivity.data?.links ?? [],
    [...nodeList, ...groupList.flatMap(group => group.managedNodes ?? [])]), [nodeList, groupList, connectivity.data]);
  const rowsByGroup = useMemo(() => new Map(groupList.map(group =>
    [group.id, nodesInGroup(group, nodeList)])), [nodeList, groupList]);
  const ownship = nodeList.find((node) => node.ownship);
  const selectedGroup = groupList.find((g) => g.id === selectedGroupId) ?? groupList[0] ?? null;

  const run = async (action: () => Promise<unknown>, success: string) => {
    setError('');
    setMembershipNotice('');
    try {
      await action();
      shell.logEvent(`BLOS: ${success}`);
    } catch (e) {
      setError(errorMessage(e));
      shell.logEvent(`BLOS: ${errorMessage(e)}`, 'error');
    }
  };

  function selectGroup(id: string) {
    if (id !== selectedGroup?.id) {
      setNodeDraft((draft) => ({ ...draft, targetId: '' }));
      setError('');
    }
    setSelectedGroupId(id);
    setNodeMessage('');
  }

  const onCreate = (event: FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    void run(async () => {
      const group = await createGroup.mutateAsync({ name });
      selectGroup(group.id);
      setNewName('');
    }, `created ${name}.`);
  };

  const onRename = (event: FormEvent, group: MulticastGroup) => {
    event.preventDefault();
    if (!renaming) return;
    const name = renaming.name.trim();
    if (name === group.name) { setRenaming(null); return; }
    void run(async () => {
      await renameGroup.mutateAsync({ groupId: group.id, name });
      setRenaming(null);
    }, `renamed ${group.name} to ${name}.`);
  };

  const onDelete = async (group: MulticastGroup) => {
    if (group.members.length || group.managedNodes?.length) return;
    if (!(await shell.confirm({ title: 'Delete group?', message: `Delete ${group.name}. This cannot be undone.`, confirmLabel: 'Delete' }))) return;
    void run(() => deleteGroup.mutateAsync({ groupId: group.id }), `deleted ${group.name}.`);
  };

  // After leaving, Discovery offers the node for reassignment.
  const onLeaveFromDiscovery = async (group: MulticastGroup, nodeId: string) => {
    const ok = await shell.confirm({
      title: 'Leave group?',
      message: `Remove ${nodeId} from ${group.name}. You can choose a new BLOS group in Discovery Channel.`,
      confirmLabel: 'Leave group',
    });
    if (!ok) return;
    void run(async () => {
      await leaveGroup.mutateAsync({ groupId: group.id, nodeId });
      setAssignTo((targets) => ({ ...targets, [nodeId]: '' }));
    }, `${nodeId} left ${group.name}.`);
  };

  function joinDiscoveredNode(group: MulticastGroup, nodeId: string) {
    void run(async () => {
      const result = await joinGroup.mutateAsync({ groupId: group.id, nodeId });
      if (result.blosDisabledReason) setMembershipNotice(`${nodeId} joined ${group.name}. ${result.blosDisabledReason}`);
    }, `${nodeId} joined ${group.name}.`);
  }

  const onMenuAssign = async (group: MulticastGroup, nodeId: string) => {
    const ok = await shell.confirm({ title: 'Assign to group?', message: `Add ${nodeId} to ${group.name}.`, confirmLabel: 'Assign' });
    if (!ok) return;
    joinDiscoveredNode(group, nodeId);
  };

  // A row that just left a group waits for an explicit destination.
  const targetFor = (nodeId: string) => assignTo[nodeId] === undefined
    ? selectedGroup
    : groupList.find((group) => group.id === assignTo[nodeId]);

  const onAssign = (nodeId: string) => {
    const target = targetFor(nodeId);
    if (!target) return;
    joinDiscoveredNode(target, nodeId);
  };

  function selectTopologyNode(id: string | null) {
    setSelectedNodeId(id);
    if (!id) return;
    const group = groupList.find((entry) => entry.members.includes(id) || entry.managedNodes?.some((node) => node.id === id));
    if (group) selectGroup(group.id);
  }

  const loading = nodes.isLoading || groups.isLoading;
  const loadError = nodes.error ?? groups.error;
  const retry = () => { void nodes.refetch(); void groups.refetch(); void connectivity.refetch(); };

  return (
    <div className="app-root blos-app">
      <Tabs<Tab> label="BLOS views" {...tabs}
        items={[{ id: 'groups', label: 'Table' }, { id: 'discovery', label: 'Discovery Channel' }, { id: 'topology', label: 'Network Topology' }, { id: 'manage', label: 'Manage Nodes' }]}
        onChange={(t) => { setTab(t); setError(''); setMembershipNotice(''); if (t === 'topology') setTopologyGroupId(null); }}
      />

      <TabPanel {...tabs} name="groups" className="scroll">
        <QueryGate loading={loading} error={loadError} onRetry={retry}>
          <div className="app-body">
            <form className="actions" onSubmit={onCreate}>
              <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} placeholder="New group name" aria-label="New group name" />
              <Button variant="action" className="action-purple" type="submit" disabled={createGroup.isPending}>{createGroup.isPending ? 'Creating…' : 'Create Group'}</Button>
            </form>
            <p className={error ? 'error-text' : 'note'} role="status">{error || membershipNotice}</p>
            {ownship && (
              <section className="card ownship-summary" aria-label="Ownship Node">
                <h3>Ownship Node</h3>
                <NodeTable label="Ownship node" nodes={[ownship]} ownshipBlosAction={
                  <Button small disabled={networkMode !== 'mock' || setNodeBlos.isPending}
                    title={networkMode !== 'mock' ? 'Ownship BLOS control is unavailable in Live API mode' : undefined}
                    onClick={() => {
                      const active = ownship.layers?.blos !== true;
                      void run(() => setNodeBlos.mutateAsync({ id: ownship.id, active }), `${active ? 'activated' : 'deactivated'} ownship BLOS.`);
                    }}>
                    {setNodeBlos.isPending ? 'Updating BLOS…' : ownship.layers?.blos === true ? 'Deactivate BLOS' : 'Activate BLOS'}
                  </Button>
                } />
              </section>
            )}
            <h3>BLOS Groups</h3>
            {groupList.map((group) => {
              const expanded = !collapsedGroups.includes(group.id);
              const containsOwnship = ownship && group.members.includes(ownship.id);
              const hasNodes = group.members.length > 0 || Boolean(group.managedNodes?.length);
              return (
                <section className="blos-group" key={group.id}>
                  <header className="actions between blos-group-header">
                    <div className="actions">
                      <Button small aria-label={`${expanded ? 'Collapse' : 'Expand'} ${group.name}`} aria-expanded={expanded} aria-controls={`group-panel-${group.id}`}
                        onClick={() => setCollapsedGroups((current) => expanded ? [...current, group.id] : current.filter((id) => id !== group.id))}>
                        <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
                      </Button>
                      {renaming?.id === group.id ? (
                        <form className="rename" onSubmit={(event) => onRename(event, group)}>
                          <input autoFocus value={renaming.name} maxLength={40} aria-label={`New name for ${group.name}`} onChange={(event) => setRenaming({ id: group.id, name: event.target.value })} />
                          <Button small variant="primary" type="submit" disabled={renameGroup.isPending}>Save</Button>
                          <Button small onClick={() => setRenaming(null)}>Cancel</Button>
                        </form>
                      ) : (
                        <Button small className="group-name" aria-pressed={selectedGroup?.id === group.id} onClick={() => selectGroup(group.id)}>{group.name}</Button>
                      )}
                    </div>
                    <div className="actions">
                      <Button small aria-label={`View Topology for ${group.name}`} onClick={() => {
                        selectGroup(group.id);
                        setSelectedNodeId(null);
                        setTopologyGroupId(group.id);
                        topologyCamera.current = DEFAULT_TOPOLOGY_CAMERA;
                        setError('');
                        setTab('topology');
                      }}>View Topology</Button>
                      {ownship && <>
                        <Button small variant="action" className="group-join" aria-label={`Join ${group.name}`} disabled={membership.has(ownship.id) || joinGroup.isPending}
                          onClick={() => joinDiscoveredNode(group, ownship.id)}>Join</Button>
                        <Button small variant="action" className="group-leave" aria-label={`Leave ${group.name}`} disabled={!containsOwnship || leaveGroup.isPending}
                          onClick={() => void onLeaveFromDiscovery(group, ownship.id)}>Leave</Button>
                      </>}
                      <Button small aria-label={`Rename ${group.name}`} disabled={renaming?.id === group.id} onClick={() => { setError(''); setRenaming({ id: group.id, name: group.name }); }}>Rename</Button>
                      <Button small aria-label={`Delete ${group.name}`} disabled={hasNodes || deleteGroup.isPending}
                        title={hasNodes ? 'Remove all members and configured nodes before deleting this group' : undefined} onClick={() => void onDelete(group)}>Delete</Button>
                    </div>
                  </header>
                  <div id={`group-panel-${group.id}`} hidden={!expanded}>
                    <NodeTable label={group.name} nodes={rowsByGroup.get(group.id) ?? []} />
                  </div>
                </section>
              );
            })}
            {!groupList.length && <p className="note">No network groups. Create a group to get started.</p>}
            <h3>Native-LOS Networks</h3>
            <QueryGate loading={connectivity.isLoading} error={connectivity.error} onRetry={() => connectivity.refetch()}>
              {nativeLos.networks.map((network) => {
                const panelId = `native-los-panel-${network.id}`;
                const expanded = !collapsedGroups.includes(panelId);
                return (
                  <section className="blos-group" key={network.id} aria-label={network.name}>
                    <header className="actions blos-group-header">
                      <Button small aria-label={`${expanded ? 'Collapse' : 'Expand'} ${network.name}`} aria-expanded={expanded} aria-controls={panelId}
                        onClick={() => setCollapsedGroups((current) => expanded ? [...current, panelId] : current.filter((id) => id !== panelId))}>
                        <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
                      </Button>
                      <strong>{network.name}</strong>
                    </header>
                    <div id={panelId} hidden={!expanded}>
                      <NodeTable label={network.name} nodes={network.nodes} nativeLosPeers={network.peers} />
                    </div>
                  </section>
                );
              })}
              {!nativeLos.networks.length && <p className="note">No Native-LOS networks with reported links.</p>}
            </QueryGate>
          </div>
        </QueryGate>
      </TabPanel>

      <TabPanel {...tabs} name="discovery" className="scroll">
        <QueryGate loading={loading} error={loadError} onRetry={retry}>
          {discoveryVisited && (
            <DiscoveryPanel
              nodeList={nodeList} groupList={groupList} membership={membership} nativeLos={nativeLos}
              unassigned={unassigned} notice={membershipNotice} error={error}
              joining={joinGroup.isPending} leaving={leaveGroup.isPending}
              targetFor={targetFor} chooseTarget={(id, groupId) => setAssignTo(current => ({ ...current, [id]: groupId }))}
              onAssign={onAssign} onLeave={onLeaveFromDiscovery}
            />
          )}
        </QueryGate>
      </TabPanel>

      <TabPanel {...tabs} name="manage" className="scroll">
        {tab === 'manage' && (
          <QueryGate loading={loading} error={loadError} onRetry={retry}>
            <div className="app-body">
              <ExistingNodeControls inventory={nodeList} groups={groupList} selection={existingNodeSelection} onSelectionChange={setExistingNodeSelection}
                busy={setNodeGroup.isPending || setNodeBlos.isPending}
                onAssign={async (nodeId, groupId, expectedGroupId) => {
                  const group = await setNodeGroup.mutateAsync({ nodeId, groupId, expectedGroupId });
                  shell.logEvent(`BLOS: ${nodeId} joined ${group.name}.`);
                  return group.blosDisabledReason;
                }}
                onSetBlos={async (id, active) => {
                  await setNodeBlos.mutateAsync({ id, active });
                  shell.logEvent(`BLOS: ${active ? 'activated' : 'deactivated'} BLOS for ${id}.`);
                }}
              />
              <ManageNodes groups={groupList} group={selectedGroup} inventory={nodeList} selectGroup={selectGroup}
                draft={nodeDraft} setDraft={setNodeDraft} busy={nodeWritePending}
                add={(groupId, node) => {
                  setNodeMessage('');
                  void run(async () => {
                    await addNode.mutateAsync({ groupId, node });
                    setNodeMessage('Node added.');
                  }, 'added a topology node.');
                }}
                update={(groupId, nodeId, node) => {
                  setNodeMessage('');
                  void run(async () => {
                    await updateNode.mutateAsync({ groupId, nodeId, node });
                    setNodeMessage(`Mission App ID ${node.missionAppId} updated.`);
                  }, `updated Mission App ID ${node.missionAppId}.`);
                }}
                remove={async (groupId, nodeId) => {
                  const group = groupList.find((entry) => entry.id === groupId);
                  const node = group?.managedNodes?.find((entry) => entry.id === nodeId);
                  if (!node || !group || !(await shell.confirm({
                    title: 'Remove configured node?',
                    message: `Remove Mission App ID ${node.missionAppId} from ${group.name} and remove its BLOS links.`,
                    confirmLabel: 'Remove node',
                  }))) return;
                  setNodeMessage('');
                  void run(async () => {
                    await removeNode.mutateAsync({ groupId, nodeId });
                    setNodeDraft(initialNodeDraft);
                    setNodeMessage(`Mission App ID ${node.missionAppId} removed.`);
                  }, `removed Mission App ID ${node.missionAppId}.`);
                }}
              />
              <p className={error ? 'error-text' : 'note'} role="status">{error || nodeMessage}</p>
            </div>
          </QueryGate>
        )}
      </TabPanel>

      <TabPanel {...tabs} name="topology" className="dark-visualization">
        {tab === 'topology' && (
          <QueryGate loading={loading || connectivity.isLoading} error={loadError ?? connectivity.error} onRetry={retry}>
            <Suspense fallback={<LoadingState>Loading topology...</LoadingState>}>
              <TopologyPanel
                nodeList={nodeList} groupList={groupList} membership={membership}
                links={connectivity.data?.links ?? []} nativeLos={nativeLos}
                camera={topologyCamera} onCameraChange={viewTransfer?.onChange}
                selectedNodeId={selectedNodeId} topologyGroupId={topologyGroupId}
                selectTopologyNode={selectTopologyNode} showAll={() => setTopologyGroupId(null)}
                error={error} clearError={() => setError('')} membershipNotice={membershipNotice}
                joining={joinGroup.isPending} leaving={leaveGroup.isPending}
                onLeave={onLeaveFromDiscovery} onAssign={onMenuAssign}
              />
            </Suspense>
          </QueryGate>
        )}
      </TabPanel>
    </div>
  );
}
