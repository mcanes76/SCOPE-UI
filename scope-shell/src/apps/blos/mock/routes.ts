/**
 * Mock handlers for the BLOS write endpoints. GET /blos/groups
 * is served straight from mock-api/blos/groups.json. Writes are saved to that file.
 */
import { randomUUID } from 'node:crypto';
import { ApiError } from '../../../api/errors';
import type { MockDb, MockRoute } from '../../../api/mock/types';
import type { NodeRecord } from '../../../shared/api/nodes';
import type { AddNetworkNode, ManagedNode, UpdateNetworkNode } from '../../../shared/api/network';
import { assertSingleNativeLosBridge, nativeLosBridgeConflict } from '../../../shared/mock/connectivity';
import type { MulticastGroup } from '../api';
import { isValidNodeId, nodesInGroup, supportsBlosLink } from '../topologyNodes';

const GROUPS = 'blos/groups';

async function readGroup(db: MockDb, id: string) {
  const groups = await db.read<MulticastGroup[]>(GROUPS);
  const group = groups.find((entry) => entry.id === id);
  if (!group) throw new ApiError(404, `Group ${id} does not exist.`);
  return { groups, group };
}

function removeLinks(group: MulticastGroup, nodeId: string) {
  if (group.links) group.links = group.links.filter((link) => link.from !== nodeId && link.to !== nodeId);
}

function validatedNodeFields(body: unknown): UpdateNetworkNode {
  const { role, missionAppId, nativeLosId, layers } = (body ?? {}) as Partial<UpdateNetworkNode>;
  if (role !== 'Host' && role !== 'Support') throw new ApiError(400, 'Select Host or Support.');
  if (!isValidNodeId(missionAppId) || !isValidNodeId(nativeLosId)) throw new ApiError(400, 'Enter whole-number IDs from 1 to 300.');
  if (!layers || typeof layers.blos !== 'boolean' || typeof layers.nativeLos !== 'boolean' || typeof layers.type3 !== 'boolean') {
    throw new ApiError(400, 'Specify Active or Inactive for each layer.');
  }
  return { role, missionAppId, nativeLosId, layers };
}

async function saveMembership(db: MockDb, groups: MulticastGroup[], group: MulticastGroup, inventory: NodeRecord[], nodeId: string) {
  const conflict = await nativeLosBridgeConflict(db, groups, inventory, nodeId);
  if (!conflict) {
    await db.write(GROUPS, groups);
    return group;
  }

  const updated = inventory.map((node) => node.id === nodeId ? { ...node, layers: { ...node.layers, blos: false } } : node);
  // Mock requests are serialized. Disable BLOS before saving the membership so
  // an interrupted write cannot leave a second bridge connected.
  await db.write('nodes', updated);
  try {
    await db.write(GROUPS, groups);
  } catch (error) {
    await db.write('nodes', inventory);
    throw error;
  }
  return { ...group, blosDisabledReason: `BLOS was turned off for the joining node. ${conflict}` };
}

/** Trims and checks a group name. Names are unique, ignoring case. */
function validName(raw: unknown, groups: MulticastGroup[], exceptId?: string) {
  const name = String(raw ?? '').trim();
  if (!name || name.length > 40) throw new ApiError(400, 'Enter a group name of 1–40 characters.');
  if (groups.some((g) => g.id !== exceptId && g.name.toLowerCase() === name.toLowerCase())) throw new ApiError(409, 'That group name already exists.');
  return name;
}

export const routes: MockRoute[] = [
  {
    method: 'POST',
    path: '/blos/groups',
    async handle({ body, db }) {
      const groups = await db.read<MulticastGroup[]>(GROUPS);
      const name = validName((body as { name?: string })?.name, groups);
      const next = Math.max(0, ...groups.map((g) => Number(g.id.slice(1)) || 0)) + 1;
      const group: MulticastGroup = { id: 'G' + String(next).padStart(2, '0'), name, members: [] };
      await db.write(GROUPS, [...groups, group]);
      return group;
    },
  },
  {
    method: 'POST',
    path: '/blos/groups/:groupId/members',
    async handle({ params, body, db }) {
      const nodeId = String((body as { nodeId?: string })?.nodeId ?? '');
      const groups = await db.read<MulticastGroup[]>(GROUPS);
      const group = groups.find((g) => g.id === params.groupId);
      if (!group) throw new ApiError(404, `Group ${params.groupId} does not exist.`);
      const inventory = await db.read<NodeRecord[]>('nodes');
      if (!inventory.some((node) => node.id === nodeId)) throw new ApiError(404, `Node ${nodeId} does not exist.`);
      if (groups.some((entry) => entry.members.includes(nodeId))) throw new ApiError(409, `${nodeId} already belongs to a group.`);
      group.members.push(nodeId);
      return saveMembership(db, groups, group, inventory, nodeId);
    },
  },
  {
    method: 'DELETE',
    path: '/blos/groups/:groupId/members/:nodeId',
    async handle({ params, db }) {
      const groups = await db.read<MulticastGroup[]>(GROUPS);
      const group = groups.find((g) => g.id === params.groupId);
      if (!group) throw new ApiError(404, `Group ${params.groupId} does not exist.`);
      if (!group.members.includes(params.nodeId)) throw new ApiError(404, `${params.nodeId} is not a member of ${group.name}.`);
      group.members = group.members.filter((m) => m !== params.nodeId);
      removeLinks(group, params.nodeId);
      await db.write(GROUPS, groups);
      return group;
    },
  },
  {
    method: 'PUT',
    path: '/blos/nodes/:nodeId/group',
    async handle({ params, body, db }) {
      const { groupId, expectedGroupId } = (body ?? {}) as { groupId?: unknown; expectedGroupId?: unknown };
      if (typeof groupId !== 'string' || (expectedGroupId !== null && typeof expectedGroupId !== 'string')) {
        throw new ApiError(400, 'Provide a destination group and the current group.');
      }
      const { group, groups } = await readGroup(db, groupId);
      const inventory = await db.read<NodeRecord[]>('nodes');
      if (!inventory.some((node) => node.id === params.nodeId)) throw new ApiError(404, 'Discovered node not found.');
      const current = groups.find((entry) => entry.members.includes(params.nodeId));
      if (current?.id === groupId) return group;
      if ((current?.id ?? null) !== expectedGroupId) throw new ApiError(409, 'The node’s group changed. Review the current group before moving it.');
      if (current) {
        current.members = current.members.filter((id) => id !== params.nodeId);
        removeLinks(current, params.nodeId);
      }
      group.members.push(params.nodeId);
      return saveMembership(db, groups, group, inventory, params.nodeId);
    },
  },
  {
    method: 'PATCH',
    path: '/blos/groups/:groupId',
    async handle({ params, body, db }) {
      const groups = await db.read<MulticastGroup[]>(GROUPS);
      const group = groups.find((g) => g.id === params.groupId);
      if (!group) throw new ApiError(404, `Group ${params.groupId} does not exist.`);
      group.name = validName((body as { name?: string })?.name, groups, group.id);
      await db.write(GROUPS, groups);
      return group;
    },
  },
  {
    method: 'DELETE',
    path: '/blos/groups/:groupId',
    async handle({ params, db }) {
      const groups = await db.read<MulticastGroup[]>(GROUPS);
      const group = groups.find((g) => g.id === params.groupId);
      if (!group) throw new ApiError(404, `Group ${params.groupId} does not exist.`);
      if (group.members.length || group.managedNodes?.length) throw new ApiError(409, `Remove all members and configured nodes from ${group.name} before deleting the group.`);
      await db.write(GROUPS, groups.filter((g) => g.id !== group.id));
      return { id: group.id };
    },
  },
  {
    method: 'POST',
    path: '/blos/groups/:groupId/topology/nodes',
    async handle({ params, body, db }) {
      const { groups, group } = await readGroup(db, params.groupId);
      const fields = validatedNodeFields(body);
      const { connection } = (body ?? {}) as Partial<AddNetworkNode>;
      const inventory = await db.read<NodeRecord[]>('nodes');
      const target = connection && nodesInGroup(group, inventory).find((candidate) => candidate.id === connection.targetId);
      if (connection !== undefined && (connection?.layer !== 'blos' || !fields.layers.blos || !target || !supportsBlosLink(target))) {
        throw new ApiError(400, 'BLOS links require two BLOS-active nodes in the same group. Other connect layers are unavailable.');
      }
      const id = `configured-${randomUUID()}`;
      const node: ManagedNode = { id, label: `${fields.role} ${fields.missionAppId}`, ...fields };
      group.managedNodes = [...(group.managedNodes ?? []), node];
      if (target) {
        group.links = [...(group.links ?? []), { id: `${group.id}:${id}-${target.id}`, groupId: group.id, from: id, to: target.id, layer: 'blos' }];
        await assertSingleNativeLosBridge(db, groups, inventory, target.id);
      }
      await db.write(GROUPS, groups);
      return group;
    },
  },
  {
    method: 'PATCH',
    path: '/blos/groups/:groupId/topology/nodes/:nodeId',
    async handle({ params, body, db }) {
      const { groups, group } = await readGroup(db, params.groupId);
      const node = group.managedNodes?.find((entry) => entry.id === params.nodeId);
      if (!node) throw new ApiError(404, 'That configured node is no longer in this group.');
      const fields = validatedNodeFields(body);
      const activatingBlos = fields.layers.blos && !node.layers.blos;
      const activatingNativeLos = fields.layers.nativeLos && !node.layers.nativeLos;
      Object.assign(node, fields, { label: `${fields.role} ${fields.missionAppId}` });
      if (activatingBlos || activatingNativeLos) {
        const inventory = await db.read<NodeRecord[]>('nodes');
        await assertSingleNativeLosBridge(db, groups, inventory, node.id);
        if (activatingBlos) {
          const attachedPeers = new Set((group.links ?? []).filter((link) => link.from === node.id || link.to === node.id)
            .map((link) => link.from === node.id ? link.to : link.from));
          for (const id of attachedPeers) await assertSingleNativeLosBridge(db, groups, inventory, id);
        }
      }
      await db.write(GROUPS, groups);
      return group;
    },
  },
  {
    method: 'DELETE',
    path: '/blos/groups/:groupId/topology/nodes/:nodeId',
    async handle({ params, db }) {
      const { groups, group } = await readGroup(db, params.groupId);
      if (!group.managedNodes?.some((node) => node.id === params.nodeId)) throw new ApiError(404, 'That configured node is no longer in this group.');
      group.managedNodes = group.managedNodes.filter((node) => node.id !== params.nodeId);
      removeLinks(group, params.nodeId);
      await db.write(GROUPS, groups);
      return group;
    },
  },
];
