import type { ScopeAppManifest } from '../../shell/contracts';
import { DisplayIcon } from './icon';

const manifest: ScopeAppManifest = {
  id: 'display',
  name: 'Display',
  order: 20,
  identityColor: '#82B2FF',
  icon: DisplayIcon,
  loadMonitor: () => import('./health'),
  load: () => import('./DisplayApp'),
};

export default manifest;
