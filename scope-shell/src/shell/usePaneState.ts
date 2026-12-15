import { useEffect, useMemo, useState } from 'react';
import { defaults, fitWorkspace, preset, restoreWorkspace, type Layout, type Side, type Workspace } from './workspace';

export interface PaneController {
  mode: 'docked' | 'rail' | 'overlay';
  width: number;
  minWidth: number;
  maxWidth: number;
  expand(): void;
  collapse(): void;
  setWidth(width: number): void;
  resetWidth(): void;
}

const key = (id: string) => 'scope.shell.workspace.v1.' + id;

function load(id: string) {
  try {
    const read = (name: string) => JSON.parse(localStorage.getItem(name) ?? 'null');
    return restoreWorkspace(read(key(id)) ?? {
      nav: read('scope.shell.pane.nav'), status: read('scope.shell.pane.status'),
    });
  } catch {
    return defaults;
  }
}

export function useWorkspace(id: string) {
  const [saved, setSaved] = useState(() => new Map<string, Workspace>());
  const [viewport, setViewport] = useState(window.innerWidth);
  const [overlay, setOverlay] = useState<Side>();
  const state = useMemo(() => saved.get(id) ?? load(id), [saved, id]);
  const fit = fitWorkspace(state, viewport);

  useEffect(() => {
    const resize = () => {
      setViewport(window.innerWidth);
      setOverlay(undefined);
    };
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  useEffect(() => { setOverlay(undefined); }, [id]);

  function save(next: Workspace) {
    setSaved(current => new Map(current).set(id, next));
    try { localStorage.setItem(key(id), JSON.stringify(next)); } catch { /* Keep session preferences. */ }
  }

  function select(mode: Layout) {
    setOverlay(undefined);
    save(preset(state, mode));
  }

  function toggleFocus() {
    setOverlay(undefined);
    save({ ...state, focus: !state.focus });
  }

  function controller(side: Side): PaneController {
    const current = state[side];
    const size = fit[side];
    const min = defaults[side].width;
    function setWidth(width: number) {
      save({ ...state, [side]: { ...current, width: Math.round(width) } });
    }
    return {
      mode: overlay === side ? 'overlay' : size.open ? 'docked' : 'rail',
      width: size.open ? size.width : min,
      minWidth: min,
      maxWidth: Math.max(min, size.max),
      expand() {
        const next = { ...state, focus: false, [side]: { ...current, open: true } };
        if (!fitWorkspace(next, viewport)[side].open) {
          if (state.focus) save({ ...state, focus: false });
          setOverlay(side);
        } else {
          setOverlay(undefined);
          save(next);
        }
      },
      collapse() {
        setOverlay(undefined);
        if (overlay !== side) save({ ...state, [side]: { ...current, open: false } });
      },
      setWidth,
      resetWidth: () => setWidth(min),
    };
  }

  const nav = controller('nav');
  const status = controller('status');
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || document.querySelector('dialog[open]') ||
          (event.target instanceof HTMLElement && event.target.closest('input, textarea, select:not(.workspace-select), [contenteditable]'))) return;
      if (event.key === 'Escape' && overlay) setOverlay(undefined);
      else if (event.key === 'Escape' && state.focus) toggleFocus();
      else if (event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
        if (event.key === '3') toggleFocus();
        else if (event.key === '1' || event.key === '2') {
          const pane = event.key === '1' ? nav : status;
          if (state.focus || pane.mode === 'rail') pane.expand();
          else pane.collapse();
        } else return;
      } else return;
      event.preventDefault();
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });

  return {
    nav, status, overlay, dismiss: () => setOverlay(undefined), select, toggleFocus, focus: state.focus,
    mode: state.focus ? 'focus' : state.nav.open && state.status.open ? 'standard'
      : !state.nav.open && !state.status.open ? 'compact' : 'custom',
    reset() { setOverlay(undefined); save(defaults); },
  };
}
