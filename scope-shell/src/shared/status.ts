/**
 * Status levels used by the shell and applications:
 *   ready       green   working normally
 *   warning     yellow  "Attention": something needs a look
 *   unavailable red     the app or service cannot be reached or cannot load
 *                       its data (for example the REST API is down)
 */
export type StatusLevel = 'ready' | 'warning' | 'unavailable';

export type HealthLevel = StatusLevel | 'initializing' | 'reconnecting';

export const statusColor: Record<StatusLevel, string> = {
  ready: '#00D96C',
  warning: '#FFD000',
  unavailable: '#F23545',
};

/** Theme-aware status color for DOM and SVG surfaces. */
export const statusTone = (level: HealthLevel) => `var(--${level})`;

export const statusWord: Record<HealthLevel, string> = {
  initializing: 'Initializing',
  reconnecting: 'Reconnecting',
  ready: 'Ready',
  warning: 'Attention',
  unavailable: 'Unavailable',
};
