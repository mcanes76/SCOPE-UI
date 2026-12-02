import { useCallback, useEffect, useState } from 'react';

/**
 * docked: full width, takes space from the workspace
 * rail:   collapsed to icons only
 */
export type PaneMode = 'docked' | 'rail';

export interface PaneSizing {
  /** Default (and minimum) width in pixels. */
  defaultWidth: number;
  /** Largest width in pixels. Also capped at 40% of the window. */
  maxWidth: number;
}

export interface PaneController {
  open: boolean;
  mode: PaneMode;
  /** Current expanded width in pixels. */
  width: number;
  minWidth: number;
  maxWidth: number;
  expand(): void;
  collapse(): void;
  setWidth(width: number): void;
  resetWidth(): void;
}

interface Saved {
  open: boolean;
  width: number | null;
}

const storageKey = (id: string) => `scope.shell.pane.${id}`;

function load(id: string): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(id)) ?? 'null') as { open?: unknown; width?: unknown } | null;
    if (saved && typeof saved.open === 'boolean') {
      return { open: saved.open, width: typeof saved.width === 'number' ? saved.width : null };
    }
  } catch {
    // Storage can be unavailable (private windows, blocked site data). Fall back to defaults.
  }
  return { open: true, width: null };
}

const maxFor = (sizing: PaneSizing) =>
  Math.max(sizing.defaultWidth, Math.min(sizing.maxWidth, Math.round(window.innerWidth * 0.4)));

export function usePaneState(id: string, sizing: PaneSizing): PaneController {
  const [state, setState] = useState<Saved>(() => load(id));
  const [max, setMax] = useState(() => maxFor(sizing));

  // The maximum follows the window size.
  useEffect(() => {
    const onResize = () => setMax(maxFor(sizing));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [sizing]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey(id), JSON.stringify(state));
    } catch {
      // Ignore; the layout still works for this session.
    }
  }, [id, state]);

  const expand = useCallback(() => setState((s) => ({ ...s, open: true })), []);
  const collapse = useCallback(() => setState((s) => ({ ...s, open: false })), []);
  const setWidth = useCallback((width: number) => setState((s) => ({ ...s, width: Math.round(width) })), []);
  const resetWidth = useCallback(() => setState((s) => ({ ...s, width: null })), []);

  const width = Math.max(sizing.defaultWidth, Math.min(max, state.width ?? sizing.defaultWidth));

  return {
    open: state.open,
    mode: state.open ? 'docked' : 'rail',
    width,
    minWidth: sizing.defaultWidth,
    maxWidth: max,
    expand,
    collapse,
    setWidth,
    resetWidth,
  };
}
