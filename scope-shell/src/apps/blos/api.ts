import { api } from '../../api/client';
import { publishDataChanges, watchDataChanges } from '../../api/dataChanges';
import { createResource, useResource } from '../../api/resource';
import { useApiMutation } from '../../api/useApiMutation';
import { refreshConnectivity } from '../../shared/api/network';

export interface MulticastGroup {
  id: string;
  name: string;
  members: string[];
}

const groups = createResource((signal) => api.get<MulticastGroup[]>('/blos/groups', signal));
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

/** POST /blos/groups  { name } */
export const useCreateGroup = () =>
  useGroupMutation((v: { name: string }) => api.post<MulticastGroup>('/blos/groups', { name: v.name }));

/** POST /blos/groups/:groupId/members  { nodeId } */
export const useJoinGroup = () =>
  useGroupMutation((v: { groupId: string; nodeId: string }) => api.post<MulticastGroup>(`/blos/groups/${v.groupId}/members`, { nodeId: v.nodeId }));

/** DELETE /blos/groups/:groupId/members/:nodeId */
export const useLeaveGroup = () =>
  useGroupMutation((v: { groupId: string; nodeId: string }) => api.delete<MulticastGroup>(`/blos/groups/${v.groupId}/members/${v.nodeId}`));

/** PATCH /blos/groups/:groupId  { name } */
export const useRenameGroup = () =>
  useGroupMutation((v: { groupId: string; name: string }) => api.patch<MulticastGroup>(`/blos/groups/${v.groupId}`, { name: v.name }));

/** DELETE /blos/groups/:groupId. The API refuses (409) while the group still has members. */
export const useDeleteGroup = () =>
  useGroupMutation((v: { groupId: string }) => api.delete<{ id: string }>(`/blos/groups/${v.groupId}`));
