import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';
import { networkKeys } from '../../shared/api/network';

export interface MulticastGroup {
  id: string;
  name: string;
  members: string[];
}

const keys = {
  groups: ['blos', 'groups'] as const,
};

/** GET /blos/groups */
export function useGroups() {
  return useQuery({ queryKey: keys.groups, queryFn: () => api.get<MulticastGroup[]>('/blos/groups') });
}

function useGroupMutation<TVariables, TResult>(request: (variables: TVariables) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    // Group membership drives connectivity, so refresh both.
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.groups }),
      queryClient.invalidateQueries({ queryKey: networkKeys.connectivity }),
    ]),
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
