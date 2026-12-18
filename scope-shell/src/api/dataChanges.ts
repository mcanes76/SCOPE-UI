import { profile } from './profiles';

export const resourceNames = ['groups', 'connectivity', 'sensors', 'nodes'] as const;
export type ChangedResource = typeof resourceNames[number];

const channel = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
  ? new BroadcastChannel('scope-data:v2')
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

function channelKey(name: ChangedResource) {
  return profile(name === 'sensors' ? 'sensors' : 'network').key;
}

function broadcast(resources: readonly ChangedResource[]) {
  channel?.postMessage(resources.map(name => ({ name, source: channelKey(name) })));
}

channel?.addEventListener('message', ({ data }) => {
  if (!Array.isArray(data)) return;
  const changed = resourceNames.filter(name => data.some(r => r?.name === name && r.source === channelKey(name)));
  if (changed.length) notify(changed);
});
import.meta.hot?.dispose(() => channel?.close());

// React writes already refresh their own page's resources. Hosted app writes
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
  broadcast(resources);
}

export function publishHostedChanges(sender: object, resources: readonly ChangedResource[]) {
  notify(resources, sender);
  broadcast(resources);
}
