import { mkdir, readFile, rmdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { resolveConfig } from './config.mjs';

const templatesRoot = join(import.meta.dirname, '..');

function renderManifest(source, identity) {
  // Replace exactly one marked block. Keep the original manifest valid TypeScript
  // so the template itself participates in the shell's type checks.
  const block = /^  \/\/ <app-identity>\r?\n[\s\S]*?^  \/\/ <\/app-identity>\r?$/gm;
  if (source.match(block)?.length !== 1) throw new Error('Expected one app-identity block in manifest.ts.');
  const fields = Object.entries(identity).map(([key, value]) => '  ' + key + ': ' + JSON.stringify(value) + ',');
  return source.replace(block, () => fields.join(source.includes('\r\n') ? '\r\n' : '\n'));
}

async function renderPage(source, { name, id }) {
  const title = name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const html = await readFile(join(source, 'index.html'), 'utf8');
  const files = [];
  for (const file of ['app.css', 'app.js', 'main.js']) {
    files.push([file, await readFile(join(source, file))]);
  }
  files.push(['index.html', html.replace(/{{(id|name)}}/g, (_, key) => key === 'id' ? id : title)]);
  return files;
}

export async function generateApp(options, isRegistered) {
  const { hosting, files, identity, endpoint, rest, page } = resolveConfig(options);
  const { id } = identity;
  if (isRegistered(id)) throw new Error('Application ID already registered: ' + id);

  const source = join(templatesRoot, hosting);
  const target = join(templatesRoot, '..', 'apps', id);
  const output = [];
  for (const file of files) {
    if (endpoint && file === rest.file) {
      const service = await readFile(join(source, rest.source), 'utf8');
      const marker = "const endpoint = '/items';";
      if (!service.includes(marker)) throw new Error('Missing REST endpoint in the service template.');
      output.push([file, service.replace(marker, 'const endpoint = ' + JSON.stringify(endpoint) + ';')]);
    } else {
      output.push([file, await readFile(join(source, file))]);
    }
  }
  const manifest = await readFile(join(source, 'manifest.ts'), 'utf8');
  const fields = page ? { ...identity, url: page.url, bridge: page.bridge } : identity;
  output.push(['manifest.ts', renderManifest(manifest, fields)]);
  const assets = page?.create ? await renderPage(source, identity) : null;

  // Reserve a new folder only after all inputs are ready. Publish the manifest last.
  await mkdir(target);
  if (assets) {
    const directory = join(templatesRoot, '../../public/applications', id);
    try {
      await mkdir(dirname(directory), { recursive: true });
      await mkdir(directory);
    } catch (error) {
      // A pre-existing public page must leave both destinations untouched.
      await rmdir(target);
      throw error;
    }
    for (const [file, content] of assets) {
      await writeFile(join(directory, file), content, { flag: 'wx' });
    }
  }
  for (const [file, content] of output) {
    const path = join(target, file);
    if (dirname(path) !== target) await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, { flag: 'wx' });
  }
  return page;
}
