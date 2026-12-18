import { profile } from '../../api/profiles';
/** Node service shared by BLOS and Display. */
import { api } from '../../api/client';
import { publishDataChanges, watchDataChanges } from '../../api/dataChanges';
import { createResource, useResource } from '../../api/resource';
import { useApiMutation } from '../../api/useApiMutation';
import type { StatusLevel } from '../status';
import { refreshConnectivity } from './network';

/**
 * A node is either ready (green) or needs attention (yellow). Nodes are never
 * "unavailable"; that level is for an app or service that cannot be reached.
 */
export type NodeStatus = Exclude<StatusLevel, 'unavailable'>;

export interface NodeLayerState {
  blos?: boolean;
  nativeLos?: boolean;
  type3?: boolean;
}

export interface NetworkNode {
  id: string;
  label: string;
  missionAppId?: number;
  nativeLosId?: number;
  layers?: NodeLayerState;
  ownship?: boolean;
  lat?: number;
  lon?: number;
}

export interface NodeRecord extends NetworkNode {
  /** Degrees, WGS84. */
  lat: number;
  /** Degrees, WGS84. Negative is west. */
  lon: number;
  status: NodeStatus;
}

const nodes = createResource((signal) => api.get<NodeRecord[]>('/nodes', signal), undefined, () => profile('network').key);
watchDataChanges('nodes', nodes.invalidate);
export const refreshNodes = nodes.invalidate;

export function useNodes() {
  return useResource(nodes);
}

export const isHybridNode = (node: NetworkNode) => node.layers?.blos === true && node.layers.nativeLos === true;

export function useSetNodeBlos() {
  return useApiMutation(async ({ id, active }: { id: string; active: boolean }) => {
    await api.patch<NodeRecord>(`/nodes/${encodeURIComponent(id)}/blos`, { active });
    publishDataChanges('nodes', 'connectivity');
    await Promise.all([nodes.invalidate(), refreshConnectivity()]);
  });
}
