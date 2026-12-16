import type { AdapterAppManifest } from '../../shell/contracts';

export default {
  id: 'node-directory',
  name: 'Node Directory',
  identityColor: '#14b8a6',
  hosting: 'adapter',
  resources: ['nodes'],
  loadAdapter: () => import('./mount.js'),
} satisfies AdapterAppManifest;
