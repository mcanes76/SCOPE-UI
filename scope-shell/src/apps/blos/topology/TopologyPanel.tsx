import { useCallback, useLayoutEffect, useMemo, useState, type RefObject } from 'react';
import { nativeLosNetworkNames, NATIVE_LOS_LINK_COLOR, type NetworkLink } from '../../../shared/api/network';
import { isHybridNode, type NodeRecord } from '../../../shared/api/nodes';
import { groupColor } from '../../../shared/groupColors';
import { statusTone } from '../../../shared/status';
import { Button, ConnectionLegend, ContextMenu, ContextMenuItem, ContextMenuLabel, ContextMenuNote, LayerBadge, StatusTag } from '../../../shared/ui';
import type { MulticastGroup } from '../api';
import { type NativeLosIndex, topologyComponents } from '../topologyNodes';
import { DEFAULT_TOPOLOGY_CAMERA, type TopologyCamera } from './camera';
import { TopologyView, type TopologyGroup, type TopologyLink, type TopologyNode } from './TopologyView';

const diagramGroupColor = (index: number) => `color-mix(in srgb, ${groupColor(index)} var(--diagram-color-strength), var(--text))`;

interface Props {
  nodeList: NodeRecord[];
  groupList: MulticastGroup[];
  membership: ReadonlyMap<string, MulticastGroup>;
  links: NetworkLink[];
  nativeLos: NativeLosIndex;
  camera: RefObject<TopologyCamera>;
  onCameraChange?: () => void;
  selectedNodeId: string | null;
  topologyGroupId: string | null;
  selectTopologyNode(id: string | null): void;
  showAll(): void;
  clearError(): void;
  error: string;
  membershipNotice: string;
  joining: boolean;
  leaving: boolean;
  onLeave(group: MulticastGroup, id: string): void;
  onAssign(group: MulticastGroup, id: string): void;
}

export default function TopologyPanel({
  nodeList, groupList, membership, links, nativeLos, camera, onCameraChange,
  selectedNodeId, topologyGroupId, selectTopologyNode, showAll, clearError,
  error, membershipNotice, joining, leaving, onLeave, onAssign,
}: Props) {
  // Keep pointer movement local. The parent only needs the last committed camera
  // when capturing a pop-out or restoring this panel after switching tabs.
  const [topologyCamera, setTopologyCamera] = useState(() => camera.current);
  useLayoutEffect(() => {
    camera.current = topologyCamera;
    onCameraChange?.();
  }, [camera, topologyCamera, onCameraChange]);

  // Right-click menu on the Network Topology tab.
  const [menu, setMenu] = useState<{ nodeId: string; x: number; y: number } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const dismissTopologyNode = useCallback(() => {
    selectTopologyNode(null);
    closeMenu();
  }, [closeMenu, selectTopologyNode]);

  const colorOf = (group: MulticastGroup) => diagramGroupColor(groupList.indexOf(group));
  const topologyGroups = useMemo<TopologyGroup[]>(
    () => [
      ...groupList.map((g, i) => ({ id: g.id, name: g.name, color: diagramGroupColor(i) })),
      ...nativeLos.networks.map((network) => ({ id: `native-los:${network.id}`, name: network.name, color: NATIVE_LOS_LINK_COLOR })),
    ],
    [groupList, nativeLos],
  );
  const topologyNodes = useMemo<TopologyNode[]>(
    () => [
      ...nodeList.map((node) => {
        const blosGroup = membership.get(node.id);
        const nativeNetworks = nativeLos.memberships.get(node.id) ?? [];
        return {
          id: node.id, label: node.label, hasActions: true, color: statusTone(node.status), nativeLosActive: node.layers?.nativeLos === true, hybrid: isHybridNode(node),
          groupId: blosGroup?.id ?? (nativeNetworks.length === 1 ? `native-los:${nativeNetworks[0].id}` : null),
        };
      }),
      ...groupList.flatMap((group) => (group.managedNodes ?? []).map((node) => ({
        id: node.id, displayId: String(node.missionAppId), label: node.label, color: 'var(--accent)', groupId: group.id,
        nativeLosActive: node.layers.nativeLos,
        hybrid: isHybridNode(node),
      }))),
    ],
    [nodeList, groupList, nativeLos, membership],
  );
  // Links come from GET /network/connectivity, the same data the Display globe draws.
  const topologyLinks = useMemo<TopologyLink[]>(() => {
    const index = new Map(groupList.map((g, n) => [g.id, n]));
    return links.map((link) => ({
      id: link.id, from: link.from, to: link.to,
      color: link.layer === 'nativeLos' ? NATIVE_LOS_LINK_COLOR : diagramGroupColor(index.get(link.groupId) ?? 0),
      nativeLos: link.layer === 'nativeLos',
      title: link.layer === 'nativeLos' ? link.networkName : groupList[index.get(link.groupId) ?? -1]?.name ?? 'BLOS',
    }));
  }, [links, groupList]);
  const components = useMemo(() => topologyComponents(topologyNodes.map((node) => node.id), topologyLinks), [topologyNodes, topologyLinks]);
  const focusedGroup = groupList.find((group) => group.id === topologyGroupId);
  const { visibleNodes, visibleLinks, visibleComponents } = useMemo(() => {
    if (!focusedGroup) return { visibleNodes: topologyNodes, visibleLinks: topologyLinks, visibleComponents: components };
    const focusedIds = new Set(topologyNodes.filter(node => node.groupId === focusedGroup.id).map(node => node.id));
    const visibleComponents = components.filter(component => [...component].some(id => focusedIds.has(id)));
    const visibleIds = new Set(visibleComponents.flatMap(component => [...component]));
    return {
      visibleNodes: topologyNodes.filter(node => visibleIds.has(node.id)),
      visibleLinks: topologyLinks.filter(link => visibleIds.has(link.from) && visibleIds.has(link.to)),
      visibleComponents,
    };
  }, [focusedGroup, topologyNodes, topologyLinks, components]);
  const { selectedInventoryNode, selectedNodeGroup, selectedNode, selectedComponent, selectedLinks, nativeNetworks } = useMemo(() => {
    const selectedInventoryNode = nodeList.find(node => node.id === selectedNodeId);
    const selectedNodeGroup = groupList.find(group => group.members.includes(selectedNodeId ?? '') ||
      group.managedNodes?.some(node => node.id === selectedNodeId));
    const selectedNode = selectedInventoryNode ?? selectedNodeGroup?.managedNodes?.find(node => node.id === selectedNodeId);
    const selectedComponent = visibleComponents.find(component => selectedNodeId !== null && component.has(selectedNodeId));
    const selectedLinks = links.filter(link => link.from === selectedNodeId || link.to === selectedNodeId);
    return { selectedInventoryNode, selectedNodeGroup, selectedNode, selectedComponent, selectedLinks,
      nativeNetworks: nativeLosNetworkNames(selectedLinks) };
  }, [nodeList, groupList, visibleComponents, selectedNodeId, links]);

  return (
    <>
      <TopologyView
        nodes={visibleNodes}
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
          clearError();
          setMenu({ nodeId, x, y });
        }}
      />
      <div className="overlay overlay-top-left">
        {focusedGroup && (
          <div className="overlay-group actions">
            <strong>{focusedGroup.name}</strong>
            <button className="text" type="button" onClick={() => { showAll(); setTopologyCamera(DEFAULT_TOPOLOGY_CAMERA); }}>Show all groups</button>
          </div>
        )}
        <span className="overlay-hint">Scroll to zoom · drag to pan · right-click or Shift+F10 for node actions</span>
        <ConnectionLegend />
        {error && <span className="overlay-error" role="status">{error}</span>}
        {membershipNotice && <span className="overlay-hint" role="status">{membershipNotice}</span>}
      </div>
      {selectedNode && (
        <div className="overlay overlay-bottom-left">
          <div className="overlay-card">
            <div className="actions between topology-details-header">
              <h4>{selectedNode.label}</h4>
              <Button small aria-label="Close node details" onClick={dismissTopologyNode}>Close</Button>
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
        const current = membership.get(node.id);
        return (
          <ContextMenu label={`Actions for ${node.label}`} x={menu.x} y={menu.y} onClose={closeMenu} title={<>{node.id}<small>{node.label} · {current ? current.name : 'Unassigned'}</small></>}>
            {current ? (
              <ContextMenuItem onSelect={() => { closeMenu(); onLeave(current, node.id); }} disabled={leaving} swatch={colorOf(current)}>
                Leave {current.name}
              </ContextMenuItem>
            ) : groupList.length === 0 ? (
              <ContextMenuNote>No groups yet. Create one on the Table tab.</ContextMenuNote>
            ) : (
              <>
                <ContextMenuLabel>Assign to group</ContextMenuLabel>
                {groupList.map((g) => (
                  <ContextMenuItem key={g.id} onSelect={() => { closeMenu(); onAssign(g, node.id); }} disabled={joining} swatch={colorOf(g)}>
                    {g.name}
                  </ContextMenuItem>
                ))}
              </>
            )}
          </ContextMenu>
        );
      })()}
    </>
  );
}
