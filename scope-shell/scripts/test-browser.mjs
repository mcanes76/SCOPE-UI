// Optional local smoke test. Use a fresh Chromium profile and an in-memory
// deployment override. The harness never edits public/ or the mock records.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

const chrome = process.env.CHROME_BIN || (process.platform === 'win32'
  ? join(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe') : 'google-chrome');
const catalogs = await Promise.all(['all-fixtures', 'native-los'].map(async name =>
  JSON.parse(await readFile('examples/catalog/' + name + '.json', 'utf8'))));
let revision = 0;

async function exercise() {
  const result = document.querySelector('output');
  const shell = document.querySelector('iframe');
  const doc = () => shell.contentDocument;
  const button = label => [...doc().querySelectorAll('button')].find(el => el.textContent.trim() === label);
  const frame = id => doc().querySelector('[data-scope-frame="' + id + '"]');
  async function until(label, check) {
    result.textContent = 'Waiting for ' + label;
    for (let i = 0; i < 300; i++) {
      if (check()) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error(label + ' / ' + doc().body.innerText.slice(0, 600));
  }
  try {
    await until('BLOS bridge', () => frame('blos')?.contentDocument?.querySelector('input')?.disabled === false);
    const native = frame('native-los');
    const divider = doc().querySelector('[role=separator]');
    const width = divider.getAttribute('aria-valuenow');
    divider.focus();
    divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await until('keyboard resize', () => divider.getAttribute('aria-valuenow') !== width);
    const shortcut = key => shell.contentWindow.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, key }));
    shortcut('3');
    await until('focus mode', () => button('Exit focus'));
    shortcut('3');
    await until('workspace restored', () => button('Focus'));
    let popup;
    const openWindow = shell.contentWindow.open.bind(shell.contentWindow);
    shell.contentWindow.open = (...args) => (popup = openWindow(...args));
    await until('checkpoint', () => button('Pop out')?.disabled === false);
    const before = frame('blos').contentDocument.querySelector('input');
    before.value = 'handoff';
    before.dispatchEvent(new Event('input'));
    await new Promise(resolve => setTimeout(resolve, 100));
    button('Pop out').click();
    await until('detached editor', () => popup && !popup.closed && !frame('blos') &&
      popup.document.querySelector('[data-scope-frame="blos"]')?.contentDocument?.querySelector('input')?.value === 'handoff');
    const returnButton = () => [...popup.document.querySelectorAll('button')].find(el => el.textContent === 'Return to shell');
    await until('return enabled', () => returnButton()?.disabled === false);
    returnButton().click();
    await until('returned draft', () => popup.closed && frame('blos')?.contentDocument?.querySelector('input')?.value === 'handoff');
    const input = frame('blos').contentDocument.querySelector('input');
    function edit(text) {
      input.value = text;
      input.dispatchEvent(new Event('input'));
    }
    edit('unsaved');
    button('Applications').click();
    await until('settings dialog', () => doc().querySelector('dialog[open]'));
    if (!doc().querySelector('dialog').contains(doc().activeElement)) throw Error('Modal did not receive focus');
    doc().querySelector('[aria-label="Enable display"]').click();
    await until('disable preview', () => doc().querySelector('.manager-diff')?.textContent.includes('Disable'));
    button('Discard draft').click();
    await until('cancel', () => doc().querySelector('[aria-label="Enable display"]').checked);
    button('Close').click();
    await fetch('/next-test-revision');
    shell.contentWindow.dispatchEvent(new Event('focus'));
    await until('review', () => button('Review applications'));
    button('Review applications').click();
    await until('activation', () => button('Activate deployed changes'));
    shell.contentWindow.confirm = () => true;
    button('Activate deployed changes').click();
    await until('draft protection', () => doc().body.textContent.includes('Finish edits'));
    if (input.value !== 'unsaved') throw Error('Draft lost');
    button('Close').click();
    edit('');
    await new Promise(resolve => setTimeout(resolve, 100));
    button('Review applications').click();
    await until('second activation', () => button('Activate deployed changes'));
    button('Activate deployed changes').click();
    await until('bundled BLOS', () => !frame('blos') && !frame('display') && !frame('calibration') && !doc().querySelector('dialog[open]'));
    if (!native || native !== frame('native-los')) throw Error('Unrelated frame remounted');
    shell.src = '/standalone.html?app=native-los';
    await until('standalone', () => doc().title.includes('Native-LOS') && frame('native-los')?.contentDocument?.querySelector('input')?.disabled === false);
    result.textContent = 'PASS';
  } catch (error) { result.textContent = String(error); }
}

// A developer's local live environment must never redirect smoke-test traffic.
Object.assign(process.env, { VITE_API_MODE: 'mock', VITE_API_BASE_URL: '/api', VITE_SCOPE_LIVE_SERVICES: '' });
const server = await createServer({
  mode: 'development', envDir: false, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null },
  plugins: [{
    name: 'browser-smoke', enforce: 'pre',
    configureServer(vite) {
      vite.middlewares.use((req, res, next) => {
        if (req.method !== 'GET') { res.writeHead(405).end(); return; }
        if (req.url === '/next-test-revision') { revision = 1; res.end(); return; }
        if (req.url === '/scope-apps.json') { res.end(JSON.stringify(catalogs[revision])); return; }
        if (req.url !== '/check.html') return next();
        res.setHeader('Content-Type', 'text/html');
        res.end('<!doctype html><output>Loading</output><iframe width="1350" height="850" src="/apps/blos"></iframe><script>(' + exercise + ')()</script>');
      });
    },
  }],
});
const profile = await mkdtemp(join(tmpdir(), 'scope-chrome-'));
try {
  await server.listen();
  const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/check.html';
  const { stdout } = await promisify(execFile)(chrome, [
    '--headless', '--disable-popup-blocking', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--user-data-dir=' + profile, '--virtual-time-budget=40000', '--dump-dom', url,
  ], { timeout: 60000, windowsHide: true });
  const result = stdout.match(/<output>([\s\S]*?)<\/output>/)?.[1];
  assert.equal(result, 'PASS');
  console.log('Browser smoke passed: frames, keyboard resize, managed return, manager preview/cancel, dirty block, restore, standalone.');
} finally {
  await server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
