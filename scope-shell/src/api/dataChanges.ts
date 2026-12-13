import { API_BASE_URL } from './client';

type ChangedResource = 'groups' | 'connectivity' | 'sensors' | 'nodes';

const channel = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
  ? new BroadcastChannel(`scope-data:${API_BASE_URL}`)
  : null;

import.meta.hot?.dispose(() => channel?.close());

export function watchDataChanges(resource: ChangedResource, refresh: () => Promise<void>) {
  function onMessage(event: MessageEvent<unknown>) {
    if (Array.isArray(event.data) && event.data.includes(resource)) void refresh();
  }
  channel?.addEventListener('message', onMessage);
  import.meta.hot?.dispose(() => channel?.removeEventListener('message', onMessage));
}

export function publishDataChanges(...resources: ChangedResource[]) {
  channel?.postMessage(resources);
}
