// This page also runs directly, without a parent frame or a SCOPE connection.
export function start(api, saved, doc = document) {
  const run = doc.getElementById('run');
  const reset = doc.getElementById('reset');
  const total = doc.getElementById('count');
  const message = doc.getElementById('message');
  let count = Number.isSafeInteger(saved?.count) && saved.count >= 0 ? saved.count : 0;

  function update(busy = false) {
    total.textContent = String(count);
    run.disabled = busy;
    reset.disabled = busy || count === 0;
    api?.setState({ count }, busy);
  }

  function log(text) {
    message.textContent = text;
    api?.logEvent(text);
  }

  run.onclick = () => {
    count++;
    update();
    log('Sample action completed');
  };
  reset.onclick = async () => {
    update(true);
    try {
      const question = 'Clear the action count for this session?';
      const approved = api
        ? await api.confirm({ title: 'Reset count', message: question, confirmLabel: 'Reset' })
        : window.confirm(question);
      if (approved) {
        count = 0;
        log('Action count reset');
      }
    } finally {
      update();
    }
  };

  doc.getElementById('connection').textContent = api ? 'Connected to SCOPE' : 'Standalone session';
  api?.setStatus({ level: 'ready', summary: 'Workspace ready' });
  update();
}
