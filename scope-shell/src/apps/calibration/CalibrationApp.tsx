import { useEffect, useState } from 'react';
import { errorMessage } from '../../api/errors';
import type { ScopeAppProps } from '../../shell/contracts';
import { useAppView } from '../../shared/appView';
import { QueryGate, StatusTag } from '../../shared/ui';
import { alignmentLevel, alignmentWord, AXES, useApplyAlignment, useReadSensor, useRestoreDefaults, useSensors, validateAlignment, type Axis, type Sensor } from './api';
import './calibration.css';

interface Draft {
  values: Record<Axis, string>;
  baseRevision: number;
  error: string;
}

interface CalibrationView {
  sensorId: string | null;
  drafts: Record<string, Draft>;
}

const toDraft = (sensor: Sensor): Draft => ({
  values: Object.fromEntries(AXES.map((a) => [a, String(sensor.values[a])])) as Record<Axis, string>,
  baseRevision: sensor.revision,
  error: '',
});

export default function CalibrationApp({ shell, viewTransfer }: ScopeAppProps) {
  const initial = viewTransfer?.initialState as CalibrationView | undefined;
  const sensors = useSensors();
  const read = useReadSensor();
  const apply = useApplyAlignment();
  const restore = useRestoreDefaults();

  const [sensorId, setSensorId] = useState<string | null>(initial?.sensorId ?? null);
  // Drafts are kept per sensor, so switching sensors does not lose edits.
  const [drafts, setDrafts] = useState<Record<string, Draft>>(initial?.drafts ?? {});
  const [message, setMessage] = useState('');
  const busy = read.isPending || apply.isPending || restore.isPending;

  useAppView(viewTransfer, () => ({ state: { sensorId, drafts } satisfies CalibrationView, busy }));

  const list = sensors.data ?? [];
  const sensor = list.find((s) => s.id === sensorId) ?? list[0] ?? null;
  const draft = sensor ? drafts[sensor.id] : undefined;

  useEffect(() => {
    if (sensors.isError) {
      shell.setStatus({ level: 'unavailable', summary: 'Could not load sensors' });
      return;
    }
    if (!sensors.data) return;
    const pending = Object.keys(drafts).length;
    const outOfAlignment = sensors.data.filter((s) => s.alignmentState !== 'aligned').length;
    const parts = [
      outOfAlignment ? `${outOfAlignment} sensor${outOfAlignment > 1 ? 's' : ''} out of alignment` : 'All sensors aligned',
      ...(pending ? [`${pending} unsaved draft${pending > 1 ? 's' : ''}`] : []),
    ];
    shell.setStatus({
      // Yellow (attention) while any sensor is out of alignment or has unsaved edits.
      level: outOfAlignment || pending ? 'warning' : 'ready',
      summary: parts.join(' · '),
      details: Object.fromEntries(sensors.data.map((s) => [s.name, `${alignmentWord[s.alignmentState]}${drafts[s.id] ? ' · draft' : ''}`])),
    });
  }, [shell, sensors.data, sensors.isError, drafts]);

  const setDraft = (id: string, next: Draft | null) =>
    setDrafts((d) => {
      const copy = { ...d };
      if (next) copy[id] = next;
      else delete copy[id];
      return copy;
    });

  const run = async (action: () => Promise<unknown>, success: string) => {
    setMessage('');
    try {
      await action();
      setMessage(`✓ ${success}`);
      shell.logEvent(`Calibration: ${success}`);
    } catch (e) {
      setMessage(`× ${errorMessage(e)}`);
    }
  };

  if (!sensor) {
    return <div className="app-root"><QueryGate loading={sensors.isLoading} error={sensors.error} onRetry={() => sensors.refetch()}><div className="query-state">No sensors returned.</div></QueryGate></div>;
  }

  const onApply = async () => {
    if (!draft) return;
    const problem = validateAlignment(draft.values, sensor.limits);
    if (problem) { setDraft(sensor.id, { ...draft, error: problem }); return; }
    if (!(await shell.confirm({ title: 'Apply alignment?', message: `Update ${sensor.name} to the pending values.`, confirmLabel: 'Apply' }))) return;
    const values = Object.fromEntries(AXES.map((a) => [a, Number(draft.values[a])])) as Sensor['values'];
    await run(async () => {
      try {
        await apply.mutateAsync({ id: sensor.id, values, expectedRevision: draft.baseRevision });
        setDraft(sensor.id, null);
      } catch (e) {
        setDraft(sensor.id, { ...draft, error: errorMessage(e) });
        throw e;
      }
    }, `applied ${sensor.name}.`);
  };

  const onRestore = async () => {
    if (!(await shell.confirm({ title: 'Restore defaults?', message: `Reset ${sensor.name} to its default alignment.`, confirmLabel: 'Restore' }))) return;
    await run(async () => { await restore.mutateAsync(sensor.id); setDraft(sensor.id, null); }, `restored ${sensor.name} defaults.`);
  };

  const changed = draft && AXES.some((a) => Number(draft.values[a]) !== sensor.values[a] || draft.values[a].trim() === '');
  const state = draft ? (draft.error ? 'Validation error' : changed ? 'Unsaved changes' : 'Editing, unchanged') : sensor.revision ? `✓ Updated · r${sensor.revision}` : 'Default values';

  return (
    <div className="app-root">
      <div className="tab-panel scroll">
        <div className="app-body">
          <div className="sensor-strip" role="group" aria-label="All sensors">
            {list.map((s) => (
              <button
                key={s.id}
                type="button"
                className="sensor-chip"
                aria-pressed={s.id === sensor.id}
                disabled={busy}
                onClick={() => { setSensorId(s.id); setMessage(''); }}
              >
                <strong>{s.name}</strong>
                <StatusTag level={alignmentLevel(s.alignmentState)}>{alignmentWord[s.alignmentState]}</StatusTag>
                {drafts[s.id] && <small>Draft</small>}
              </button>
            ))}
          </div>

          <div className="actions between">
            <h3 className="sensor-title">{sensor.name}</h3>
            <span className={`alignment-badge ${sensor.alignmentState}`}>
              <StatusTag level={alignmentLevel(sensor.alignmentState)}>{alignmentWord[sensor.alignmentState]}</StatusTag>
            </span>
          </div>

          <div className="values">
            {AXES.map((a) => (
              <article key={a}>
                <span>{a} offset</span>
                <strong>{sensor.values[a].toFixed(2)}°</strong>
                <small>Current applied</small>
              </article>
            ))}
          </div>

          <div className="summary">
            <span>Last read: {sensor.lastRead ? new Date(sensor.lastRead).toLocaleTimeString() : 'not read'}</span>
            <strong>{state}</strong>
          </div>

          <div className="actions">
            <button className="btn" type="button" disabled={busy} aria-busy={read.isPending} onClick={() => void run(() => read.mutateAsync(sensor.id), `read ${sensor.name}.`)}>
              {read.isPending ? 'Reading…' : 'Read Alignment'}
            </button>
            <button className="btn" type="button" disabled={Boolean(draft) || busy} onClick={() => setDraft(sensor.id, toDraft(sensor))}>Edit Alignment</button>
            <button className="btn" type="button" disabled={busy} onClick={() => void onRestore()}>Restore Defaults</button>
          </div>

          <fieldset className="alignment-editor">
            <legend>Pending values</legend>
            {AXES.map((a) => (
              <label key={a} className="field">
                <span>{a} offset (°)</span>
                <input
                  type="number"
                  step="any"
                  min={-sensor.limits[a]}
                  max={sensor.limits[a]}
                  value={draft ? draft.values[a] : String(sensor.values[a])}
                  disabled={!draft}
                  aria-invalid={Boolean(draft?.error.startsWith(a))}
                  onChange={(e) => draft && setDraft(sensor.id, { ...draft, error: '', values: { ...draft.values, [a]: e.target.value } })}
                />
                <small>−{sensor.limits[a]} to +{sensor.limits[a]}°</small>
              </label>
            ))}
          </fieldset>
          <p className="error-text" role="status">{draft?.error}</p>

          <div className="actions">
            <button className="btn primary" type="button" disabled={!draft || busy} onClick={() => void onApply()}>{apply.isPending ? 'Applying…' : 'Apply Alignment'}</button>
            <button className="btn" type="button" disabled={!draft || busy} onClick={() => setDraft(sensor.id, null)}>Cancel Changes</button>
          </div>
          {message && <p className={message.startsWith('×') ? 'error-text' : 'ok-text'} role="status">{message}</p>}
          <p className="note">Applied values and pending edits are kept separate. The update sends the revision you started from, and the server rejects it if the sensor changed in the meantime.</p>
        </div>
      </div>
    </div>
  );
}
