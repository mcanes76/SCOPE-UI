import type { Ref } from 'react';

export interface GlobeMarker {
  id: string;
  lat: number;
  lon: number;
  label?: string;
  color: string;
  nativeLosActive?: boolean;
  hybrid?: boolean;
}

export interface GlobeArc {
  id: string;
  nativeLos?: boolean;
  from: { lat: number; lon: number };
  to: { lat: number; lon: number };
  /** RGB color in #RRGGBB format. */
  color: string;
}

export interface GlobeView {
  lat: number;
  lon: number;
  zoom: number;
  heading?: number;
  tilt?: number;
}

export interface GlobeHandle {
  getView(): GlobeView;
}

export interface GlobeProps {
  ref?: Ref<GlobeHandle>;
  markers: GlobeMarker[];
  arcs?: GlobeArc[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  showArcs?: boolean;
  showLabels?: boolean;
  showCountryBorders?: boolean;
  showStateBorders?: boolean;
  showRivers?: boolean;
  showRoads?: boolean;
  /** Frame the regional inventory on first open and reset. */
  fitOnReset?: boolean;
  initialView?: GlobeView;
  restoredView?: GlobeView;
  /** Pass a new point to center the camera, with an optional zoom. */
  focus?: { lat: number; lon: number; zoom?: number } | null;
}
