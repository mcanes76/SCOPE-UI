// Only implemented templates have a file list. The shell supports all three hosts.
const templates = new Map([
  ['react', { label: 'React', files: Object.freeze(['icon.tsx', 'health.ts', 'App.tsx']) }],
  ['adapter', { label: 'DOM adapter' }],
  ['embedded', { label: 'Embedded page' }],
]);

// Keep prompt choices in sync with the set of templates ready to generate.
export function availableTemplates() {
  return [...templates].filter(([, template]) => template.files)
    .map(([hosting, template]) => ({ hosting, label: template.label }));
}

export function resolveConfig({ id, name, hosting = 'react', order = 40, identityColor = '#49E2CD', endpoint }) {
  const template = templates.get(hosting);
  if (!template) throw new Error('Unknown hosting model: ' + hosting);
  if (!template.files) throw new Error(template.label + ' template is not available yet.');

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

  if (endpoint !== undefined && (hosting !== 'react' || typeof endpoint !== 'string' ||
      !/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(endpoint))) {
    throw new Error('Enter an API path such as /items or /reports/daily, without a host or query.');
  }

  return {
    hosting,
    endpoint,
    files: template.files,
    identity: { id, name: name.trim(), order, identityColor },
  };
}
