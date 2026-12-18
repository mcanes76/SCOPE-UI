export type Service = 'system' | 'network' | 'sensors' | `app:${string}`;
export type Mode = 'mock' | 'live';
export interface Profile { mode: Mode; base: string; key: string }

// Routing is immutable for the lifetime of one bundle. A profile change starts
// a new document with new module caches and a separate invalidation namespace.
export function createProfiles(mode: Mode, base: string, selections = '', revision = '1') {
  const live = new Set(selections.split(',').map(item => item.trim()).filter(Boolean));
  for (const service of live) {
    if (!/^(system|network|sensors|app:[a-z0-9]+(-[a-z0-9]+)*)$/.test(service)) {
      throw new Error('Invalid VITE_SCOPE_LIVE_SERVICES. Use system, network, sensors or app:<id>.');
    }
  }
  if (live.size && (mode !== 'mock' || base !== '/api')) {
    throw new Error('Mixed routing requires the mock /api baseline.');
  }
  function profile(service?: Service): Profile {
    const routed = !!service && live.has(service);
    const root = routed ? '/scope-live' : base;
    const source = routed ? 'live' : mode;
    return { mode: source, base: root, key: JSON.stringify([source, root, revision]) };
  }
  return { profile, mixed: live.size > 0 };
}

export function owner(path: string): Service | undefined {
  const segment = path.split(/[/?]/)[1];
  if (segment === 'system') return 'system';
  if (segment === 'calibration') return 'sensors';
  if (['blos', 'network', 'nodes'].includes(segment)) return 'network';
}

export const API_MODE: Mode = import.meta.env.VITE_API_MODE === 'live' ? 'live' : 'mock';
export const API_BASE_URL: string = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(/\/$/, '');
export const { profile, mixed } = createProfiles(API_MODE, API_BASE_URL,
  import.meta.env.VITE_SCOPE_LIVE_SERVICES, import.meta.env.VITE_SCOPE_PROFILE_REVISION);
export const networkMode = profile('network').mode;
export const sensorMode = profile('sensors').mode;
export const systemProfile = profile('system');
export const sourceLabel = mixed ? 'Mixed mock / live' : API_MODE === 'mock' ? 'Mock API' : 'Live REST';

export function appProfile(id: string) {
  if (id === 'blos' || id === 'display') return profile('network');
  if (id === 'calibration') return profile('sensors');
  return profile(`app:${id}`);
}
