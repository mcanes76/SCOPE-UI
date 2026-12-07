import type { Ref } from 'react';

export interface GlobeMarker {
  id: string;
  lat: number;
  lon: number;
  label?: string;
  color: string;
}

export interface GlobeArc {
  id: string;
  from: { lat: number; lon: number };
  to: { lat: number; lon: number };
  /** RGB color in #RRGGBB format. */
  color: string;
  dashed?: boolean;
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
  initialView?: GlobeView;
  restoredView?: GlobeView;
  /** Pass a new point to center the camera on it. */
  focus?: { lat: number; lon: number } | null;
}
