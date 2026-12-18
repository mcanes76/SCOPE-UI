import { createInterface } from 'node:readline';
import { availableTemplates, resolveConfig } from '../src/templates/common/config.mjs';

function yesNo(value) {
  if (/^y(es)?$/i.test(value)) return true;
  if (/^no?$/i.test(value)) return false;
  throw new Error('Enter yes or no.');
}

export async function promptApp(checkId, input = process.stdin, output = process.stdout) {
  const terminal = createInterface({ input, output, crlfDelay: Infinity });
  // Consume one line at a time, including when multiple answers arrive together.
  const lines = terminal[Symbol.asyncIterator]();
  const cancel = new Error('Application creation cancelled.');
  let interrupted = false;
  terminal.on('SIGINT', () => {
    interrupted = true;
    terminal.close();
  });

  async function ask(label, fallback, parse) {
    for (;;) {
      output.write(label + (fallback === undefined ? '' : ' [' + fallback + ']') + ': ');
      const { value, done } = await lines.next();
      if (done || interrupted) throw cancel;
      const answer = value.trim();
      if (answer === '/cancel') throw cancel;
      try {
        return parse(answer || fallback || '');
      } catch (error) {
        output.write(error.message + '\n');
      }
    }
  }

  try {
    output.write('\nCreate a bundled SCOPE application\nFor deployment-only URLs use Applications in SCOPE or create:app -- --help for --catalog.\nPress Enter for a default or type /cancel to stop.\n\n');
    const name = await ask('Application name', undefined, value => {
      if (!value) throw new Error('Enter a display name.');
      return value;
    });
    const suggested = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const id = await ask('Application ID', suggested || undefined, value => {
      resolveConfig({ id: value });
      checkId(value);
      return value;
    });

    const choices = availableTemplates();
    output.write('\n' + choices.map(({ label }, i) => '  ' + (i + 1) + '. ' + label).join('\n') + '\n');
    const { hosting, label, supportsRest } = await ask('Hosting model', '1', value => {
      const choice = choices.find((item, i) => String(i + 1) === value || item.hosting === value.toLowerCase() ||
        item.label.toLowerCase() === value.toLowerCase());
      if (!choice) throw new Error('Choose a listed hosting model.');
      return choice;
    });

    const options = { id, name, hosting };
    if (supportsRest) {
      options.endpoint = await ask('REST list path (e.g. /items) or none', 'none', value =>
        value.toLowerCase() === 'none' ? undefined : resolveConfig({ ...options, endpoint: value }).endpoint);
    }
    if (hosting === 'embedded') {
      const existing = await ask('Page (new/existing)', 'new', value => {
        if (value.toLowerCase() === 'new') return false;
        if (value.toLowerCase() === 'existing') return true;
        throw new Error('Enter new or existing.');
      });
      if (existing) {
        options.url = await ask('Trusted page URL or deployment path', undefined, url =>
          resolveConfig({ ...options, url }).page.url);
        options.bridge = await ask('Does the page implement the SCOPE bridge? (yes/no)', 'no', yesNo);
      }
    }
    const { identity: defaults, page } = resolveConfig(options);
    options.identityColor = await ask('Application color', defaults.identityColor, identityColor =>
      resolveConfig({ ...options, identityColor }).identity.identityColor);
    options.order = await ask('Navigation order', String(defaults.order), value => {
      if (!/^-?\d+$/.test(value)) throw new Error('Enter a whole number.');
      return resolveConfig({ ...options, order: Number(value) }).identity.order;
    });

    output.write('\n' + name + ' (' + label + ')\n  Folder: src/apps/' + id +
      (page ? '\n  Page: ' + page.url + '\n  Bridge: ' + (page.bridge ? 'enabled' : 'disabled') : '') +
      (supportsRest ? '\n  Data: ' + (options.endpoint ? 'GET ' + options.endpoint : 'Local only') : '') +
      '\n  Color: ' + options.identityColor + '\n  Order: ' + options.order + '\n\n');
    const confirmed = await ask('Create application? (yes/no)', 'no', yesNo);
    return confirmed ? options : null;
  } catch (error) {
    if (error === cancel) return null;
    throw error;
  } finally {
    terminal.close();
  }
}
