import type { AdapterAppManifest } from '../../shell/contracts';

export default {
  // <app-identity>
  id: 'adapter-template',
  name: 'Adapter Template',
  order: 40,
  identityColor: '#49E2CD',
  // </app-identity>
  hosting: 'adapter',
  loadAdapter: () => import('./mount.js'),
} satisfies AdapterAppManifest;
