// @ts-check
/**
 * @param {HTMLElement} panel
 * @param {import('../../shell/contracts').AdapterContext} context
 */
export function startHealth(panel, context) {
  panel.setAttribute('role', 'status');
  panel.textContent = 'Local workspace';
  context.setStatus({ level: 'ready', summary: panel.textContent });
  return {};
}
