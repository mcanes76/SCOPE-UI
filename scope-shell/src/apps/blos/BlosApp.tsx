import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/errors';
import type { ScopeAppProps } from '../../shell/contracts';
import { useAppView } from '../../shared/appView';
import { useConnectivity } from '../../shared/api/network';
import { useNodes } from '../../shared/api/nodes';
import { groupColor } from '../../shared/groupColors';
import { statusTone } from '../../shared/status';
import { ContextMenu, ContextMenuItem, ContextMenuLabel, ContextMenuNote, QueryGate, StatusTag, Tabs } from '../../shared/ui';
import { useCreateGroup, useDeleteGroup, useGroups, useJoinGroup, useLeaveGroup, useRenameGroup, type MulticastGroup } from './api';
import { DEFAULT_TOPOLOGY_CAMERA, TopologyView, type TopologyCamera, type TopologyGroup, type TopologyLink, type TopologyNode } from './topology/TopologyView';
import './blos.css';

type Tab = 'groups' | 'discovery' | 'topology';
const diagramGroupColor = (index: number) => `color-mix(in srgb, ${groupColor(index)} var(--diagram-color-strength), var(--text))`;
interface BlosView {
  tab: Tab;
  selectedGroupId: string | null;
  selectedNodeId: string | null;
  newName: string;
  assignTo: Record<string, string>;
  renaming: { id: string; name: string } | null;
  topologyCamera: TopologyCamera;
}

export default function BlosApp({ shell, viewTransfer }: ScopeAppProps) {
  const initial = viewTransfer?.initialState as BlosView | undefined;
  const nodes = useNodes();
  const groups = useGroups();
  const connectivity = useConnectivity();
  const createGroup = useCreateGroup();
  const joinGroup = useJoinGroup();
  const leaveGroup = useLeaveGroup();
  const renameGroup = useRenameGroup();
  const deleteGroup = useDeleteGroup();

  const [tab, setTab] = useState<Tab>(initial?.tab ?? 'groups');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(initial?.selectedGroupId ?? null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(initial?.selectedNodeId ?? null);
  const [newName, setNewName] = useState(initial?.newName ?? '');
  const [error, setError] = useState('');
  // Target group chosen in each Discovery row's dropdown, keyed by node id.
  const [assignTo, setAssignTo] = useState<Record<string, string>>(initial?.assignTo ?? {});
  // Group being renamed on the Multicast Groups tab, with the name being typed.
  const [renaming, setRenaming] = useState<BlosView['renaming']>(initial?.renaming ?? null);
  const [topologyCamera, setTopologyCamera] = useState(initial?.topologyCamera ?? DEFAULT_TOPOLOGY_CAMERA);
  // Right-click menu on the Network Topology tab.
  const [menu, setMenu] = useState<{ nodeId: string; x: number; y: number } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);

  useAppView(viewTransfer, () => ({
    state: { tab, selectedGroupId, selectedNodeId, newName, assignTo, renaming, topologyCamera } satisfies BlosView,
    busy: createGroup.isPending || joinGroup.isPending || leaveGroup.isPending || renameGroup.isPending || deleteGroup.isPending,
  }));

  const groupList = groups.data ?? [];
  const nodeList = nodes.data ?? [];
  const selectedGroup = groupList.find((g) => g.id === selectedGroupId) ?? groupList[0] ?? null;
  const groupOf = (nodeId: string) => groupList.find((g) => g.members.includes(nodeId));
  const colorOf = (group: MulticastGroup) => diagramGroupColor(groupList.indexOf(group));
  // Any node that is not in a group can be assigned.
  const eligible = nodeList.filter((n) => !groupOf(n.id));

  useEffect(() => {
    if (nodes.isError || groups.isError) {
      shell.setStatus({ level: 'unavailable', summary: 'Could not load BLOS data' });
      return;
    }
    if (!nodes.data || !groups.data) return;
    const attention = nodes.data.filter((n) => n.status !== 'ready').length;
    shell.setStatus({
      level: attention ? 'warning' : 'ready',
      summary: `${groups.data.length} groups · ${eligible.length} ungrouped`,
      details: {
        Groups: groups.data.length,
        Nodes: nodes.data.length,
        Unassigned: eligible.length,
        'Nodes needing attention': attention,
      },
    });
  }, [shell, nodes.data, groups.data, nodes.isError, groups.isError, eligible.length]);

  const run = async (action: () => Promise<unknown>, success: string) => {
    setError('');
    try {
      await action();
      shell.logEvent(`BLOS: ${success}`);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const onCreate = (event: FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    void run(async () => {
      const group = await createGroup.mutateAsync({ name });
      setSelectedGroupId(group.id);
      setNewName('');
    }, `created ${name}.`);
  };

  const onLeave = async (group: MulticastGroup, nodeId: string) => {
    if (!(await shell.confirm({ title: 'Leave group?', message: `Remove ${nodeId} from ${group.name}.`, confirmLabel: 'Remove' }))) return;
    void run(() => leaveGroup.mutateAsync({ groupId: group.id, nodeId }), `${nodeId} left ${group.name}.`);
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
    if (group.members.length) return;
    if (!(await shell.confirm({ title: 'Delete group?', message: `Delete ${group.name}. This cannot be undone.`, confirmLabel: 'Delete' }))) return;
    void run(() => deleteGroup.mutateAsync({ groupId: group.id }), `deleted ${group.name}.`);
  };

  // Same confirmation as removing a member on the Multicast Groups tab. After
  // leaving, the row shows the group dropdown so the node can be reassigned.
  const onLeaveFromDiscovery = async (group: MulticastGroup, nodeId: string) => {
    const ok = await shell.confirm({
      title: 'Leave group?',
      message: `Remove ${nodeId} from ${group.name}. You can assign it to another group afterwards.`,
      confirmLabel: 'Leave group',
    });
    if (!ok) return;
    void run(() => leaveGroup.mutateAsync({ groupId: group.id, nodeId }), `${nodeId} left ${group.name}.`);
  };

  // Right-click menu actions on the topology. Both ask for confirmation first.
  const onMenuLeave = (group: MulticastGroup, nodeId: string) => {
    closeMenu();
    void onLeaveFromDiscovery(group, nodeId);
  };

  const onMenuAssign = async (group: MulticastGroup, nodeId: string) => {
    closeMenu();
    const ok = await shell.confirm({ title: 'Assign to group?', message: `Add ${nodeId} to ${group.name}.`, confirmLabel: 'Assign' });
    if (!ok) return;
    void run(() => joinGroup.mutateAsync({ groupId: group.id, nodeId }), `${nodeId} joined ${group.name}.`);
  };

  // Default target for a row: the group the user last picked for it, else the
  // group selected on the Multicast Groups tab, else the first group.
  const targetFor = (nodeId: string) => groupList.find((g) => g.id === assignTo[nodeId]) ?? selectedGroup;

  const onAssign = (nodeId: string) => {
    const target = targetFor(nodeId);
    if (!target) return;
    void run(() => joinGroup.mutateAsync({ groupId: target.id, nodeId }), `${nodeId} joined ${target.name}.`);
  };

  // Use the same group order and memberships as Display while group reads refresh.
  const topologyGroupList = connectivity.data?.groups ?? groupList;
  const topologyGroups = useMemo<TopologyGroup[]>(
    () => topologyGroupList.map((g, i) => ({ id: g.id, name: g.name, color: diagramGroupColor(i) })),
    [topologyGroupList],
  );
  const topologyNodes = useMemo<TopologyNode[]>(
    () => nodeList.map((n) => ({ id: n.id, label: n.label, color: statusTone(n.status), groupId: topologyGroupList.find((g) => g.members.includes(n.id))?.id ?? null })),
    [nodeList, topologyGroupList],
  );
  // Links come from GET /network/connectivity, the same data the Display globe draws.
  const topologyLinks = useMemo<TopologyLink[]>(() => {
    const index = new Map(topologyGroupList.map((g, n) => [g.id, n]));
    return (connectivity.data?.links ?? []).map((l) => ({ id: l.id, from: l.from, to: l.to, color: diagramGroupColor(index.get(l.groupId) ?? 0) }));
  }, [connectivity.data, topologyGroupList]);
  const selectedNode = nodeList.find((n) => n.id === selectedNodeId) ?? null;

  const loading = nodes.isLoading || groups.isLoading;
  const loadError = nodes.error ?? groups.error;
  const retry = () => { void nodes.refetch(); void groups.refetch(); void connectivity.refetch(); };

  return (
    <div className="app-root">
      <Tabs<Tab>
        items={[{ id: 'groups', label: 'Multicast Groups' }, { id: 'discovery', label: 'Discovery Channel' }, { id: 'topology', label: 'Network Topology' }]}
        value={tab}
        onChange={(t) => { setTab(t); setError(''); closeMenu(); }}
      />

      <div className="tab-panel scroll" hidden={tab !== 'groups'}>
        <QueryGate loading={loading} error={loadError} onRetry={retry}>
          <div className="app-body">
            <form className="actions" onSubmit={onCreate}>
              <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} placeholder="New group name" aria-label="New group name" />
              <button className="btn action action-purple" type="submit" disabled={createGroup.isPending}>{createGroup.isPending ? 'Creating…' : 'Create Group'}</button>
            </form>
            <p className="error-text" role="status">{error}</p>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Group / members</th><th>Members</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {groupList.map((g) => (
                    <tr key={g.id} className={`selectable ${g.id === selectedGroup?.id ? 'selected' : ''}`} onClick={() => setSelectedGroupId(g.id)}>
                      <td>
                        {renaming?.id === g.id ? (
                          <form className="rename" onSubmit={(e) => onRename(e, g)} onClick={(e) => e.stopPropagation()}>
                            <input
                              autoFocus
                              value={renaming.name}
                              maxLength={40}
                              aria-label={`New name for ${g.name}`}
                              onChange={(e) => setRenaming({ id: g.id, name: e.target.value })}
                            />
                            <button className="btn small primary" type="submit" disabled={renameGroup.isPending}>{renameGroup.isPending ? 'Saving…' : 'Save'}</button>
                            <button className="btn small" type="button" onClick={() => setRenaming(null)}>Cancel</button>
                          </form>
                        ) : (
                          <strong style={{ color: colorOf(g) }}>{g.name}</strong>
                        )}
                        <small>{g.id}</small>
                        <ul className="members">
                          {g.members.length === 0 && <li className="muted">No members</li>}
                          {g.members.map((m) => (
                            <li key={m}>
                              {m}
                              <button type="button" title={`Remove ${m}`} aria-label={`Remove ${m} from ${g.name}`} onClick={(e) => { e.stopPropagation(); void onLeave(g, m); }}>×</button>
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="mono">{g.members.length}</td>
                      <td><StatusTag level={g.members.some((m) => nodeList.find((n) => n.id === m)?.status !== 'ready') ? 'warning' : 'ready'} /></td>
                      <td>
                        <div className="actions row-actions" onClick={(e) => e.stopPropagation()}>
                          <button className="btn small" type="button" disabled={renaming?.id === g.id} onClick={() => { setError(''); setRenaming({ id: g.id, name: g.name }); }}>Rename</button>
                          <button
                            className="btn small"
                            type="button"
                            disabled={g.members.length > 0 || deleteGroup.isPending}
                            title={g.members.length ? 'Remove all members before deleting this group' : `Delete ${g.name}`}
                            onClick={() => void onDelete(g)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="note">Assign nodes to any group from the Discovery Channel tab. A node can belong to one group at a time. A group can only be deleted once it has no members.</p>
          </div>
        </QueryGate>
      </div>

      <div className="tab-panel scroll" hidden={tab !== 'discovery'}>
        <QueryGate loading={loading} error={loadError} onRetry={retry}>
          <div className="app-body">
            <div className="summary">
              <strong>{nodeList.length} nodes</strong>
              <span>{eligible.length} unassigned · {groupList.length} group{groupList.length === 1 ? '' : 's'} to assign to</span>
            </div>
            <p className="error-text" role="status">{error}</p>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Node</th><th>Group</th><th>Availability / action</th></tr></thead>
                <tbody>
                  {nodeList.map((n) => {
                    const g = groupOf(n.id);
                    return (
                      <tr key={n.id}>
                        <td><strong>{n.id}</strong><small>{n.label}</small></td>
                        <td>{g ? g.name : <span className="muted">Unassigned</span>}</td>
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
                                  aria-label={`Group to assign ${n.id} to`}
                                  value={targetFor(n.id)?.id ?? ''}
                                  onChange={(e) => setAssignTo((a) => ({ ...a, [n.id]: e.target.value }))}
                                  disabled={joinGroup.isPending}
                                >
                                  {groupList.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                                </select>
                                <button className="btn small action group-join" type="button" disabled={joinGroup.isPending} onClick={() => onAssign(n.id)}>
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

      <div className="tab-panel dark-visualization" hidden={tab !== 'topology'}>
        <QueryGate loading={loading || connectivity.isLoading} error={loadError ?? connectivity.error} onRetry={retry}>
          <TopologyView
            nodes={topologyNodes}
            groups={topologyGroups}
            links={topologyLinks}
            selectedId={selectedNodeId}
            camera={topologyCamera}
            setCamera={setTopologyCamera}
            onSelect={setSelectedNodeId}
            onNodeContextMenu={(nodeId, x, y) => { setSelectedNodeId(nodeId); setError(''); setMenu({ nodeId, x, y }); }}
          />
          <div className="overlay overlay-top-left">
            <span className="overlay-hint">Scroll to zoom · drag to pan · click a node · right-click for actions</span>
            {tab === 'topology' && error && <span className="overlay-error" role="status">{error}</span>}
          </div>
          {selectedNode && (
            <div className="overlay overlay-bottom-left">
              <div className="overlay-card">
                <h4>{selectedNode.id} · {selectedNode.label}</h4>
                <dl className="kv">
                  <dt>Status</dt><dd><StatusTag level={selectedNode.status} /></dd>
                  <dt>Group</dt><dd>{topologyGroupList.find((group) => group.members.includes(selectedNode.id))?.name ?? 'Unassigned'}</dd>
                  <dt>Latitude</dt><dd className="mono">{selectedNode.lat.toFixed(2)}°</dd>
                  <dt>Longitude</dt><dd className="mono">{selectedNode.lon.toFixed(2)}°</dd>
                  <dt>Group links</dt><dd className="mono">{topologyLinks.filter((l) => l.from === selectedNode.id || l.to === selectedNode.id).length}</dd>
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
                  <ContextMenuNote>No groups yet. Create one on the Multicast Groups tab.</ContextMenuNote>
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
