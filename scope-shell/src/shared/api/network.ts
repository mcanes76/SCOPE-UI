/**
 * Network connectivity shared by applications. BLOS (topology) and Display
 * (globe) both draw these links, so they always show the same connections.
 *
 * The backend derives the links from group membership: every member of a
 * group is linked to every other member of the same group. Ungrouped nodes
 * have no links, and groups are never linked to each other.
 */
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';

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

export const networkKeys = { connectivity: ['network', 'connectivity'] as const };

/** GET /network/connectivity */
export function useConnectivity() {
  return useQuery({ queryKey: networkKeys.connectivity, queryFn: () => api.get<NetworkConnectivity>('/network/connectivity') });
}
