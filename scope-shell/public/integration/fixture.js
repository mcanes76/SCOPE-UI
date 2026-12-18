import { connectScope } from '../scope-bridge.js';

const input = document.querySelector('input');
const button = document.querySelector('button');
const status = document.querySelector('[role=status]');
function start(api, saved) {
  input.value = typeof saved?.draft === 'string' ? saved.draft.slice(0, 128) : '';
  function checkpoint(busy = false) {
    input.disabled = busy;
    button.disabled = busy || !input.value;
    api?.setState({ draft: input.value }, busy, !!input.value);
  }
  input.oninput = () => checkpoint();
  button.onclick = async () => {
    checkpoint(true);
    const message = 'Discard this temporary draft?';
    if (api ? await api.confirm({ title: 'Discard', message }) : window.confirm(message)) {
      input.value = '';
      api?.logEvent('Fixture draft discarded');
    }
    checkpoint();
  };
  status.textContent = api ? 'Connected to SCOPE' : 'Independent session';
  api?.setStatus({ level: 'ready', summary: 'Demo connected' });
  checkpoint();
}

if (parent === window) start();
else connectScope({
  appId: document.documentElement.dataset.id,
  onConnect: start,
  onActiveChange(active) { document.body.inert = !active; },
  onDataChanged(names) { status.textContent = 'Refresh requested for ' + names.join(', '); },
});
