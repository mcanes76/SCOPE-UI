import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';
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
}

const keys = { sensors: ['calibration', 'sensors'] as const };

/** GET /calibration/sensors */
export function useSensors() {
  return useQuery({ queryKey: keys.sensors, queryFn: () => api.get<Sensor[]>('/calibration/sensors') });
}

function useSensorMutation<TVariables>(request: (variables: TVariables) => Promise<Sensor>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    // Put the returned sensor straight into the cached list.
    onSuccess: (sensor) => queryClient.setQueryData<Sensor[]>(keys.sensors, (list) => list?.map((s) => (s.id === sensor.id ? sensor : s))),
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
