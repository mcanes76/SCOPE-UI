import { profile } from '../api/profiles';
import { api } from '../api/client';
import { createResource, useResource } from '../api/resource';

export interface SystemStatus {
  connected: boolean;
  environment: string;
  message: string;
  serverTime: string | null;
}

const systemStatus = createResource((signal) => api.get<SystemStatus>('/system/status', signal), 30_000, () => profile('system').key);

export function useSystemStatus() {
  return useResource(systemStatus);
}
