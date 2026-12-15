import type { ScopeAppManifest } from '../../shell/contracts';
import { CalibrationIcon } from './icon';

const manifest: ScopeAppManifest = {
  id: 'calibration',
  name: 'Sensor Alignment',
  order: 30,
  identityColor: '#CEACFF',
  icon: CalibrationIcon,
  loadMonitor: () => import('./health'),
  load: () => import('./CalibrationApp'),
};

export default manifest;
