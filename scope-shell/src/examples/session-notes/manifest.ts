import type { EmbeddedAppManifest } from '../../shell/contracts';

export default {
  id: 'session-notes',
  name: 'Session Notes',
  identityColor: '#a78bfa',
  hosting: 'embedded',
  url: 'src/examples/session-notes/index.html',
} satisfies EmbeddedAppManifest;
