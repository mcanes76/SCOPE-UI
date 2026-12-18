import type { AppStatus } from './contracts';

const protocol = 'scope-pop-out-v1';

export type PopOutMessage =
  | { type: 'ready' }
  | { type: 'attach'; state: unknown }
  | { type: 'checkpoint'; state: unknown; status?: AppStatus }
  | { type: 'request-return' }
  | { type: 'prepare-return' }
  | { type: 'return'; state: unknown }
  | { type: 'returned' }
  | { type: 'return-declined'; message: string };

type Envelope = PopOutMessage & { protocol: typeof protocol; token: string; implementation?: string };

export const POP_OUT_TIMEOUT = 10_000;
export const CHECKPOINT_INTERVAL = 500;

export function newPopOutToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function isPopOutToken(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
}

export function standaloneUrl(appId: string, token?: string) {
  const url = new URL(`${import.meta.env.BASE_URL}standalone.html`, window.location.href);
  url.searchParams.set('app', appId);
  if (token !== undefined) url.searchParams.set('popout', token);
  return url.href;
}

export function sendPopOut(target: Window, token: string, message: PopOutMessage, implementation?: string) {
  const envelope: Envelope = { protocol, token, ...message, ...(implementation ? { implementation } : {}) };
  target.postMessage(envelope, window.location.origin);
}

export function readPopOut(event: MessageEvent<unknown>): Envelope | undefined {
  if (event.origin !== window.location.origin || !event.data || typeof event.data !== 'object') return;
  const message = event.data as Partial<Envelope>;
  if (message.protocol !== protocol || !isPopOutToken(message.token)) return;
  // App snapshots come from the matching same-origin opener or pop-out, not the URL.
  return message as Envelope;
}
