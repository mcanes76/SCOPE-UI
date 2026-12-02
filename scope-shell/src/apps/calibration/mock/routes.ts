/**
 * Mock handlers for the calibration endpoints. GET /calibration/sensors is
 * served straight from mock-api/calibration/sensors.json. Writes are saved to that file.
 *
 * alignmentState stands in for what the sensor hardware reports. Applying an
 * alignment sets it to "aligned". To simulate drift, set a sensor's
 * alignmentState to "out-of-alignment" in sensors.json.
 */
import { ApiError } from '../../../api/errors';
import type { MockDb, MockRoute } from '../../../api/mock/types';
import { AXES, validateAlignment, type Alignment, type Sensor } from '../api';

const SENSORS = 'calibration/sensors';

async function withSensor(db: MockDb, id: string, change: (sensor: Sensor) => void): Promise<Sensor> {
  const sensors = await db.read<Sensor[]>(SENSORS);
  const sensor = sensors.find((s) => s.id === id);
  if (!sensor) throw new ApiError(404, `Sensor ${id} does not exist.`);
  change(sensor);
  await db.write(SENSORS, sensors);
  return sensor;
}

export const routes: MockRoute[] = [
  {
    method: 'POST',
    path: '/calibration/sensors/:id/read',
    handle: ({ params, db }) => withSensor(db, params.id, (s) => { s.lastRead = new Date().toISOString(); }),
  },
  {
    method: 'PUT',
    path: '/calibration/sensors/:id/alignment',
    handle: ({ params, body, db }) => withSensor(db, params.id, (s) => {
      const { values, expectedRevision } = (body ?? {}) as { values?: Alignment; expectedRevision?: number };
      if (!values) throw new ApiError(400, 'Request body must include values.');
      if (expectedRevision !== s.revision) throw new ApiError(409, 'Values changed since you started editing. Cancel and edit the current values again.');
      const problem = validateAlignment(values, s.limits);
      if (problem) throw new ApiError(400, problem);
      s.values = Object.fromEntries(AXES.map((a) => [a, Number(values[a])])) as Alignment;
      s.revision++;
      // Applying a calibration brings the sensor back into alignment.
      s.alignmentState = 'aligned';
    }),
  },
  {
    method: 'POST',
    path: '/calibration/sensors/:id/restore',
    handle: ({ params, db }) => withSensor(db, params.id, (s) => { s.values = { ...s.defaults }; s.revision++; }),
  },
];
