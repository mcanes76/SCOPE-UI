import { profile } from '../../api/profiles';
import { api } from '../../api/client';
import { publishDataChanges, watchDataChanges } from '../../api/dataChanges';
import { ApiError } from '../../api/errors';
import { createResource, useResource } from '../../api/resource';
import { useApiMutation } from '../../api/useApiMutation';
import { refreshConnectivity, type AddNetworkNode, type NetworkGroup, type UpdateNetworkNode } from '../../shared/api/network';
import { refreshNodes } from '../../shared/api/nodes';

export type MulticastGroup = NetworkGroup;
type JoinResult = MulticastGroup & { blosDisabledReason?: string };

const groups = createResource((signal) => api.get<MulticastGroup[]>('/blos/groups', signal), undefined, () => profile('network').key);
watchDataChanges('groups', groups.invalidate);

/** GET /blos/groups */
export function useGroups() {
  return useResource(groups);
}

function useGroupMutation<TVariables, TResult>(request: (variables: TVariables) => Promise<TResult>) {
  return useApiMutation(async (variables: TVariables) => {
    const result = await request(variables);
    // Group membership drives connectivity, so refresh both.
    publishDataChanges('groups', 'connectivity');
    await Promise.all([groups.invalidate(), refreshConnectivity()]);
    return result;
  });
}

function useMembershipMutation<TVariables>(request: (variables: TVariables) => Promise<JoinResult>) {
  return useGroupMutation(async (variables: TVariables) => {
    const result = await request(variables);
    if (result.blosDisabledReason) {
      publishDataChanges('nodes');
      await refreshNodes();
    }
    return result;
  });
}

/** POST /blos/groups  { name } */
export const useCreateGroup = () =>
  useGroupMutation((v: { name: string }) => api.post<MulticastGroup>('/blos/groups', { name: v.name }));

/** POST /blos/groups/:groupId/members  { nodeId } */
export const useJoinGroup = () =>
  useMembershipMutation((v: { groupId: string; nodeId: string }) => api.post<JoinResult>(`/blos/groups/${v.groupId}/members`, { nodeId: v.nodeId }));

/** DELETE /blos/groups/:groupId/members/:nodeId */
export const useLeaveGroup = () =>
  useGroupMutation((v: { groupId: string; nodeId: string }) => api.delete<MulticastGroup>(`/blos/groups/${v.groupId}/members/${v.nodeId}`));

export const useSetNodeGroup = () =>
  useMembershipMutation(async ({ nodeId, ...change }: { nodeId: string; groupId: string; expectedGroupId: string | null }) => {
    try {
      return await api.put<JoinResult>(`/blos/nodes/${encodeURIComponent(nodeId)}/group`, change);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) await Promise.all([groups.invalidate(), refreshConnectivity()]);
      throw error;
    }
  });

/** PATCH /blos/groups/:groupId  { name } */
export const useRenameGroup = () =>
  useGroupMutation((v: { groupId: string; name: string }) => api.patch<MulticastGroup>(`/blos/groups/${v.groupId}`, { name: v.name }));

/** DELETE /blos/groups/:groupId. The API refuses (409) while the group contains nodes. */
export const useDeleteGroup = () =>
  useGroupMutation((v: { groupId: string }) => api.delete<{ id: string }>(`/blos/groups/${v.groupId}`));

export const useAddTopologyNode = () =>
  useGroupMutation(({ groupId, node }: { groupId: string; node: AddNetworkNode }) =>
    api.post<MulticastGroup>(`/blos/groups/${groupId}/topology/nodes`, node));

export const useUpdateTopologyNode = () =>
  useGroupMutation(({ groupId, nodeId, node }: { groupId: string; nodeId: string; node: UpdateNetworkNode }) =>
    api.patch<MulticastGroup>(`/blos/groups/${groupId}/topology/nodes/${nodeId}`, node));

export const useRemoveTopologyNode = () =>
  useGroupMutation(({ groupId, nodeId }: { groupId: string; nodeId: string }) =>
    api.delete<MulticastGroup>(`/blos/groups/${groupId}/topology/nodes/${nodeId}`));
