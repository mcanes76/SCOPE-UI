import test from 'node:test';
import assert from 'node:assert/strict';
import { inventory, connectionLabel, initializing, reconnecting } from '../src/shell/health.ts';
import { defaults, fitWorkspace, preset, restoreWorkspace } from '../src/shell/workspace.ts';

const apps = [{ id: 'a' }, { id: 'b' }];
const ready = { level: 'ready', summary: 'Healthy' };

test('only enabled applications that have reported ready count as ready', () => {
  assert.equal(inventory([], {}).summary, 'No applications enabled');
  const partial = inventory(apps, { a: ready, disabled: ready });
  assert.equal(partial.counts.ready, 1);
  assert.equal(partial.summary, '1 initializing');
  assert.equal(inventory(apps, { a: ready, b: ready }).summary, 'All applications ready');
});

test('crash, retry and reconnect each displace a previous healthy report', () => {
  const statuses = { a: ready, b: reconnecting };
  assert.equal(inventory(apps, statuses).level, 'reconnecting');
  statuses.a = { level: 'unavailable', summary: 'Application stopped working' };
  assert.equal(inventory(apps, statuses).level, 'unavailable');
  assert.equal(inventory(apps, statuses).summary, '1 needs attention / 1 reconnecting');
  statuses.a = initializing;
  statuses.b = ready;
  assert.equal(inventory(apps, statuses).level, 'initializing');
  statuses.a = ready;
  assert.equal(inventory(apps, statuses).counts.ready, 2);
});

test('connection check distinguishes pending, failed and disconnected', () => {
  assert.match(connectionLabel(true, false), /Checking/);
  assert.equal(connectionLabel(false, true, true), 'API unreachable');
  assert.equal(connectionLabel(false, false, false), 'No system connection');
  assert.equal(connectionLabel(false, false, true), 'System connected');
});

test('workspace restores legacy preferences and clamps corrupt widths', () => {
  assert.deepEqual(restoreWorkspace(null), defaults);
  assert.deepEqual(restoreWorkspace({ nav: { open: false, width: null } }).nav, { open: false, width: 225 });
  assert.deepEqual(restoreWorkspace({ nav: { width: 999 }, status: { width: -4 } }),
    { ...defaults, nav: { open: true, width: 420 } });
});

test('compact and focus retain independent pane widths and open preferences', () => {
  const state = restoreWorkspace({ nav: { width: 400 }, status: { width: 350 } });
  const compact = preset(state, 'compact');
  assert.equal(compact.nav.open || compact.status.open, false);
  assert.deepEqual(preset(compact, 'focus'), { ...compact, focus: true });
  assert.deepEqual(preset(compact, 'standard'), state);
  assert.equal(defaults.nav.width, 225);
});

test('narrow windows temporarily collapse panes without mutating the saved layout', () => {
  const state = restoreWorkspace({ nav: { width: 420 }, status: { width: 480 } });
  for (let viewport = 664; viewport <= 1800; viewport++) {
    const { nav, status } = fitWorkspace(state, viewport);
    assert.ok(viewport - nav.width - status.width >= 560);
    for (const pane of [nav, status]) if (pane.open) assert.ok(pane.width <= pane.max);
  }
  assert.equal(fitWorkspace(state, 800).nav.open, false);
  assert.equal(fitWorkspace(state, 900).status.open, false);
  assert.equal(fitWorkspace(state, 1600).status.width, 480);
  assert.equal(fitWorkspace(state, 1600).nav.width, 420);
});
