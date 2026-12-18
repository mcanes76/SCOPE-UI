import type { ReactAppManifest } from '../../shell/contracts';
import { AppIcon } from './icon';

export default {
  // <app-identity>
  id: 'app-template',
  name: 'App Template',
  order: 40,
  identityColor: '#49E2CD',
  // </app-identity>
  icon: AppIcon,
  loadMonitor: () => import('./health'),
  load: () => import('./App'),
} satisfies ReactAppManifest;
