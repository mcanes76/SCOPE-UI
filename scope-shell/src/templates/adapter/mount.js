// @ts-check
import { startHealth } from './health.js';

/** @param {unknown} saved */
function restoreCount(saved) {
  if (!saved || typeof saved !== 'object' || !('count' in saved)) return 0;
  const count = saved.count;
  return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : 0;
}

/** @type {import('../../shell/contracts').MountAdapter} */
const mount = (root, context) => {
  const doc = root.ownerDocument;
  const { signal } = context;
  let count = restoreCount(context.initialState);

  const workspace = doc.createElement('div');
  workspace.className = 'tab-panel scroll';
  const body = doc.createElement('div');
  body.className = 'app-body';
  const health = doc.createElement('div');
  health.className = 'summary';
  const actions = doc.createElement('section');
  actions.className = 'summary';
  actions.setAttribute('aria-label', 'Sample action');
  const total = doc.createElement('strong');
  total.setAttribute('aria-live', 'polite');
  const run = doc.createElement('button');
  run.type = 'button';
  run.className = 'btn primary';
  run.textContent = 'Run sample action';
  const reset = doc.createElement('button');
  reset.type = 'button';
  reset.className = 'btn';
  reset.textContent = 'Reset';
  actions.append(total, run, reset);
  body.append(health, actions);
  workspace.append(body);
  root.append(workspace);

  function update(busy = false) {
    total.textContent = 'Actions completed: ' + count;
    run.disabled = busy;
    reset.disabled = busy || count === 0;
    context.setState({ count }, busy);
  }

  run.addEventListener('click', () => {
    count++;
    update();
    context.logEvent('Sample action completed');
  }, { signal });

  reset.addEventListener('click', async () => {
    update(true);
    try {
      const approved = await context.confirm({
        title: 'Reset count', message: 'Clear the action count for this session?', confirmLabel: 'Reset',
      });
      if (approved && !signal.aborted) {
        count = 0;
        context.logEvent('Action count reset');
      }
    } finally {
      if (!signal.aborted) update();
    }
  }, { signal });

  update();
  return {
    ...startHealth(health, context),
    // The host aborts signal before disposal, releasing listeners and requests.
    dispose() { workspace.remove(); },
  };
};

export default mount;
