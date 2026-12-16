import { API_BASE_URL } from './client';

export const resourceNames = ['groups', 'connectivity', 'sensors', 'nodes'] as const;
export type ChangedResource = typeof resourceNames[number];

const channel = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
  ? new BroadcastChannel(`scope-data:${API_BASE_URL}`)
  : null;

type Listener = (resources: readonly ChangedResource[], sender?: object) => void;
const subscribers = new Set<Listener>();

export function subscribeDataChanges(listener: Listener) {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}

function notify(resources: readonly ChangedResource[], sender?: object) {
  for (const listener of subscribers) listener(resources, sender);
}

channel?.addEventListener('message', ({ data }) => {
  if (Array.isArray(data)) notify(resourceNames.filter(name => data.includes(name)));
});
import.meta.hot?.dispose(() => channel?.close());

// React writes already refresh their own page's resources. Embedded writes
// and broadcasts from other windows also need to refresh local subscribers.
const localWrite = {};
export function watchDataChanges(resource: ChangedResource, refresh: () => Promise<void>) {
  const unsubscribe = subscribeDataChanges((resources, sender) => {
    if (sender !== localWrite && resources.includes(resource)) void refresh();
  });
  import.meta.hot?.dispose(unsubscribe);
}

export function publishDataChanges(...resources: ChangedResource[]) {
  notify(resources, localWrite);
  channel?.postMessage(resources);
}

export function publishEmbeddedChanges(sender: object, resources: readonly ChangedResource[]) {
  notify(resources, sender);
  channel?.postMessage(resources);
}
