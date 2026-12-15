import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createElement as h } from 'react';
import { renderToStaticMarkup as render } from 'react-dom/server';
import { createServer } from 'vite';
import { nextIndex } from '../src/shared/ui/navigation.ts';

// Transform the app's TSX with the existing toolchain, without opening a port.
const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { Button, DataTable, Dialog, QueryGate, Tabs, TabPanel, useTabs } = await vite.ssrLoadModule('/src/shared/ui/index.tsx');

test('navigation wraps, respects orientation and leaves unrelated keys alone', () => {
  assert.equal(nextIndex('ArrowLeft', 0, 4, 'horizontal'), 3);
  assert.equal(nextIndex('ArrowRight', 3, 4, 'horizontal'), 0);
  assert.equal(nextIndex('ArrowUp', 0, 3, 'vertical'), 2);
  assert.equal(nextIndex('ArrowDown', 2, 3, 'vertical'), 0);
  assert.equal(nextIndex('Home', 2, 3, 'vertical'), 0);
  assert.equal(nextIndex('End', 0, 3, 'horizontal'), 2);
  assert.equal(nextIndex('ArrowDown', 0, 3, 'horizontal'), null);
  assert.equal(nextIndex('End', 0, 0, 'vertical'), null);
  assert.equal(nextIndex('Tab', 0, 3, 'vertical'), null);
});

test('tabsets have independent IDs, linked panels and a single active tab each', () => {
  const items = [{ id: 'one', label: 'One' }, { id: 'two', label: 'Two' }];
  function Example() {
    const state = useTabs('two');
    return h('section', null, h(Tabs, { ...state, items, label: 'Views', onChange() {} }),
      ...items.map(({ id }) => h(TabPanel, { ...state, name: id, className: 'scroll', key: id }, id)));
  }
  const markup = render(h('main', null, h(Example), h(Example)));
  const targets = [...markup.matchAll(/aria-controls="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(targets).size, 4);
  for (const id of targets) {
    const tab = id.replace('-panel-', '-tab-');
    assert.ok(markup.includes(`id="${id}" aria-labelledby="${tab}"`));
  }
  assert.equal(markup.match(/aria-selected="true" tabindex="0"/gi)?.length, 2);
  assert.equal(markup.match(/aria-selected="false" tabindex="-1"/gi)?.length, 2);
  assert.equal(markup.match(/hidden=""/g)?.length, 2);
});

test('ordinary buttons never submit and explicit submit controls still work', () => {
  assert.match(render(h(Button, { small: true }, 'Cancel')), /type="button" class="btn small"/);
  assert.match(render(h(Button, { type: 'submit', disabled: true }, 'Save')), /type="submit".*disabled/);
});

test('empty tables expose a caption, scoped headers and one full-width message', () => {
  const html = render(h(DataTable, { label: 'Inventory', columns: ['Node', 'Status'], empty: 'No nodes' }, []));
  assert.match(html, /<caption class="sr">Inventory<\/caption>/);
  assert.equal(html.match(/scope="col"/g)?.length, 2);
  assert.match(html, /colspan="2".*No nodes/i);
});

test('loading, failure and successful query states have distinct content', () => {
  assert.match(render(h(QueryGate, { loading: true })), /role="status"/);
  const failure = render(h(QueryGate, { error: Error('Offline'), onRetry() {} }));
  assert.match(failure, /role="alert".*Offline.*Retry/);
  assert.equal(render(h(QueryGate, { loading: false }, 'Loaded')), 'Loaded');
});

test('the dialog references its title and description', () => {
  const html = render(h(Dialog, { title: 'Confirm', message: 'Continue?', onCancel() {} }));
  for (const attr of ['aria-labelledby', 'aria-describedby']) {
    const id = html.split(attr + '="')[1].split('"')[0];
    assert.ok(html.includes('id="' + id + '"'));
  }
});
