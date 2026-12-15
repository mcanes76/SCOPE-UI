import { useEffect, useRef, useState } from 'react';
import { API_MODE } from '../../api/client';
import { errorMessage } from '../../api/errors';
import type { ScopeAppProps } from '../../shell/contracts';
import { useAppView } from '../../shared/appView';
import { QueryGate, StatusTag } from '../../shared/ui';
import { alignmentLevel, alignmentWord, useApplyAlignment, useSensors, type Sensor } from './api';
import './calibration.css';

const measurements = [
  ['rangeNm', 'Range (NM)'],
  ['bearingDeg', 'Bearing (°)'],
  ['elevationDeg', 'Elevation (°)'],
  ['deltaXM', 'ΔX (m)'],
  ['deltaYM', 'ΔY (m)'],
  ['deltaZM', 'ΔZ (m)'],
  ['singleSensorTrack', 'Single Sensor Track'],
] as const;

export default function CalibrationApp({ shell, viewTransfer }: ScopeAppProps) {
  const sensors = useSensors();
  const apply = useApplyAlignment();
  const inFlight = useRef(new Set<string>());
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const canAlign = API_MODE === 'mock';

  useAppView(viewTransfer, () => ({ state: null, busy: inFlight.current.size > 0 }));

  useEffect(() => {
    if (sensors.isError) {
      shell.setStatus({ level: 'unavailable', summary: 'Could not load sensors' });
      return;
    }
    if (!sensors.data) {
      shell.setStatus({ level: 'initializing', summary: 'Waiting for application data' });
      return;
    }
    const offline = sensors.data.filter((sensor) => sensor.connected === false).length;
    const outOfAlignment = sensors.data.filter((sensor) => sensor.connected !== false && sensor.alignmentState !== 'aligned' && !pending.has(sensor.id)).length;
    const attention = [
      pending.size ? `${pending.size} aligning` : '',
      outOfAlignment ? `${outOfAlignment} out of alignment` : '',
      offline ? `${offline} offline` : '',
    ].filter(Boolean);
    shell.setStatus({
      dataUpdatedAt: sensors.updatedAt,
      level: attention.length ? 'warning' : 'ready',
      summary: attention.join(' · ') || 'All sensors aligned',
      details: Object.fromEntries(sensors.data.map((sensor) => [
        sensor.name, sensor.connected === false ? 'Offline · not connected' : pending.has(sensor.id) ? 'Aligning' : alignmentWord[sensor.alignmentState],
      ])),
    });
  }, [shell, sensors.updatedAt, sensors.data, sensors.isError, pending]);

  async function align(sensor: Sensor) {
    if (!canAlign || sensor.connected === false || inFlight.current.has(sensor.id)) return;
    inFlight.current.add(sensor.id);
    setPending(new Set(inFlight.current));
    setErrors((current) => ({ ...current, [sensor.id]: '' }));
    try {
      // The existing mock apply endpoint simulates alignment with the current
      // values. The live API has no documented automatic alignment action.
      await apply.mutateAsync({ id: sensor.id, values: sensor.values, expectedRevision: sensor.revision });
      shell.logEvent(`Sensor Alignment: aligned ${sensor.name} (simulation).`);
    } catch (error) {
      shell.logEvent(`Sensor Alignment: ${sensor.name} failed to align. ${errorMessage(error)}`, 'error');
      setErrors((current) => ({ ...current, [sensor.id]: errorMessage(error) }));
      void sensors.refetch();
    } finally {
      inFlight.current.delete(sensor.id);
      setPending(new Set(inFlight.current));
    }
  }

  return (
    <div className="app-root">
      <div className="tab-panel scroll">
        <div className="app-body">
          <QueryGate loading={sensors.isLoading} error={sensors.error} onRetry={() => sensors.refetch()}>
            <p className="note">{canAlign ? 'Alignment is simulated in Mock API mode.' : 'Automatic alignment is unavailable in Live API mode.'}</p>
            <div className="table-wrap">
              <table className="sensor-table">
                <thead><tr>
                  <th>Align</th><th>Sensor</th><th>Status</th>
                  {measurements.map(([key, label]) => <th key={key}>{label}</th>)}
                </tr></thead>
                <tbody>
                  {(sensors.data ?? []).map((sensor) => (
                    <tr key={sensor.id}>
                      <td><button className="btn small" type="button" aria-label={`Align ${sensor.name}`} disabled={!canAlign || sensor.connected === false || pending.has(sensor.id)} onClick={() => void align(sensor)}>Align</button></td>
                      <th scope="row">{sensor.name}</th>
                      <td>
                        <span role="status">
                          {sensor.connected === false ? <StatusTag level="unavailable"><strong>Offline</strong> · not connected</StatusTag>
                            : pending.has(sensor.id) ? 'Aligning…'
                            : errors[sensor.id] ? <span className="error-text">Alignment failed: {errors[sensor.id]}</span>
                            : <StatusTag level={alignmentLevel(sensor.alignmentState)}><strong>{alignmentWord[sensor.alignmentState]}</strong></StatusTag>}
                        </span>
                      </td>
                      {measurements.map(([key]) => <td className="mono" key={key}>{(sensor.connected === false ? undefined : sensor.measurements?.[key]) ?? '—'}</td>)}
                    </tr>
                  ))}
                  {sensors.data?.length === 0 && <tr><td colSpan={10}>No sensors returned.</td></tr>}
                </tbody>
              </table>
            </div>
          </QueryGate>
        </div>
      </div>
    </div>
  );
}
