import { profile } from '../../api/profiles';
import { api } from '../../api/client';
import { publishDataChanges, watchDataChanges } from '../../api/dataChanges';
import { createResource, useResource } from '../../api/resource';
import { useApiMutation } from '../../api/useApiMutation';
import type { StatusLevel } from '../../shared/status';

export type Axis = 'azimuth' | 'elevation' | 'roll';
export const AXES: Axis[] = ['azimuth', 'elevation', 'roll'];
export type Alignment = Record<Axis, number>;

/** Stored per sensor and returned by the API. */
export type AlignmentState = 'aligned' | 'out-of-alignment';

export const alignmentWord: Record<AlignmentState, string> = {
  aligned: 'Aligned',
  'out-of-alignment': 'Out of alignment',
};

/** Green when aligned, yellow (attention) when out of alignment. */
export const alignmentLevel = (state: AlignmentState): StatusLevel => (state === 'aligned' ? 'ready' : 'warning');

export interface Sensor {
  id: string;
  name: string;
  /** Older sensor records omit this field and are treated as connected. */
  connected?: boolean;
  /** Increments on every applied change. Sent back on update to detect conflicts. */
  revision: number;
  /** ISO timestamp of the last read, or null. */
  lastRead: string | null;
  /** Whether the sensor is currently in alignment. Set by the backend; applying a calibration makes it "aligned". */
  alignmentState: AlignmentState;
  values: Alignment;
  defaults: Alignment;
  /** Allowed magnitude per axis, degrees (value must be within ±limit). */
  limits: Alignment;
  measurements?: Partial<{
    rangeNm: number;
    bearingDeg: number;
    elevationDeg: number;
    deltaXM: number;
    deltaYM: number;
    deltaZM: number;
    singleSensorTrack: string | number;
  }>;
}

const sensors = createResource((signal) => api.get<Sensor[]>('/calibration/sensors', signal), undefined, () => profile('sensors').key);
watchDataChanges('sensors', sensors.invalidate);

/** GET /calibration/sensors */
export function useSensors() {
  return useResource(sensors);
}

function mergeSensor(current: Sensor, received: Sensor): Sensor {
  const sensor = received.revision >= current.revision ? received : current;
  // Reading alignment only updates the timestamp, so it can be newer even
  // when the response represents an older applied revision.
  const currentReadIsLater = current.lastRead &&
    (!received.lastRead || Date.parse(current.lastRead) > Date.parse(received.lastRead));
  const lastRead = currentReadIsLater ? current.lastRead : received.lastRead;
  return sensor.lastRead === lastRead ? sensor : { ...sensor, lastRead };
}

function useSensorMutation<TVariables>(request: (variables: TVariables) => Promise<Sensor>) {
  return useApiMutation(async (variables: TVariables) => {
    const sensor = await request(variables);
    publishDataChanges('sensors');
    await sensors.update((list) => list.map((current) => current.id === sensor.id ? mergeSensor(current, sensor) : current));
    return sensor;
  });
}

/** POST /calibration/sensors/:id/read */
export const useReadSensor = () => useSensorMutation((id: string) => api.post<Sensor>(`/calibration/sensors/${id}/read`));

/** PUT /calibration/sensors/:id/alignment  { values, expectedRevision } */
export const useApplyAlignment = () =>
  useSensorMutation((v: { id: string; values: Alignment; expectedRevision: number }) =>
    api.put<Sensor>(`/calibration/sensors/${v.id}/alignment`, { values: v.values, expectedRevision: v.expectedRevision }));

/** POST /calibration/sensors/:id/restore */
export const useRestoreDefaults = () => useSensorMutation((id: string) => api.post<Sensor>(`/calibration/sensors/${id}/restore`));

/** Returns an error message, or null when every value is a finite number within its limit. */
export function validateAlignment(values: Record<Axis, string | number>, limits: Alignment): string | null {
  for (const axis of AXES) {
    const raw = values[axis];
    const n = Number(raw);
    if (String(raw).trim() === '' || !Number.isFinite(n) || Math.abs(n) > limits[axis]) {
      return `${axis} must be a number from −${limits[axis]} to +${limits[axis]}°.`;
    }
  }
  return null;
}
