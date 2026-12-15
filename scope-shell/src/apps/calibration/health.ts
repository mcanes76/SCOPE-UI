import { useEffect } from 'react';
import type { ScopeAppProps, ShellApi } from '../../shell/contracts';
import { alignmentWord, useSensors } from './api';

const idle = new Set<string>();

export function useSensorData(shell: ShellApi, pending: ReadonlySet<string> = idle) {
  const sensors = useSensors();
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
  return sensors;
}

export default function SensorMonitor({ shell }: ScopeAppProps) {
  useSensorData(shell);
  return null;
}
