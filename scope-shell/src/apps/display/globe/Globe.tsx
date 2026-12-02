/**
 * Placeholder geospatial view: an orthographic globe drawn as SVG.
 *
 * This component is self-contained so it can be swapped for a real
 * geospatial engine later. It depends only on d3-geo, topojson-client and
 * the country outlines in ./data (Natural Earth 1:110m via world-atlas).
 * Its props use plain lat/lon markers and arcs, with no SCOPE types.
 *
 * Mouse: drag to rotate, scroll wheel to zoom, click a marker to select it.
 * Overlay buttons rotate, tilt, zoom and reset.
 */
import { geoDistance, geoGraticule10, geoOrthographic, geoPath } from 'd3-geo';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { feature } from 'topojson-client';
import type { FeatureCollection, Geometry } from 'geojson';
import type { GeometryCollection, Topology } from 'topojson-specification';
import countriesTopology from './data/countries-110m.json';
import './Globe.css';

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
  color: string;
  dashed?: boolean;
}

export interface GlobeView {
  /** Latitude at the center of the view, degrees. */
  lat: number;
  /** Longitude at the center of the view, degrees. */
  lon: number;
  /** 1 fits the whole globe in the pane. */
  zoom: number;
}

export interface GlobeProps {
  markers: GlobeMarker[];
  arcs?: GlobeArc[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  showArcs?: boolean;
  showLabels?: boolean;
  initialView?: GlobeView;
  /** When this changes, the camera turns to center on it. Pass a new object to re-center. */
  focus?: { lat: number; lon: number } | null;
}

const MIN_ZOOM = 0.8;
const MAX_ZOOM = 14;
const DRAG_THRESHOLD = 3;
const LAND_COLORS = ['#2B716D', '#316578', '#306C73', '#3B5F87', '#386778', '#2F6A66'];
const DEFAULT_VIEW: GlobeView = { lat: 20, lon: 0, zoom: 1 };

const topology = countriesTopology as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
const countries = feature(topology, topology.objects.countries) as FeatureCollection<Geometry, { name: string }>;
const graticule = geoGraticule10();

const clampLat = (lat: number) => Math.max(-85, Math.min(85, lat));
const clampZoom = (zoom: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
const wrapLon = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

export function Globe({ markers, arcs = [], selectedId, onSelect, showArcs = true, showLabels = true, initialView = DEFAULT_VIEW, focus }: GlobeProps) {
  const uid = useId().replace(/:/g, '');
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<GlobeView>(initialView);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; view: GlobeView; moved: boolean; pointerId: number } | null>(null);
  const lastDragEnd = useRef(0);
  const animation = useRef<number | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  // Track the pane size so the globe always fills it.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width: Math.round(width), height: Math.round(height) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const baseRadius = Math.max(40, Math.min(size.width, size.height) / 2 - 16);
  const radius = baseRadius * view.zoom;

  const projection = useMemo(
    () => geoOrthographic()
      .rotate([-view.lon, -view.lat])
      .scale(radius)
      .translate([size.width / 2, size.height / 2])
      .clipAngle(90)
      .precision(0.4),
    [view.lon, view.lat, radius, size.width, size.height],
  );
  const path = useMemo(() => geoPath(projection), [projection]);

  const stopAnimation = () => {
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
  };

  const animateTo = (target: Partial<GlobeView>, duration = 450) => {
    stopAnimation();
    const start = performance.now();
    const from = viewRef.current;
    const to = { ...from, ...target };
    const dLon = wrapLon(to.lon - from.lon);
    const frame = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      setView({ lon: wrapLon(from.lon + dLon * e), lat: from.lat + (to.lat - from.lat) * e, zoom: from.zoom + (to.zoom - from.zoom) * e });
      animation.current = t < 1 ? requestAnimationFrame(frame) : null;
    };
    animation.current = requestAnimationFrame(frame);
  };

  // Re-center when the caller passes a new focus point.
  useEffect(() => {
    if (focus) animateTo({ lat: clampLat(focus.lat), lon: focus.lon });
  }, [focus]);

  useEffect(() => stopAnimation, []);

  // Wheel zoom. Attached natively so preventDefault can stop the page from scrolling.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      stopAnimation();
      setView((v) => ({ ...v, zoom: clampZoom(v.zoom * Math.exp(-event.deltaY * 0.0015)) }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    stopAnimation();
    drag.current = { x: event.clientX, y: event.clientY, view, moved: false, pointerId: event.pointerId };
  };

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = event.clientX - d.x;
    const dy = event.clientY - d.y;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      d.moved = true;
      setDragging(true);
      // Capture only once it is a real drag, so a plain click still reaches the marker.
      svgRef.current?.setPointerCapture(d.pointerId);
    }
    const degreesPerPixel = 180 / (Math.PI * baseRadius * d.view.zoom);
    setView({ ...d.view, lon: wrapLon(d.view.lon - dx * degreesPerPixel), lat: clampLat(d.view.lat + dy * degreesPerPixel) });
  };

  const endDrag = () => {
    if (drag.current?.moved) lastDragEnd.current = performance.now();
    drag.current = null;
    setDragging(false);
  };

  const selectMarker = (id: string) => {
    // Ignore the click that ends a drag.
    if (performance.now() - lastDragEnd.current < 200) return;
    onSelect?.(id);
  };

  const step = 20 / Math.max(1, view.zoom);
  const center: [number, number] = [view.lon, view.lat];
  const visible = (lat: number, lon: number) => geoDistance([lon, lat], center) < Math.PI / 2 - 0.01;
  const cx = size.width / 2;
  const cy = size.height / 2;

  return (
    <div ref={containerRef} className={`globe ${dragging ? 'is-dragging' : ''}`}>
      {size.width > 0 && size.height > 0 && (
        <svg
          ref={svgRef}
          width={size.width}
          height={size.height}
          viewBox={`0 0 ${size.width} ${size.height}`}
          role="img"
          aria-label="Globe. Drag to rotate and scroll to zoom."
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <defs>
            <radialGradient id={`ocean-${uid}`} cx={cx - radius * 0.35} cy={cy - radius * 0.45} r={radius * 1.4} gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#225A85" />
              <stop offset="0.6" stopColor="#122F52" />
              <stop offset="1" stopColor="#070F24" />
            </radialGradient>
            <radialGradient id={`glow-${uid}`} cx={cx} cy={cy} r={radius * 1.12} gradientUnits="userSpaceOnUse">
              <stop offset="0.86" stopColor="#38E8F2" stopOpacity="0.18" />
              <stop offset="1" stopColor="#38E8F2" stopOpacity="0" />
            </radialGradient>
          </defs>

          <circle cx={cx} cy={cy} r={radius * 1.12} fill={`url(#glow-${uid})`} />
          <path d={path({ type: 'Sphere' }) ?? ''} fill={`url(#ocean-${uid})`} stroke="#38E8F255" strokeWidth={1.5} />
          <path d={path(graticule) ?? ''} fill="none" stroke="#93C5FD1F" strokeWidth={0.7} />

          <g className="globe-land">
            {countries.features.map((country, i) => {
              const d = path(country);
              return d ? <path key={i} d={d} fill={LAND_COLORS[i % LAND_COLORS.length]} stroke="#9EE6DE59" strokeWidth={0.6}><title>{country.properties.name}</title></path> : null;
            })}
          </g>

          {showArcs && (
            <g className="globe-arcs">
              {arcs.map((arc) => {
                const d = path({ type: 'LineString', coordinates: [[arc.from.lon, arc.from.lat], [arc.to.lon, arc.to.lat]] });
                return d ? <path key={arc.id} d={d} fill="none" stroke={arc.color} strokeWidth={2} strokeOpacity={0.9} strokeDasharray={arc.dashed ? '5 4' : undefined} /> : null;
              })}
            </g>
          )}

          <g className="globe-markers">
            {markers.filter((m) => visible(m.lat, m.lon)).map((m) => {
              const [x, y] = projection([m.lon, m.lat]) ?? [0, 0];
              const selected = m.id === selectedId;
              return (
                <g key={m.id} className="globe-marker" onClick={() => selectMarker(m.id)}>
                  <title>{`${m.id}${m.label ? ' · ' + m.label : ''} (${m.lat.toFixed(2)}, ${m.lon.toFixed(2)})`}</title>
                  <circle cx={x} cy={y} r={13} fill="transparent" />
                  {selected && <circle cx={x} cy={y} r={11} fill="none" stroke="#E5E7EB" strokeWidth={2} />}
                  <circle cx={x} cy={y} r={6} fill={m.color} stroke="#020617" strokeWidth={1.6} />
                  {showLabels && <text x={x + 10} y={y - 8} className="globe-label">{m.id}</text>}
                </g>
              );
            })}
          </g>
        </svg>
      )}

      <div className="globe-controls" onPointerDown={(e) => e.stopPropagation()}>
        <div className="overlay-group" role="group" aria-label="Rotate and tilt">
          <button type="button" title="Rotate west" aria-label="Rotate west" onClick={() => animateTo({ lon: view.lon - step }, 250)}>◀</button>
          <button type="button" title="Tilt north" aria-label="Tilt north" onClick={() => animateTo({ lat: clampLat(view.lat + step) }, 250)}>▲</button>
          <button type="button" title="Tilt south" aria-label="Tilt south" onClick={() => animateTo({ lat: clampLat(view.lat - step) }, 250)}>▼</button>
          <button type="button" title="Rotate east" aria-label="Rotate east" onClick={() => animateTo({ lon: view.lon + step }, 250)}>▶</button>
        </div>
        <div className="overlay-group column" role="group" aria-label="Zoom">
          <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => animateTo({ zoom: clampZoom(view.zoom * 1.4) }, 250)}>+</button>
          <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => animateTo({ zoom: clampZoom(view.zoom / 1.4) }, 250)}>−</button>
        </div>
        <div className="overlay-group">
          <button type="button" className="text" title="Reset view" onClick={() => animateTo(initialView)}>Reset</button>
        </div>
      </div>

      <div className="globe-readout mono">
        {view.lat.toFixed(1)}°, {view.lon.toFixed(1)}° · {view.zoom.toFixed(1)}×
      </div>
    </div>
  );
}
