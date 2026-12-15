import type { GlobeView } from './types';

export const MIN_ZOOM = 0.8;
export const MAX_ZOOM = 320;
export const ZOOM_STEP = 1.2;

// Equal slider distances give equal zoom ratios across the full range.
export function zoomAt(percent: number) {
  return MIN_ZOOM * (MAX_ZOOM / MIN_ZOOM) ** (percent / 100);
}

export function zoomPercent(zoom: number) {
  return 100 * Math.log(zoom / MIN_ZOOM) / Math.log(MAX_ZOOM / MIN_ZOOM);
}

// WorldWind's horizontal span at the center is approximately the camera
// range (three Earth radii at 1x). Leave room for labels and controls.
export function regionalOverview(
  markers: readonly Pick<GlobeView, 'lat' | 'lon'>[],
  width: number, height: number, fallback: GlobeView,
): GlobeView {
  if (!markers.length || width <= 0 || height <= 0) return fallback;
  let north = -90, south = 90, west = Infinity, east = -Infinity;
  const origin = markers[0].lon;
  for (const { lat, lon } of markers) {
    const unwrapped = origin + ((lon - origin + 540) % 360) - 180;
    north = Math.max(north, lat);
    south = Math.min(south, lat);
    west = Math.min(west, unwrapped);
    east = Math.max(east, unwrapped);
  }
  const lat = (north + south) / 2;
  const lon = ((west + east) / 2 + 540) % 360 - 180;
  const radians = Math.PI / 180;
  const span = Math.max((east - west) * Math.cos(lat * radians), (north - south) * width / height);
  const zoom = Math.min(72, Math.max(MIN_ZOOM, 3 * 0.72 / (span * radians)));
  return { lat, lon, zoom };
}
