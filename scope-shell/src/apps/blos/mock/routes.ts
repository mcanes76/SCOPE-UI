/**
 * Mock handlers for the BLOS write endpoints. GET /blos/groups
 * is served straight from mock-api/blos/groups.json. Writes are saved to that file.
 */
import { ApiError } from '../../../api/errors';
import type { MockDb, MockRoute } from '../../../api/mock/types';
import type { NodeRecord } from '../../../shared/api/nodes';
import type { MulticastGroup } from '../api';

const GROUPS = 'blos/groups';

async function eligible(db: MockDb, groups: MulticastGroup[], nodeId: string) {
  const nodes = await db.read<NodeRecord[]>('nodes');
  const node = nodes.find((n) => n.id === nodeId);
  if (!node) throw new ApiError(404, `Node ${nodeId} does not exist.`);
  if (groups.some((g) => g.members.includes(nodeId))) throw new ApiError(409, `${nodeId} already belongs to a group.`);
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
      await eligible(db, groups, nodeId);
      group.members.push(nodeId);
      await db.write(GROUPS, groups);
      return group;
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
      await db.write(GROUPS, groups);
      return group;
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
      if (group.members.length) throw new ApiError(409, `${group.name} still has ${group.members.length} member${group.members.length === 1 ? '' : 's'}. Remove them before deleting the group.`);
      await db.write(GROUPS, groups.filter((g) => g.id !== group.id));
      return { id: group.id };
    },
  },
];
