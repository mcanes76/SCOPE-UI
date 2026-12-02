import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';

export interface SystemStatus {
  connected: boolean;
  environment: string;
  message: string;
  serverTime: string | null;
}

export function useSystemStatus() {
  return useQuery({
    queryKey: ['system', 'status'],
    queryFn: () => api.get<SystemStatus>('/system/status'),
    refetchInterval: 30_000,
  });
}
