/**
 * Status levels used by the shell and applications:
 *   ready       green   working normally
 *   warning     yellow  "Attention": something needs a look
 *   unavailable red     the app or service cannot be reached or cannot load
 *                       its data (for example the REST API is down)
 */
export type StatusLevel = 'ready' | 'warning' | 'unavailable';

export const statusColor: Record<StatusLevel, string> = {
  ready: '#00D96C',
  warning: '#FFD000',
  unavailable: '#F23545',
};

/** Theme-aware status color for DOM and SVG surfaces. */
export const statusTone = (level: StatusLevel) => `var(--${level})`;

export const statusWord: Record<StatusLevel, string> = {
  ready: 'Ready',
  warning: 'Attention',
  unavailable: 'Unavailable',
};
