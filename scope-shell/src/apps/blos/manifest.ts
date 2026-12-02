import type { ScopeAppManifest } from '../../shell/contracts';
import { BlosIcon } from './icon';

const manifest: ScopeAppManifest = {
  id: 'blos',
  name: 'BLOS',
  order: 10,
  identityColor: '#38E8F2',
  icon: BlosIcon,
  load: () => import('./BlosApp'),
};

export default manifest;
