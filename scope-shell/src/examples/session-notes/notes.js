export function start(api, state, doc = document) {
  const draft = doc.querySelector('textarea');
  const clear = doc.querySelector('button');
  const counter = doc.querySelector('output');
  draft.value = typeof state?.draft === 'string' ? state.draft.slice(0, 4000) : '';
  draft.disabled = false;
  function update(busy = false) {
    counter.textContent = draft.value.length + ' / 4000';
    clear.disabled = busy || !draft.value;
    draft.readOnly = busy;
    api?.setState({ draft: draft.value }, busy, !!draft.value);
  }
  draft.oninput = () => update();
  clear.onclick = async () => {
    update(true);
    const message = 'Discard the entire draft?';
    const confirmed = api ? await api.confirm({ title: 'Clear notes', message, confirmLabel: 'Clear' })
      : window.confirm(message);
    if (confirmed) {
      draft.value = '';
      api?.logEvent('Draft cleared');
    }
    update();
    draft.focus();
  };
  api?.setStatus({ level: 'ready', summary: 'Editor ready' });
  update();
}
