import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { API_MODE } from '../../api/client';
import { errorMessage } from '../../api/errors';
import type { ScopeAppProps } from '../../shell/contracts';
import { useAppView } from '../../shared/appView';
import { nativeLosNetworkNames, NATIVE_LOS_LINK_COLOR, useConnectivity } from '../../shared/api/network';
import { isHybridNode, useNodes, useSetNodeBlos } from '../../shared/api/nodes';
import { groupColor } from '../../shared/groupColors';
import { statusTone } from '../../shared/status';
import { ConnectionLegend, ContextMenu, ContextMenuItem, ContextMenuLabel, ContextMenuNote, LayerBadge, QueryGate, StatusTag, Tabs } from '../../shared/ui';
import { useAddTopologyNode, useCreateGroup, useDeleteGroup, useGroups, useJoinGroup, useLeaveGroup, useRemoveTopologyNode, useRenameGroup, useSetNodeGroup, useUpdateTopologyNode, type MulticastGroup } from './api';
import { ExistingNodeControls, type ExistingNodeSelection } from './ExistingNodeControls';
import { initialNodeDraft, ManageNodes, type NodeDraft } from './ManageNodes';
import { NodeTable } from './NodeTable';
import { nativeLosNetworks, nativeLosPeerLabels, nodesInGroup, topologyComponents } from './topologyNodes';
import { DEFAULT_TOPOLOGY_CAMERA, TopologyView, type TopologyCamera, type TopologyGroup, type TopologyLink, type TopologyNode } from './topology/TopologyView';
import './blos.css';

type Tab = 'groups' | 'discovery' | 'topology' | 'manage';
const diagramGroupColor = (index: number) => `color-mix(in srgb, ${groupColor(index)} var(--diagram-color-strength), var(--text))`;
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
  const nodes = useNodes();
  const setNodeBlos = useSetNodeBlos();
  const groups = useGroups();
  const connectivity = useConnectivity();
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
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(initial?.selectedGroupId ?? null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(initial?.selectedNodeId ?? null);
  const [newName, setNewName] = useState(initial?.newName ?? '');
  const [error, setError] = useState('');
  const [membershipNotice, setMembershipNotice] = useState('');
  // Target group chosen in each Discovery row's dropdown, keyed by node id.
  const [assignTo, setAssignTo] = useState<Record<string, string>>(initial?.assignTo ?? {});
  // Group being renamed on the Table tab, with the name being typed.
  const [renaming, setRenaming] = useState<BlosView['renaming']>(initial?.renaming ?? null);
  const [topologyCamera, setTopologyCamera] = useState(initial?.topologyCamera ?? DEFAULT_TOPOLOGY_CAMERA);
  const [topologyGroupId, setTopologyGroupId] = useState(initial?.topologyGroupId ?? null);
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>(initial?.collapsedGroups ?? []);
  const [nodeDraft, setNodeDraft] = useState(initial?.nodeDraft ?? initialNodeDraft);
  const [existingNodeSelection, setExistingNodeSelection] = useState(initial?.existingNodeSelection ?? { nodeId: '', groupId: '' });
  const [nodeMessage, setNodeMessage] = useState('');
  const nodeWritePending = addNode.isPending || updateNode.isPending || removeNode.isPending;
  // Right-click menu on the Network Topology tab.
  const [menu, setMenu] = useState<{ nodeId: string; x: number; y: number } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const dismissTopologyNode = useCallback(() => {
    setSelectedNodeId(null);
    closeMenu();
  }, [closeMenu]);

  useAppView(viewTransfer, () => ({
    state: { tab, selectedGroupId, selectedNodeId, newName, assignTo, renaming, topologyCamera, topologyGroupId, collapsedGroups, nodeDraft, existingNodeSelection } satisfies BlosView,
    busy: createGroup.isPending || joinGroup.isPending || leaveGroup.isPending || renameGroup.isPending || deleteGroup.isPending || nodeWritePending || setNodeBlos.isPending || setNodeGroup.isPending,
  }));

  const groupList = groups.data ?? [];
  const nodeList = nodes.data ?? [];
  const nativeNetworksById = useMemo(() => nativeLosNetworks(connectivity.data?.links ?? []), [connectivity.data]);
  const allNodes = [...nodeList, ...groupList.flatMap((group) => group.managedNodes ?? [])];
  const ownship = nodeList.find((node) => node.ownship);
  const selectedGroup = groupList.find((g) => g.id === selectedGroupId) ?? groupList[0] ?? null;
  const groupOf = (nodeId: string) => groupList.find((g) => g.members.includes(nodeId));
  const colorOf = (group: MulticastGroup) => diagramGroupColor(groupList.indexOf(group));
  // Any node that is not in a group can be assigned.
  const eligible = nodeList.filter((n) => !groupOf(n.id));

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
      summary: `${groups.data.length} groups · ${eligible.length} ungrouped`,
      details: {
        Groups: groups.data.length,
        'Discovered nodes': nodes.data.length,
        'Configured nodes': groups.data.reduce((total, group) => total + (group.managedNodes?.length ?? 0), 0),
        Unassigned: eligible.length,
        'Nodes needing attention': attention,
      },
    });
  }, [shell, nodes.updatedAt, groups.updatedAt, connectivity.updatedAt, nodes.data, groups.data, nodes.isError, groups.isError, connectivity.data, connectivity.isError, eligible.length]);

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

  // Right-click menu actions on the topology. Both ask for confirmation first.
  const onMenuLeave = (group: MulticastGroup, nodeId: string) => {
    closeMenu();
    void onLeaveFromDiscovery(group, nodeId);
  };

  function joinDiscoveredNode(group: MulticastGroup, nodeId: string) {
    void run(async () => {
      const result = await joinGroup.mutateAsync({ groupId: group.id, nodeId });
      if (result.blosDisabledReason) setMembershipNotice(`${nodeId} joined ${group.name}. ${result.blosDisabledReason}`);
    }, `${nodeId} joined ${group.name}.`);
  }

  const onMenuAssign = async (group: MulticastGroup, nodeId: string) => {
    closeMenu();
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

  const topologyGroupList = groupList;
  const topologyGroups = useMemo<TopologyGroup[]>(
    () => [
      ...topologyGroupList.map((g, i) => ({ id: g.id, name: g.name, color: diagramGroupColor(i) })),
      ...nativeNetworksById.map((network) => ({ id: `native-los:${network.id}`, name: network.name, color: NATIVE_LOS_LINK_COLOR })),
    ],
    [topologyGroupList, nativeNetworksById],
  );
  const topologyNodes = useMemo<TopologyNode[]>(
    () => [
      ...nodeList.map((node) => {
        const blosGroup = topologyGroupList.find((group) => group.members.includes(node.id));
        const nativeNetworks = nativeNetworksById.filter((network) => network.nodeIds.has(node.id));
        return {
          id: node.id, label: node.label, color: statusTone(node.status), nativeLosActive: node.layers?.nativeLos === true, hybrid: isHybridNode(node),
          groupId: blosGroup?.id ?? (nativeNetworks.length === 1 ? `native-los:${nativeNetworks[0].id}` : null),
        };
      }),
      ...topologyGroupList.flatMap((group) => (group.managedNodes ?? []).map((node) => ({
        id: node.id, displayId: String(node.missionAppId), label: node.label, color: 'var(--accent)', groupId: group.id,
        nativeLosActive: node.layers.nativeLos,
        hybrid: isHybridNode(node),
      }))),
    ],
    [nodeList, topologyGroupList, nativeNetworksById],
  );
  // Links come from GET /network/connectivity, the same data the Display globe draws.
  const topologyLinks = useMemo<TopologyLink[]>(() => {
    const index = new Map(topologyGroupList.map((g, n) => [g.id, n]));
    return (connectivity.data?.links ?? []).map((link) => ({
      id: link.id, from: link.from, to: link.to,
      color: link.layer === 'nativeLos' ? NATIVE_LOS_LINK_COLOR : diagramGroupColor(index.get(link.groupId) ?? 0),
      nativeLos: link.layer === 'nativeLos',
      title: link.layer === 'nativeLos' ? link.networkName : topologyGroupList[index.get(link.groupId) ?? -1]?.name ?? 'BLOS',
    }));
  }, [connectivity.data, topologyGroupList]);
  const components = useMemo(() => topologyComponents(topologyNodes.map((node) => node.id), topologyLinks), [topologyNodes, topologyLinks]);
  const selectedInventoryNode = nodeList.find((n) => n.id === selectedNodeId);
  const selectedNodeGroup = groupList.find((group) => group.members.includes(selectedNodeId ?? '') || group.managedNodes?.some((node) => node.id === selectedNodeId));
  const selectedNode = selectedInventoryNode ?? selectedNodeGroup?.managedNodes?.find((node) => node.id === selectedNodeId);
  const focusedGroup = groupList.find((group) => group.id === topologyGroupId);
  const focusedIds = new Set(topologyNodes.filter((node) => node.groupId === focusedGroup?.id).map((node) => node.id));
  const visibleComponents = focusedGroup ? components.filter((component) => [...component].some((id) => focusedIds.has(id))) : components;
  const visibleIds = new Set(visibleComponents.flatMap((component) => [...component]));
  const visibleLinks = focusedGroup ? topologyLinks.filter((link) => visibleIds.has(link.from) && visibleIds.has(link.to)) : topologyLinks;
  const selectedComponent = visibleComponents.find((component) => selectedNodeId !== null && component.has(selectedNodeId));
  const selectedLinks = (connectivity.data?.links ?? []).filter((link) => link.from === selectedNodeId || link.to === selectedNodeId);
  const nativeNetworks = nativeLosNetworkNames(selectedLinks);

  function selectTopologyNode(id: string) {
    setSelectedNodeId(id);
    const group = groupList.find((entry) => entry.members.includes(id) || entry.managedNodes?.some((node) => node.id === id));
    if (group) selectGroup(group.id);
  }

  const loading = nodes.isLoading || groups.isLoading;
  const loadError = nodes.error ?? groups.error;
  const retry = () => { void nodes.refetch(); void groups.refetch(); void connectivity.refetch(); };

  return (
    <div className="app-root blos-app">
      <Tabs<Tab>
        items={[{ id: 'groups', label: 'Table' }, { id: 'discovery', label: 'Discovery Channel' }, { id: 'topology', label: 'Network Topology' }, { id: 'manage', label: 'Manage Nodes' }]}
        value={tab}
        onChange={(t) => { setTab(t); setError(''); setMembershipNotice(''); closeMenu(); if (t === 'topology') setTopologyGroupId(null); }}
      />

      <div className="tab-panel scroll" hidden={tab !== 'groups'}>
        <QueryGate loading={loading} error={loadError} onRetry={retry}>
          <div className="app-body">
            <form className="actions" onSubmit={onCreate}>
              <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} placeholder="New group name" aria-label="New group name" />
              <button className="btn action action-purple" type="submit" disabled={createGroup.isPending}>{createGroup.isPending ? 'Creating…' : 'Create Group'}</button>
            </form>
            <p className={error ? 'error-text' : 'note'} role="status">{error || membershipNotice}</p>
            {ownship && (
              <section className="card ownship-summary" aria-label="Ownship Node">
                <h3>Ownship Node</h3>
                <NodeTable nodes={[ownship]} ownshipBlosAction={
                  <button className="btn small" type="button" disabled={API_MODE !== 'mock' || setNodeBlos.isPending}
                    title={API_MODE !== 'mock' ? 'Ownship BLOS control is unavailable in Live API mode' : undefined}
                    onClick={() => {
                      const active = ownship.layers?.blos !== true;
                      void run(() => setNodeBlos.mutateAsync({ id: ownship.id, active }), `${active ? 'activated' : 'deactivated'} ownship BLOS.`);
                    }}>
                    {setNodeBlos.isPending ? 'Updating BLOS…' : ownship.layers?.blos === true ? 'Deactivate BLOS' : 'Activate BLOS'}
                  </button>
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
                      <button className="btn small" type="button" aria-label={`${expanded ? 'Collapse' : 'Expand'} ${group.name}`} aria-expanded={expanded} aria-controls={`group-panel-${group.id}`}
                        onClick={() => setCollapsedGroups((current) => expanded ? [...current, group.id] : current.filter((id) => id !== group.id))}>
                        <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
                      </button>
                      {renaming?.id === group.id ? (
                        <form className="rename" onSubmit={(event) => onRename(event, group)}>
                          <input autoFocus value={renaming.name} maxLength={40} aria-label={`New name for ${group.name}`} onChange={(event) => setRenaming({ id: group.id, name: event.target.value })} />
                          <button className="btn small primary" type="submit" disabled={renameGroup.isPending}>Save</button>
                          <button className="btn small" type="button" onClick={() => setRenaming(null)}>Cancel</button>
                        </form>
                      ) : (
                        <button type="button" className="btn small group-name" aria-pressed={selectedGroup?.id === group.id} onClick={() => selectGroup(group.id)}>{group.name}</button>
                      )}
                    </div>
                    <div className="actions">
                      <button className="btn small" type="button" onClick={() => {
                        selectGroup(group.id);
                        setSelectedNodeId(null);
                        setTopologyGroupId(group.id);
                        setTopologyCamera(DEFAULT_TOPOLOGY_CAMERA);
                        setError('');
                        closeMenu();
                        setTab('topology');
                      }}>View Topology</button>
                      {ownship && <>
                        <button className="btn small action group-join" type="button" disabled={Boolean(groupOf(ownship.id)) || joinGroup.isPending}
                          onClick={() => joinDiscoveredNode(group, ownship.id)}>Join</button>
                        <button className="btn small action group-leave" type="button" disabled={!containsOwnship || leaveGroup.isPending}
                          onClick={() => void onLeaveFromDiscovery(group, ownship.id)}>Leave</button>
                      </>}
                      <button className="btn small" type="button" disabled={renaming?.id === group.id} onClick={() => { setError(''); setRenaming({ id: group.id, name: group.name }); }}>Rename</button>
                      <button className="btn small" type="button" disabled={hasNodes || deleteGroup.isPending}
                        title={hasNodes ? 'Remove all members and configured nodes before deleting this group' : undefined} onClick={() => void onDelete(group)}>Delete</button>
                    </div>
                  </header>
                  <div id={`group-panel-${group.id}`} hidden={!expanded}>
                    <NodeTable nodes={nodesInGroup(group, nodeList)} />
                  </div>
                </section>
              );
            })}
            {!groupList.length && <p className="note">No network groups. Create a group to get started.</p>}
            <h3>Native-LOS Networks</h3>
            <QueryGate loading={connectivity.isLoading} error={connectivity.error} onRetry={() => connectivity.refetch()}>
              {nativeNetworksById.map((network) => {
                const panelId = `native-los-panel-${network.id}`;
                const expanded = !collapsedGroups.includes(panelId);
                return (
                  <section className="blos-group" key={network.id} aria-label={network.name}>
                    <header className="actions blos-group-header">
                      <button className="btn small" type="button" aria-label={`${expanded ? 'Collapse' : 'Expand'} ${network.name}`} aria-expanded={expanded} aria-controls={panelId}
                        onClick={() => setCollapsedGroups((current) => expanded ? [...current, panelId] : current.filter((id) => id !== panelId))}>
                        <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
                      </button>
                      <strong>{network.name}</strong>
                    </header>
                    <div id={panelId} hidden={!expanded}>
                      <NodeTable nodes={allNodes.filter((node) => network.nodeIds.has(node.id))}
                        nativeLosPeers={(nodeId) => nativeLosPeerLabels(network.links, nodeId, allNodes)} />
                    </div>
                  </section>
                );
              })}
              {!nativeNetworksById.length && <p className="note">No Native-LOS networks with reported links.</p>}
            </QueryGate>
          </div>
        </QueryGate>
      </div>

      <div className="tab-panel scroll" hidden={tab !== 'discovery'}>
        <QueryGate loading={loading} error={loadError} onRetry={retry}>
          <div className="app-body">
            <div className="summary">
              <strong>{nodeList.length} nodes</strong>
              <span>{eligible.length} without a BLOS group · {groupList.length} BLOS group{groupList.length === 1 ? '' : 's'}</span>
            </div>
            <p className={error ? 'error-text' : 'note'} role="status">{error || membershipNotice}</p>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Node</th><th>BLOS Group</th><th>Native-LOS Network</th><th>Availability / action</th></tr></thead>
                <tbody>
                  {nodeList.map((n) => {
                    const g = groupOf(n.id);
                    const networks = nativeNetworksById.filter((network) => network.nodeIds.has(n.id));
                    const peers = nativeLosPeerLabels(networks.flatMap((network) => network.links), n.id, allNodes);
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
                              <button className="btn small action group-leave" type="button" disabled={leaveGroup.isPending} title={`Remove ${n.id} from ${g.name}`} onClick={() => void onLeaveFromDiscovery(g, n.id)}>
                                <span aria-hidden="true">−</span>
                                Leave {g.name}
                              </button>
                            )}
                            {!g && groupList.length > 0 && (
                              <span className="assign">
                                <select
                                  aria-label={`BLOS group for ${n.id}`}
                                  value={targetFor(n.id)?.id ?? ''}
                                  onChange={(e) => setAssignTo((a) => ({ ...a, [n.id]: e.target.value }))}
                                  disabled={joinGroup.isPending || leaveGroup.isPending}
                                >
                                  <option value="" disabled>Choose a BLOS group</option>
                                  {groupList.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                                </select>
                                <button className="btn small action group-join" type="button" disabled={!targetFor(n.id) || joinGroup.isPending || leaveGroup.isPending} onClick={() => onAssign(n.id)}>
                                  <span aria-hidden="true">+</span>
                                  Join Group
                                </button>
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
                </tbody>
              </table>
            </div>
          </div>
        </QueryGate>
      </div>

      <div className="tab-panel scroll" hidden={tab !== 'manage'}>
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
      </div>

      <div className="tab-panel dark-visualization" hidden={tab !== 'topology'}>
        <QueryGate loading={loading || connectivity.isLoading} error={loadError ?? connectivity.error} onRetry={retry}>
          <TopologyView
            nodes={focusedGroup ? topologyNodes.filter((node) => visibleIds.has(node.id)) : topologyNodes}
            groups={topologyGroups}
            links={visibleLinks}
            components={visibleComponents}
            selectedId={selectedNodeId}
            camera={topologyCamera}
            setCamera={setTopologyCamera}
            onSelect={selectTopologyNode}
            onDeselect={dismissTopologyNode}
            onNodeContextMenu={(nodeId, x, y) => {
              selectTopologyNode(nodeId);
              setError('');
              setMenu(nodeList.some((node) => node.id === nodeId) ? { nodeId, x, y } : null);
            }}
          />
          <div className="overlay overlay-top-left">
            {focusedGroup && (
              <div className="overlay-group actions">
                <strong>{focusedGroup.name}</strong>
                <button className="text" type="button" onClick={() => { setTopologyGroupId(null); setTopologyCamera(DEFAULT_TOPOLOGY_CAMERA); }}>Show all groups</button>
              </div>
            )}
            <span className="overlay-hint">Scroll to zoom · drag to pan · right-click a discovered node for actions</span>
            <ConnectionLegend />
            {tab === 'topology' && error && <span className="overlay-error" role="status">{error}</span>}
            {tab === 'topology' && membershipNotice && <span className="overlay-hint" role="status">{membershipNotice}</span>}
          </div>
          {selectedNode && (
            <div className="overlay overlay-bottom-left">
              <div className="overlay-card">
                <div className="actions between topology-details-header">
                  <h4>{selectedNode.label}</h4>
                  <button className="btn small" type="button" aria-label="Close node details" onClick={dismissTopologyNode}>Close</button>
                </div>
                <dl className="kv">
                  {selectedInventoryNode && <><dt>Status</dt><dd><StatusTag level={selectedInventoryNode.status} /></dd></>}
                  <dt>Group</dt><dd>{selectedNodeGroup?.name ?? 'Unassigned'}</dd>
                  <dt>Mission App ID</dt><dd>{selectedNode.missionAppId ?? '—'}</dd>
                  <dt>Native-LOS ID</dt><dd>{selectedNode.nativeLosId ?? '—'}</dd>
                  <dt>BLOS</dt><dd><LayerBadge active={selectedNode.layers?.blos} /></dd>
                  <dt>Native-LOS</dt><dd><LayerBadge active={selectedNode.layers?.nativeLos} /></dd>
                  <dt>Type-3</dt><dd><LayerBadge active={selectedNode.layers?.type3} /></dd>
                  <dt>Latitude</dt><dd className="mono">{selectedNode.lat?.toFixed(2) ?? '—'}</dd>
                  <dt>Longitude</dt><dd className="mono">{selectedNode.lon?.toFixed(2) ?? '—'}</dd>
                  <dt>BLOS links</dt><dd className="mono">{selectedLinks.filter((link) => link.layer !== 'nativeLos').length}</dd>
                  <dt>Native-LOS networks</dt><dd>{nativeNetworks.join(', ') || '—'}</dd>
                  <dt>Reachable via topology</dt><dd className="mono">{selectedComponent ? selectedComponent.size - 1 : 0}</dd>
                </dl>
              </div>
            </div>
          )}
          {menu && (() => {
            const node = nodeList.find((n) => n.id === menu.nodeId);
            if (!node) return null;
            const current = groupOf(node.id);
            return (
              <ContextMenu x={menu.x} y={menu.y} onClose={closeMenu} title={<>{node.id}<small>{node.label} · {current ? current.name : 'Unassigned'}</small></>}>
                {current ? (
                  <ContextMenuItem onSelect={() => onMenuLeave(current, node.id)} disabled={leaveGroup.isPending} swatch={colorOf(current)}>
                    Leave {current.name}
                  </ContextMenuItem>
                ) : groupList.length === 0 ? (
                  <ContextMenuNote>No groups yet. Create one on the Table tab.</ContextMenuNote>
                ) : (
                  <>
                    <ContextMenuLabel>Assign to group</ContextMenuLabel>
                    {groupList.map((g) => (
                      <ContextMenuItem key={g.id} onSelect={() => void onMenuAssign(g, node.id)} disabled={joinGroup.isPending} swatch={colorOf(g)}>
                        {g.name}
                      </ContextMenuItem>
                    ))}
                  </>
                )}
              </ContextMenu>
            );
          })()}
        </QueryGate>
      </div>
    </div>
  );
}
