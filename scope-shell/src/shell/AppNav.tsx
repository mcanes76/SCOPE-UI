import { initializing } from './health';
import { Link } from 'react-router-dom';
import { statusTone, statusWord } from '../shared/status';
import type { ScopeAppManifest } from './contracts';
import { useShellState } from './ShellContext';
import { LinkIcon } from './icons';
import { SidePane } from './SidePane';
import type { PaneController } from './usePaneState';

function AppLink({ app, active, rail }: { app: ScopeAppManifest; active: boolean; rail: boolean }) {
  const { statuses } = useShellState();
  const level = statuses[app.id]?.level ?? initializing.level;
  const AppIcon = app.icon ?? LinkIcon;
  return (
    <li>
      <Link
        to={`/apps/${app.id}`}
        className="nav-app"
        aria-label={`${app.name} / ${statusWord[level]}`}
        aria-current={active ? 'page' : undefined}
        title={rail ? app.name : undefined}
        style={{ ['--app' as string]: app.identityColor, ['--st' as string]: statusTone(level) }}
      >
        <AppIcon className="icon" />
        <span className="label">{app.name}</span>
        <span className="dot" aria-hidden="true" />
      </Link>
    </li>
  );
}

export function AppNav({ apps, pane, activeId }: { apps: readonly ScopeAppManifest[]; pane: PaneController; activeId?: string }) {
  return (
    <SidePane
      side="left"
      label="Applications"
      pane={pane}
      heading={<><div className="eyebrow">Applications</div><span className="pane-sub">{apps.length} registered</span></>}
      rail={<ul className="nav-list">{apps.map((a) => <AppLink key={a.id} app={a} active={a.id === activeId} rail />)}</ul>}
    >
      <ul className="nav-list">
        {apps.map((a) => <AppLink key={a.id} app={a} active={a.id === activeId} rail={false} />)}
      </ul>
    </SidePane>
  );
}
