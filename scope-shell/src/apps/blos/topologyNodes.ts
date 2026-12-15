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

// Build peer lists once per network snapshot. Preserve inventory order in
// tables and first-seen link order in peer labels, even across networks.
export function indexNativeLos(links: readonly NetworkLink[], nodes: readonly NetworkNode[]) {
  const labels = new Map(nodes.map(node => [node.id, node.label]));
  const memberships = new Map<string, { id: string; name: string }[]>();
  const peers = new Map<string, Set<string>>();
  function add(index: Map<string, Set<string>>, id: string, peer: string) {
    const ids = index.get(id) ?? new Set<string>();
    ids.add(peer);
    index.set(id, ids);
  }
  function format(ids?: Set<string>) {
    return ids ? [...ids].map(id => labels.get(id) ?? id).join(', ') : '';
  }
  const networks = nativeLosNetworks(links).map(network => {
    const local = new Map<string, Set<string>>();
    for (const { from, to } of network.links) {
      for (const index of [local, peers]) {
        add(index, from, to);
        add(index, to, from);
      }
    }
    for (const id of network.nodeIds) {
      const list = memberships.get(id) ?? [];
      list.push({ id: network.id, name: network.name });
      memberships.set(id, list);
    }
    return {
      id: network.id, name: network.name,
      nodes: nodes.filter(node => network.nodeIds.has(node.id)),
      peers: (id: string) => format(local.get(id)),
    };
  });
  return { networks, memberships, peers: (id: string) => format(peers.get(id)) };
}

export type NativeLosIndex = ReturnType<typeof indexNativeLos>;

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
