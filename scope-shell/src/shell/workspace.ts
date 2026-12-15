export type Side = 'nav' | 'status';
export type Layout = 'standard' | 'compact' | 'focus';
export interface Workspace {
  focus: boolean;
  nav: { open: boolean; width: number };
  status: { open: boolean; width: number };
}

export const defaults: Workspace = {
  focus: false,
  nav: { open: true, width: 225 },
  status: { open: true, width: 250 },
};

const limits = { nav: 420, status: 480 };

export function restoreWorkspace(value: unknown): Workspace {
  const saved = value as Partial<Workspace> | null;
  function pane(side: Side) {
    const item = saved?.[side];
    const min = defaults[side].width;
    return {
      open: typeof item?.open === 'boolean' ? item.open : true,
      width: item && Number.isFinite(item.width) ? Math.max(min, Math.min(limits[side], Math.round(item.width))) : min,
    };
  }
  return { focus: saved?.focus === true, nav: pane('nav'), status: pane('status') };
}

export function preset(state: Workspace, mode: Layout): Workspace {
  if (mode === 'focus') return { ...state, focus: true };
  const open = mode === 'standard';
  return { focus: false, nav: { ...state.nav, open }, status: { ...state.status, open } };
}

// Leave at least 560px for the application when docking panes. A temporary
// overlay lets narrow screens access either pane without changing saved widths.
export function fitWorkspace(state: Workspace, viewport: number) {
  const budget = viewport - 560;
  const nav = state.nav.open && budget >= defaults.nav.width + 48;
  const status = state.status.open && budget >= defaults.status.width + (nav ? defaults.nav.width : 56);
  const capacity = (side: Side) => Math.min(limits[side], Math.floor(viewport * 0.4));
  const navWidth = nav ? Math.min(state.nav.width, capacity('nav'), budget - (status ? defaults.status.width : 48)) : 56;
  const statusWidth = status ? Math.min(state.status.width, capacity('status'), budget - navWidth) : 48;
  return {
    nav: { open: nav, width: navWidth, max: Math.min(capacity('nav'), budget - statusWidth) },
    status: { open: status, width: statusWidth, max: Math.min(capacity('status'), budget - navWidth) },
  };
}
