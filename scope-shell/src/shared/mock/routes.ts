/**
 * Mock handlers for endpoints that are not owned by one application.
 * Loaded by src/api/mock/server.ts alongside the per-app routes.
 */
import type { MockRoute } from '../../api/mock/types';
import type { NetworkConnectivity, NetworkGroup } from '../api/network';

export const routes: MockRoute[] = [
  {
    // Derived from group membership in mock-api/blos/groups.json, so it
    // always reflects the latest group changes.
    method: 'GET',
    path: '/network/connectivity',
    async handle({ db }): Promise<NetworkConnectivity> {
      const groups = await db.read<NetworkGroup[]>('blos/groups');
      const links = groups.flatMap((g) =>
        g.members.flatMap((a, i) => g.members.slice(i + 1).map((b) => ({ id: `${g.id}:${a}-${b}`, groupId: g.id, from: a, to: b }))),
      );
      return { groups, links };
    },
  },
];
