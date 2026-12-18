// Only implemented templates have a file list. The shell supports all three hosts.
const templates = new Map([
  ['react', {
    label: 'React',
    files: Object.freeze(['icon.tsx', 'health.ts', 'App.tsx']),
    rest: Object.freeze({ file: 'health.ts', source: 'restHealth.ts' }),
  }],
  ['adapter', {
    label: 'DOM adapter',
    files: Object.freeze(['mount.js', 'health.js']),
    rest: Object.freeze({ file: 'health.js', source: 'restHealth.js' }),
  }],
  ['embedded', { label: 'Embedded page', files: Object.freeze([]) }],
]);

// Keep prompt choices in sync with the set of templates ready to generate.
export function availableTemplates() {
  return [...templates]
    .map(([hosting, template]) => ({ hosting, label: template.label, supportsRest: !!template.rest }));
}

function embeddedPage(id, url, bridge) {
  if (bridge !== undefined && typeof bridge !== 'boolean') throw new Error('Expected a boolean bridge setting.');
  if (url === undefined) {
    if (bridge === false) throw new Error('A generated page requires the SCOPE bridge.');
    return { create: true, url: 'applications/' + id + '/index.html', bridge: true };
  }

  const invalid = new Error('Use an HTTP(S) URL or deployment path without credentials.');
  if (typeof url !== 'string' || !url || /[\\\s]/.test(url) || /^[?#]/.test(url) || url.startsWith('//')) throw invalid;
  let entry;
  try {
    entry = new URL(url, 'https://scope.invalid/');
  } catch {
    throw invalid;
  }
  if (!['https:', 'http:'].includes(entry.protocol) || entry.username || entry.password ||
      (/^[a-z][\w+.-]*:/i.test(url) && !/^https?:\/\/[^/]/i.test(url))) throw invalid;
  return { create: false, url, bridge: bridge ?? false };
}

export function resolveConfig({ id, name, hosting = 'react', order = 40, identityColor = '#49E2CD', endpoint, url, bridge }) {
  const template = templates.get(hosting);
  if (!template) throw new Error('Unknown hosting model: ' + hosting);

  if (typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(id)) {
    throw new Error('Use a portable folder name with lowercase letters, digits and single hyphens between words.');
  }
  if (name === undefined) name = id.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
  if (typeof name !== 'string' || !name.trim()) throw new Error('Provide a nonempty display name.');
  if (!Number.isSafeInteger(order)) throw new Error('Provide an integer navigation order.');
  if (typeof identityColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(identityColor)) {
    throw new Error('Provide a six-digit hex color such as #49E2CD.');
  }

  if (endpoint !== undefined && (!template.rest || typeof endpoint !== 'string' ||
      !/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(endpoint))) {
    throw new Error('Enter an API path such as /items or /reports/daily, without a host or query.');
  }

  if (hosting !== 'embedded' && (url !== undefined || bridge !== undefined)) {
    throw new Error('URL and bridge settings require embedded hosting.');
  }

  return {
    hosting,
    page: hosting === 'embedded' ? embeddedPage(id, url, bridge) : undefined,
    endpoint,
    rest: template.rest,
    files: template.files,
    identity: { id, name: name.trim(), order, identityColor },
  };
}
