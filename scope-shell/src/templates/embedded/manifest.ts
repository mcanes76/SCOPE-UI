import type { EmbeddedAppManifest } from '../../shell/contracts';

export default {
  // <app-identity>
  id: 'embedded-template',
  name: 'Embedded Template',
  order: 40,
  identityColor: '#49E2CD',
  url: 'applications/embedded-template/index.html',
  bridge: true,
  // </app-identity>
  hosting: 'embedded',
} satisfies EmbeddedAppManifest;
