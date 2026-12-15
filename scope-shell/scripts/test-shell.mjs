import test from 'node:test';
import assert from 'node:assert/strict';
import { inventory, connectionLabel, initializing, reconnecting } from '../src/shell/health.ts';
import { filterEvents, initialShellState, reducer } from '../src/shell/activity.ts';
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

const start = new Date('2026-01-01T16:00:00Z');
const later = new Date('2026-01-01T16:00:01Z');
const report = (state, status, time = start) => reducer(state, { type: 'status', name: 'Display', appId: 'display', status, time });

test('health changes have timestamps and repeated reports do not add events', () => {
  const warning = { level: 'warning', summary: 'Two nodes need attention' };
  const state = report(initialShellState(start), warning);
  assert.equal(state.events.at(-1).severity, 'warning');
  assert.equal(report(state, { ...warning }, later), state);
  assert.equal(state.changedAt.display, start);
  const refreshed = report(state, { ...warning, dataUpdatedAt: later.getTime() }, later);
  assert.equal(refreshed.statuses.display.dataUpdatedAt, later.getTime());
  assert.equal(refreshed.changedAt.display, start);
  assert.equal(refreshed.events.length, 2);
  const changed = report(state, { ...warning, details: { selected: 'B' } }, later);
  assert.equal(changed.changedAt.display, later);
  assert.equal(changed.events.length, 2);
  const disabled = reducer(changed, { type: 'unregister', appId: 'display' });
  assert.equal(disabled.changedAt.display, undefined);
  assert.equal(disabled.statuses.display, undefined);
  assert.deepEqual(disabled.events, changed.events);
});

test('a crash, retry and recovery produce one error and a ready event', () => {
  const failure = { level: 'unavailable', summary: 'Application stopped working' };
  const crashed = report(report(initialShellState(start), ready), failure);
  const retried = report(report(crashed, failure), initializing);
  const recovered = report(retried, ready, later);
  assert.deepEqual(recovered.events.map(e => e.severity), ['info', 'error', 'info']);
  assert.equal(recovered.events[1].text, 'Display: Application stopped working');
  assert.equal(recovered.events[2].text, 'Display is ready.');
});

test('filters combine severity, source and case-insensitive search across event details', () => {
  const state = report(initialShellState(start), { level: 'warning', summary: 'Missing connection' });
  assert.deepEqual(filterEvents(state.events, 'warning', 'display', '  CONNECTION '), [state.events[1]]);
  assert.deepEqual(filterEvents(state.events, 'error', 'display', ''), []);
  assert.deepEqual(filterEvents(state.events, '', 'shell', ''), [state.events[0]]);
  assert.deepEqual(filterEvents(state.events, '', '', '').map(e => e.id), [2, 1]);
  assert.equal(state.events[0].id, 1);
});

test('confirmed clear preserves other sources and events arriving during confirmation', () => {
  const state = report(initialShellState(start), { level: 'warning', summary: 'Offline' });
  const ids = new Set(filterEvents(state.events, '', 'display', '').map(e => e.id));
  const updated = report(state, ready, later);
  const cleared = reducer(updated, { type: 'clear', ids });
  assert.deepEqual(cleared.events.map(e => e.id), [1, 3]);
  assert.equal(cleared.statuses.display.level, 'ready');
  assert.equal(cleared.changedAt.display, later);
});

test('the session keeps 50 entries and never reuses IDs after a clear', () => {
  let state = initialShellState(start);
  const event = { type: 'event', event: { time: start, text: 'Example', severity: 'info' } };
  for (let i = 0; i < 55; i++) state = reducer(state, event);
  assert.equal(state.events.length, 50);
  assert.equal(state.events[0].id, 7);
  state = reducer(state, { type: 'clear', ids: new Set(state.events.map(e => e.id)) });
  assert.deepEqual(state.events, []);
  assert.equal(reducer(state, event).events[0].id, 57);
});

test('globe slider covers the full range with consistent proportional steps', async () => {
  const { zoomAt, zoomPercent, MIN_ZOOM, MAX_ZOOM } = await import('../src/apps/display/globe/zoom.ts');
  assert.equal(zoomAt(0), MIN_ZOOM);
  assert.equal(zoomAt(100), MAX_ZOOM);
  for (const value of [1, 8, 30, 72, 140, 320]) {
    assert.ok(Math.abs(zoomAt(zoomPercent(value)) - value) < 1e-9);
  }
  assert.ok(Math.abs(zoomAt(20) / zoomAt(10) - zoomAt(90) / zoomAt(80)) < 1e-9);
});

test('regional overview adjusts to aspect ratio and handles empty and coincident markers', async () => {
  const { regionalOverview } = await import('../src/apps/display/globe/zoom.ts');
  const fallback = { lat: 0, lon: 0, zoom: 1 };
  const nodes = [{ lat: 27, lon: -83 }, { lat: 29, lon: -81 }];
  const fit = (points, w, h) => regionalOverview(points, w, h, fallback);
  assert.equal(fit([], 800, 600), fallback);
  assert.equal(fit(nodes, 0, 0), fallback);
  assert.equal(fit([nodes[0], nodes[0]], 800, 600).zoom, 72);
  const wide = fit(nodes, 1200, 500);
  assert.equal(wide.lat, 28);
  assert.equal(wide.lon, -82);
  assert.ok(wide.zoom < fit(nodes, 800, 600).zoom);
  const across = fit([{ lat: 0, lon: 179 }, { lat: 0, lon: -179 }], 800, 600);
  assert.equal(Math.abs(across.lon), 180);
  assert.ok(across.zoom > 50);
});
