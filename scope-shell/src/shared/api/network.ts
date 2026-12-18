import { profile } from '../../api/profiles';
/**
 * Network connectivity shared by applications. BLOS (topology) and Display
 * (globe) both draw these links, so they always show the same connections.
 *
 * Links include the existing membership-derived connections and any
 * explicitly configured topology links.
 */
import { api } from '../../api/client';
import { watchDataChanges } from '../../api/dataChanges';
import { createResource, useResource } from '../../api/resource';
import type { NetworkNode, NodeLayerState } from './nodes';

export interface NetworkGroup {
  id: string;
  name: string;
  members: string[];
  managedNodes?: ManagedNode[];
  links?: BlosLink[];
}

export interface ManagedNode extends NetworkNode {
  role: 'Host' | 'Support';
  missionAppId: number;
  nativeLosId: number;
  layers: Required<NodeLayerState>;
}

export interface UpdateNetworkNode {
  role: ManagedNode['role'];
  missionAppId: number;
  nativeLosId: number;
  layers: ManagedNode['layers'];
}

export interface AddNetworkNode extends UpdateNetworkNode {
  connection?: { layer: 'blos'; targetId: string };
}

interface LinkEndpoints {
  id: string;
  from: string;
  to: string;
}

export interface BlosLink extends LinkEndpoints {
  groupId: string;
  layer?: 'blos';
}

export interface NativeLosLink extends LinkEndpoints {
  layer: 'nativeLos';
  networkId: string;
  networkName: string;
}

export type NetworkLink = BlosLink | NativeLosLink;
export const NATIVE_LOS_LINK_COLOR = '#7DD3FC';

export function nativeLosNetworkNames(links: readonly NetworkLink[]) {
  const names = new Map<string, string>();
  for (const link of links) {
    if (link.layer === 'nativeLos') names.set(link.networkId, link.networkName);
  }
  return [...names.values()];
}

export interface NetworkConnectivity {
  /** Groups in their canonical order. A group's color comes from its position here. */
  groups: NetworkGroup[];
  links: NetworkLink[];
}

const connectivity = createResource((signal) => api.get<NetworkConnectivity>('/network/connectivity', signal), undefined, () => profile('network').key);
watchDataChanges('connectivity', connectivity.invalidate);

export const refreshConnectivity = connectivity.invalidate;

/** GET /network/connectivity */
export function useConnectivity() {
  return useResource(connectivity);
}
