import { useLayoutEffect, useRef, useState } from 'react';
import { defaultApps, deploymentPolicy, readCatalog, resolveCatalog, type Entry, type InventoryItem, type Resolution } from '../apps/registry';
import { resourceNames } from '../api/dataChanges';
import { appProfile, systemProfile, sourceLabel } from '../api/profiles';
import { Button, StatusTag } from '../shared/ui';
import { useShellState } from './ShellContext';
import { changes, editEntry, exportCatalog } from './catalogChanges';
import type { Registration } from './useRegisteredApps';

interface Props {
  registration: Registration;
  blockers(ids: string[]): string[];
  activate(): void;
  close(): void;
}

function describe(item: InventoryItem) {
  const app = item.app;
  const profile = appProfile(app.id);
  return app.hosting === 'embedded'
    ? (item.page?.provenance ?? 'App-managed') + ' (declared only)'
    : profile.mode + ' ' + profile.base;
}

function Diff({ before, after }: { before: Resolution; after: Resolution }) {
  const list = changes(before, after);
  return list.length ? <ul className="manager-diff">{list.map(change =>
    <li key={change.id}><strong>{change.id}</strong> {change.actions.join(', ')}
      {change.disruptive && ' / review required'}
      {change.resources.length > 0 && ' / ' + change.resources.join(', ')}</li>)}</ul>
    : <p>No effective changes.</p>;
}

function Editor({ item, save, cancel }: {
  item?: InventoryItem;
  save(entry: Entry): void;
  cancel(): void;
}) {
  const page = item?.page;
  const [bridge, setBridge] = useState(page?.bridge ?? false);
  return <form className="manager-editor" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? '').trim();
    save({
      hosting: 'embedded', id: field('id'), name: field('name'), identityColor: field('color'),
      url: field('url'), order: Number(field('order')), enabled: data.has('enabled'), bridge,
      resources: bridge ? resourceNames.filter(name => data.has(name)) : [],
      ...(field('version') ? { version: field('version') } : {}),
      ...(field('provenance') ? { provenance: field('provenance') } : {}),
    });
  }}>
    <h3>{item ? 'Embedded implementation for ' + item.app.id : 'Add embedded application'}</h3>
    <label>Stable ID<input required name="id" readOnly={!!item} defaultValue={item?.app.id} placeholder="native-los" /></label>
    <label>Name<input required name="name" defaultValue={item?.app.name} /></label>
    <label>Trusted URL or path<input required name="url" defaultValue={page?.url} placeholder="applications/native-los/index.html" /></label>
    <label>Implementation version<input name="version" defaultValue={page?.version} /></label>
    <label>Color<input required name="color" defaultValue={item?.app.identityColor ?? '#49E2CD'} /></label>
    <label>Order<input type="number" required name="order" defaultValue={item?.order ?? 40} /></label>
    <label>Backend label<input name="provenance" defaultValue={page?.provenance} placeholder="Metadata only" /></label>
    <label><input type="checkbox" name="enabled" defaultChecked={item?.enabled ?? true} /> Enabled</label>
    <fieldset><legend>Capabilities</legend>
      <label><input type="checkbox" checked={bridge} onChange={e => setBridge(e.target.checked)} /> SCOPE bridge</label>
      {bridge ? resourceNames.map(name => <label key={name}><input name={name} type="checkbox"
        defaultChecked={page?.resources.includes(name)} /> {name}</label>) :
        <span>Unverified health. No shell confirmations, data notifications or managed pop-out.</span>}
    </fieldset>
    <div className="actions"><Button type="submit" variant="primary">Validate and stage</Button><Button onClick={cancel}>Cancel</Button></div>
  </form>;
}

export function ApplicationManager({ registration, blockers, activate, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { current, pending, error } = registration;
  const deployed = pending ?? current;
  const [base, setBase] = useState(deployed);
  const [draft, setDraft] = useState(base);
  const [editor, setEditor] = useState<string>();
  const importSequence = useRef(0);
  const [notice, setNotice] = useState('');
  const { statuses } = useShellState();
  const stale = base.revision !== deployed.revision;
  const policy = deploymentPolicy();
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  function stage(raw: unknown) {
    importSequence.current++;
    try {
      setDraft(resolveCatalog(raw, defaultApps, policy));
      setEditor(undefined);
      setNotice('');
    } catch (e) { setNotice((e as Error).message); }
  }
  function modify(id: string, entry?: Entry) {
    stage(editEntry(draft.catalog, id, entry));
  }
  function reset() {
    importSequence.current++;
    setBase(deployed);
    setDraft(deployed);
    setEditor(undefined);
    setNotice('');
  }
  const editing = editor !== undefined || draft.revision !== base.revision;
  function dismiss() {
    if (!editing || window.confirm('Close and discard your catalog draft?')) close();
  }
  function download() {
    const impact = changes(base, draft).filter(change => change.disruptive).map(change => change.id);
    if (impact.length && !window.confirm('Export disruptive changes for ' + impact.join(', ') + '? Save work and return pop-outs before installation.')) return;
    const href = URL.createObjectURL(new Blob([exportCatalog(draft)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = href;
    link.download = 'scope-apps.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    setNotice('Download requested. Nothing was deployed.');
  }
  return <dialog ref={dialog} className="app-manager" aria-labelledby="manager-title" onCancel={event => { event.preventDefault(); dismiss(); }}>
    <header><div><div className="eyebrow">Settings / {sourceLabel}</div><h2 id="manager-title">Application Manager</h2></div>
      <Button onClick={dismiss}>Close</Button></header>
    <div className="manager-body">
      <p>Deployment is read-only. Stage a draft here and export it for an authorized engineer. Never enter secrets.
        System status uses {systemProfile.mode} {systemProfile.base}. Approved frames: same origin{policy.origins.length ? ', ' + policy.origins.join(', ') : ''}.</p>
      {error && <p role="alert" className="error-text">{error} Keeping the last valid catalog or bundled defaults.</p>}
      {pending && <section className="card"><h3>Deployed changes awaiting activation</h3>
        <Diff before={current} after={pending} />
        {notice && <p role="alert">{notice}</p>}
        <p>Save all drafts and return affected pop-outs. Activation restarts affected views and clears their local state. No shell reload.</p>
        {editing && <p>Finish exporting or discard your draft before activating.</p>}
        <Button disabled={editing} onClick={() => {
          const blocked = blockers(registration.affected);
          if (blocked.length) return setNotice('Finish edits or return pop-outs for ' + blocked.join(', '));
          if (window.confirm('Activate the deployed catalog and discard local state for ' + registration.affected.join(', ') + '?')) {
            activate();
            close();
          }
        }}>Activate deployed changes</Button>
      </section>}
      {stale && <p role="alert">The deployed catalog changed. Discard the stale draft before exporting.</p>}
      <h3>Catalog draft and current health</h3>
      <div className="table-wrap" role="region" aria-label="Applications" tabIndex={0}><table>
        <thead><tr>{['Application', 'Host and source', 'Capability and backend', 'Running health', 'Enabled', 'Order', 'Stage changes'].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{draft.inventory.map(item => {
          const { app, page, enabled, order } = item;
          const entry = draft.catalog.apps.find(e => e.id === app.id) ?? { id: app.id };
          const status = statuses[app.id];
          const active = current.apps.find(a => a.id === app.id);
          return <tr key={app.id}>
            <th scope="row">{app.name}<br /><code>{app.id}</code></th>
            <td>{app.hosting ?? 'react'} / {page ? item.bundled ? 'Replacement' : 'Configured' : 'Bundled'}
              {app.hosting === 'embedded' && <div>{app.url}</div>}{page?.version && <div>Version {page.version}</div>}</td>
            <td>{app.hosting === 'embedded' ? app.bridge === false ? 'No bridge / unverified / no transfer' : 'Bridge expected' : 'Native contract'}
              <div>{describe(item)}</div>{page?.resources.join(', ')}</td>
            <td>{!active ? 'Inactive' : <>{active !== app && active.implementation !== app.implementation && <div>Previous implementation</div>}
              {active.hosting === 'embedded' && active.bridge === false ? 'Unverified' :
                status ? <StatusTag level={status.level} /> : 'Initializing'}</>}</td>
            <td><input aria-label={'Enable ' + app.id} type="checkbox" checked={enabled}
              onChange={() => modify(app.id, { ...entry, enabled: !enabled })} /></td>
            <td><input aria-label={'Order ' + app.id} type="number" value={order}
              onChange={e => modify(app.id, { ...entry, order: e.target.valueAsNumber })} /></td>
            <td><Button small onClick={() => setEditor(app.id)}>{page ? 'Edit' : 'Replace'}</Button>
              {page && <Button small onClick={() => modify(app.id, item.bundled ? { id: app.id, enabled, order } : undefined)}>
                {item.bundled ? 'Restore bundled' : 'Remove'}</Button>}</td>
          </tr>;
        })}</tbody>
      </table></div>
      <div className="actions"><Button onClick={() => setEditor('')}>Add embedded app</Button>
        <label>Import JSON <input type="file" accept=".json,application/json" onChange={async event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          const sequence = ++importSequence.current;
          try {
            const text = await file.text();
            if (sequence === importSequence.current) stage(readCatalog(text));
          } catch (e) {
            if (sequence === importSequence.current) setNotice((e as Error).message);
          }
        }} /></label></div>
      {editor !== undefined && <Editor key={editor} item={draft.inventory.find(i => i.app.id === editor)}
        cancel={() => setEditor(undefined)} save={entry => {
          if (!editor && draft.inventory.some(i => i.app.id === entry.id)) return setNotice('ID already exists. Use Replace.');
          modify(entry.id, entry);
        }} />}
      {notice && !pending && <p role="alert">{notice}</p>}
      <h3>Export preview</h3>
      <Diff before={base} after={draft} />
      <p>After installation, refocus SCOPE. New registrations and ordering refresh automatically. Disruptive changes need activation. Reopen standalone windows. No rebuild for approved URLs.</p>
      <details><summary>Validated JSON</summary><pre>{exportCatalog(draft)}</pre></details>
      <div className="actions end"><Button onClick={reset}>Discard draft</Button>
        <Button variant="primary" disabled={stale || editor !== undefined} onClick={download}>Export JSON</Button></div>
    </div>
  </dialog>;
}
