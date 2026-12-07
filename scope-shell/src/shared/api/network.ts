/**
 * Network connectivity shared by applications. BLOS (topology) and Display
 * (globe) both draw these links, so they always show the same connections.
 *
 * The backend derives the links from group membership: every member of a
 * group is linked to every other member of the same group. Ungrouped nodes
 * have no links, and groups are never linked to each other.
 */
import { api } from '../../api/client';
import { watchDataChanges } from '../../api/dataChanges';
import { createResource, useResource } from '../../api/resource';

export interface NetworkGroup {
  id: string;
  name: string;
  members: string[];
}

export interface NetworkLink {
  id: string;
  groupId: string;
  from: string;
  to: string;
}

export interface NetworkConnectivity {
  /** Groups in their canonical order. A group's color comes from its position here. */
  groups: NetworkGroup[];
  links: NetworkLink[];
}

const connectivity = createResource((signal) => api.get<NetworkConnectivity>('/network/connectivity', signal));
watchDataChanges('connectivity', connectivity.invalidate);

export const refreshConnectivity = connectivity.invalidate;

/** GET /network/connectivity */
export function useConnectivity() {
  return useResource(connectivity);
}
