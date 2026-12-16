// Fails if code crosses the shell/application boundary.
//
// Rules:
//   src/examples follows the same boundaries as src/apps.
//   src/apps/<a>/**   may not import src/apps/<b>/** (another application)
//   src/apps/<a>/**   may import from src/shell only contracts.ts (types)
//   src/shell/**      may import from src/apps only registry.ts
//   src/shared/**     may not import src/shell or src/apps
//
// Run with `npm run check:boundaries` (also part of `npm run build`).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const importPattern = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*(?:\(\s*)?['"]([^'"]+)['"]/g;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : /\.(ts|tsx|js|jsx)$/.test(name) ? [path] : [];
  });
}

const rel = (p) => relative(src, p).split(sep).join('/');
const problems = [];

for (const file of walk(src)) {
  const from = rel(file);
  const text = readFileSync(file, 'utf8');
  for (const match of text.matchAll(importPattern)) {
    const spec = match[1] ?? match[2];
    if (!spec.startsWith('.')) continue;
    const to = rel(resolve(dirname(file), spec));
    const fromApp = from.match(/^(?:apps|examples)\/([^/]+)\//)?.[1];
    const toApp = to.match(/^(?:apps|examples)\/([^/]+)/)?.[1];

    if (fromApp && toApp && toApp !== fromApp && to !== 'apps/registry') {
      problems.push(`${from}: imports another application (${spec})`);
    }
    if (fromApp && to.startsWith('shell/') && to !== 'shell/contracts') {
      problems.push(`${from}: applications may only import shell/contracts (${spec})`);
    }
    if (from.startsWith('shell/') && (to.startsWith('apps/') || to.startsWith('examples/')) && to !== 'apps/registry') {
      problems.push(`${from}: the shell may only import apps/registry (${spec})`);
    }
    if (from.startsWith('shared/') && (to.startsWith('shell/') || to.startsWith('apps/') || to.startsWith('examples/'))) {
      problems.push(`${from}: shared code may not import the shell or applications (${spec})`);
    }
  }
}

if (problems.length) {
  console.error('Boundary check failed:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log('Boundary check passed.');
