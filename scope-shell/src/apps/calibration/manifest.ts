import type { ScopeAppManifest } from '../../shell/contracts';
import { CalibrationIcon } from './icon';

const manifest: ScopeAppManifest = {
  id: 'calibration',
  name: 'Sensor Calibration',
  order: 30,
  identityColor: '#CEACFF',
  icon: CalibrationIcon,
  load: () => import('./CalibrationApp'),
};

export default manifest;
