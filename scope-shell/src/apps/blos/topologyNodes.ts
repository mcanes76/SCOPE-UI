import type { NativeLosLink, NetworkGroup, NetworkLink } from '../../shared/api/network';
import type { NetworkNode } from '../../shared/api/nodes';

export const MIN_NODE_ID = 1;
export const MAX_NODE_ID = 300;

export function isValidNodeId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_NODE_ID && value <= MAX_NODE_ID;
}

export function nodesInGroup(group: NetworkGroup, inventory: readonly NetworkNode[]): NetworkNode[] {
  const members = new Set(group.members);
  return [...inventory.filter((node) => members.has(node.id)), ...(group.managedNodes ?? [])];
}

export const supportsBlosLink = (node: NetworkNode) => node.layers?.blos === true;

export function nativeLosNetworks(links: readonly NetworkLink[]) {
  const networks = new Map<string, { id: string; name: string; nodeIds: Set<string>; links: NativeLosLink[] }>();
  for (const link of links) {
    if (link.layer !== 'nativeLos') continue;
    const network = networks.get(link.networkId) ?? { id: link.networkId, name: link.networkName, nodeIds: new Set<string>(), links: [] };
    network.nodeIds.add(link.from);
    network.nodeIds.add(link.to);
    network.links.push(link);
    networks.set(network.id, network);
  }
  return [...networks.values()];
}

export function nativeLosPeerLabels(links: readonly NativeLosLink[], nodeId: string, nodes: readonly NetworkNode[]) {
  const peers = new Set<string>();
  for (const { from, to } of links) {
    if (from === nodeId) peers.add(to);
    if (to === nodeId) peers.add(from);
  }
  return [...peers].map((id) => nodes.find((node) => node.id === id)?.label ?? id).join(', ');
}

export function topologyComponents(nodeIds: readonly string[], links: readonly Pick<NetworkLink, 'from' | 'to'>[]) {
  const neighbors = new Map(nodeIds.map((id) => [id, new Set<string>()]));
  for (const { from, to } of links) {
    if (!neighbors.has(from) || !neighbors.has(to)) continue;
    neighbors.get(from)?.add(to);
    neighbors.get(to)?.add(from);
  }

  const visited = new Set<string>();
  const components: Set<string>[] = [];
  for (const id of nodeIds) {
    if (visited.has(id)) continue;
    const component = new Set([id]);
    const pending = [id];
    visited.add(id);
    while (pending.length) {
      const current = pending.pop()!;
      for (const neighbor of neighbors.get(current) ?? []) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        component.add(neighbor);
        pending.push(neighbor);
      }
    }
    components.push(component);
  }
  return components;
}
