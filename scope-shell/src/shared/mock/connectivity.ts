import { ApiError } from '../../api/errors';
import type { MockDb } from '../../api/mock/types';
import type { BlosLink, NativeLosLink, NetworkGroup } from '../api/network';
import type { NetworkNode } from '../api/nodes';

function activeBlosLinks(groups: readonly NetworkGroup[], blosActive: (id: string) => boolean): BlosLink[] {
  return groups.flatMap((group) => {
    const members = group.members.filter(blosActive);
    const membershipLinks = members.flatMap((from, index) => members.slice(index + 1).map((to) => ({
      id: `${group.id}:${from}-${to}`, groupId: group.id, from, to,
    })));
    return [...membershipLinks, ...(group.links ?? []).filter(({ from, to }) => blosActive(from) && blosActive(to))];
  });
}

function readNativeLosLinks(db: MockDb) {
  return db.read<NativeLosLink[]>('network/native-los-links').catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return [];
    throw error;
  });
}

export async function mockConnectivity(db: MockDb, groups: NetworkGroup[], inventory: readonly NetworkNode[]) {
  const byId = new Map([...inventory, ...groups.flatMap((group) => group.managedNodes ?? [])].map((node) => [node.id, node]));
  // Older inventory records omit the BLOS flag and use group membership as before.
  const blosActive = (id: string) => byId.has(id) && byId.get(id)?.layers?.blos !== false;
  const blos = activeBlosLinks(groups, blosActive);
  const nativeLos = (await readNativeLosLinks(db)).filter(({ from, to }) =>
    byId.get(from)?.layers?.nativeLos === true && byId.get(to)?.layers?.nativeLos === true);
  return { byId, blosActive, blos, nativeLos };
}

export async function nativeLosBridgeConflict(db: MockDb, groups: NetworkGroup[], inventory: readonly NetworkNode[], nodeId: string) {
  const node = inventory.find((entry) => entry.id === nodeId)
    ?? groups.flatMap((group) => group.managedNodes ?? []).find((entry) => entry.id === nodeId);
  if (node?.layers?.nativeLos !== true || node.layers.blos === false) return;

  const { byId, blosActive, blos, nativeLos } = await mockConnectivity(db, groups, inventory);
  const bridges = new Set([
    ...groups.flatMap((group) => group.members.filter(blosActive)),
    ...blos.flatMap(({ from, to }) => [from, to]),
  ]);
  if (!bridges.has(nodeId)) return;

  const networks = nativeLos.filter(({ from, to }) => from === nodeId || to === nodeId);
  for (const { networkId, networkName } of networks) {
    const existing = nativeLos
      .filter((link) => link.networkId === networkId)
      .flatMap(({ from, to }) => [from, to])
      .find((id) => id !== nodeId && bridges.has(id));
    if (existing) {
      return `${networkName} already has a BLOS bridge through ${byId.get(existing)?.label ?? existing}.`;
    }
  }
}

export async function assertSingleNativeLosBridge(db: MockDb, groups: NetworkGroup[], inventory: readonly NetworkNode[], nodeId: string) {
  const conflict = await nativeLosBridgeConflict(db, groups, inventory, nodeId);
  if (conflict) throw new ApiError(409, `${conflict} Adding a second bridge could create a loop.`);
}
