/** Read-only node service shared by applications (BLOS and Display both use it). */
import { api } from '../../api/client';
import { createResource, useResource } from '../../api/resource';
import type { StatusLevel } from '../status';

/**
 * A node is either ready (green) or needs attention (yellow). Nodes are never
 * "unavailable"; that level is for an app or service that cannot be reached.
 */
export type NodeStatus = Exclude<StatusLevel, 'unavailable'>;

export interface NodeRecord {
  id: string;
  label: string;
  /** Degrees, WGS84. */
  lat: number;
  /** Degrees, WGS84. Negative is west. */
  lon: number;
  status: NodeStatus;
}

const nodes = createResource((signal) => api.get<NodeRecord[]>('/nodes', signal));

export function useNodes() {
  return useResource(nodes);
}
