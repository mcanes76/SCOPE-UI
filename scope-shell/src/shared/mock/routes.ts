/**
 * Mock handlers for endpoints that are not owned by one application.
 * Loaded by src/api/mock/server.ts alongside the per-app routes.
 */
import { ApiError } from '../../api/errors';
import type { MockRoute } from '../../api/mock/types';
import type { NetworkConnectivity, NetworkGroup } from '../api/network';
import type { NodeRecord } from '../api/nodes';
import { assertSingleNativeLosBridge, mockConnectivity } from './connectivity';

export const routes: MockRoute[] = [
  {
    method: 'PATCH',
    path: '/nodes/:id/blos',
    async handle({ params, body, db }) {
      const { active } = (body ?? {}) as { active?: unknown };
      if (typeof active !== 'boolean') throw new ApiError(400, 'Select whether BLOS is active.');
      const inventory = await db.read<NodeRecord[]>('nodes');
      const node = inventory.find((entry) => entry.id === params.id);
      if (!node) throw new ApiError(404, 'Discovered node not found.');
      const activating = active && node.layers?.blos !== true;
      node.layers = { ...node.layers, blos: active };
      if (activating) {
        const groups = await db.read<NetworkGroup[]>('blos/groups');
        await assertSingleNativeLosBridge(db, groups, inventory, node.id);
      }
      await db.write('nodes', inventory);
      return node;
    },
  },
  {
    method: 'GET',
    path: '/network/connectivity',
    async handle({ db }): Promise<NetworkConnectivity> {
      const groups = await db.read<NetworkGroup[]>('blos/groups');
      const inventory = await db.read<NodeRecord[]>('nodes');
      const { blos, nativeLos } = await mockConnectivity(db, groups, inventory);
      return { groups, links: [...blos, ...nativeLos] };
    },
  },
];
