import { useRef, useState } from 'react';
import { sensorMode } from '../../api/profiles';
import { errorMessage } from '../../api/errors';
import type { ScopeAppProps } from '../../shell/contracts';
import { useAppView } from '../../shared/appView';
import { Button, DataTable, QueryGate, StatusTag } from '../../shared/ui';
import { alignmentLevel, alignmentWord, useApplyAlignment, type Sensor } from './api';
import { useSensorData } from './health';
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
  const apply = useApplyAlignment();
  const inFlight = useRef(new Set<string>());
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const sensors = useSensorData(shell, pending);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const canAlign = sensorMode === 'mock';

  useAppView(viewTransfer, () => ({ state: null, busy: inFlight.current.size > 0 }));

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
            <DataTable label="Sensor alignment" className="sensor-table" empty="No sensors returned."
              columns={['Align', 'Sensor', 'Status', ...measurements.map(([, label]) => label)]}>
              {(sensors.data ?? []).map((sensor) => (
                <tr key={sensor.id}>
                  <td><Button small aria-label={`Align ${sensor.name}`} disabled={!canAlign || sensor.connected === false || pending.has(sensor.id)} onClick={() => void align(sensor)}>Align</Button></td>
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
            </DataTable>
          </QueryGate>
        </div>
      </div>
    </div>
  );
}
