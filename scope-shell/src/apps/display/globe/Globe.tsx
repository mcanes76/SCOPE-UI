import { Button, IconButton } from '../../../shared/ui';
import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from 'react';
import type { GlobeProps, GlobeView } from './types';
import type { createWorldWindGlobe, WorldWindGlobe, WorldWindSdk } from './worldWind';
import { regionalOverview, zoomAt, zoomPercent, ZOOM_STEP } from './zoom';
import './Globe.css';

const DEFAULT_VIEW: GlobeView = { lat: 20, lon: 0, zoom: 1 };
const EMPTY_ARCS: NonNullable<GlobeProps['arcs']> = [];

function readout(view: GlobeView) {
  return `${view.lat.toFixed(1)}°, ${view.lon.toFixed(1)}° · ${view.zoom.toFixed(1)}×`;
}

export function Globe({
  ref, markers, arcs = EMPTY_ARCS, selectedId, onSelect, showArcs = true, showLabels = true,
  showCountryBorders = true, showStateBorders = true,
  showRivers = false, showRoads = false,
  fitOnReset = false, initialView = DEFAULT_VIEW, restoredView, focus,
}: GlobeProps) {
  const container = useRef<HTMLDivElement>(null);
  const [globe, setGlobe] = useState<WorldWindGlobe | null>(null);
  const [error, setError] = useState(false);
  const [bordersUnavailable, setBordersUnavailable] = useState(false);
  const [regionalDetail, setRegionalDetail] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [globalOverlayStatus, setGlobalOverlayStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const loadedRegionalDetail = useRef<WorldWindGlobe | null>(null);
  const loadedGlobalOverlays = useRef<WorldWindGlobe | null>(null);
  const showGlobalOverlays = showRivers || showRoads;
  const [attempt, setAttempt] = useState(0);
  const [camera, setCamera] = useState(restoredView ?? initialView);
  const selectMarker = useEffectEvent((id: string) => onSelect?.(id));
  function overview() {
    const host = container.current;
    return fitOnReset && host
      ? regionalOverview(markers, host.clientWidth, host.clientHeight, initialView)
      : initialView;
  }
  const createGlobe = useEffectEvent((create: typeof createWorldWindGlobe, sdk: WorldWindSdk, canvas: HTMLCanvasElement) => {
    return create(sdk, canvas, restoredView ?? overview(), (id) => selectMarker(id));
  });

  useImperativeHandle(ref, () => ({
    getView: () => globe?.getView() ?? { ...(restoredView ?? initialView), ...focus },
  }), [globe, restoredView, initialView, focus]);

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    const lifecycle = new AbortController();
    let frame: HTMLIFrameElement | undefined;
    let renderer: WorldWindGlobe | undefined;
    let animation = 0;
    let visible = false;
    let lastCamera = '';
    let lastZoom = 0;

    function draw() {
      animation = 0;
      if (!renderer || !visible) return;
      renderer.draw();
      const nextCamera = renderer.getView();
      const nextReadout = readout(nextCamera);
      if (nextReadout !== lastCamera || nextCamera.zoom !== lastZoom) {
        lastZoom = nextCamera.zoom;
        lastCamera = nextReadout;
        setCamera(nextCamera);
      }
      animation = requestAnimationFrame(draw);
    }

    async function start(parent: HTMLDivElement) {
      frame = document.createElement('iframe');
      frame.title = 'Geospatial globe';
      frame.className = 'globe-frame';
      parent.append(frame);
      try {
        const { createWorldWindGlobe, loadBorders, loadWorldWind } = await import('./worldWind');
        if (lifecycle.signal.aborted) return;
        const sdk = await loadWorldWind(frame, lifecycle.signal);
        if (lifecycle.signal.aborted) return;
        const doc = frame.contentDocument;
        if (!doc) throw new Error('The globe document is unavailable.');
        doc.documentElement.style.colorScheme = 'dark';
        doc.body.style.margin = '0';
        const canvas = doc.createElement('canvas');
        canvas.style.cssText = 'display:block;width:100vw;height:100vh;cursor:grab;touch-action:none';
        canvas.setAttribute('aria-label', 'Globe. Drag to rotate and scroll to zoom.');
        doc.body.append(canvas);
        const globe = createGlobe(createWorldWindGlobe, sdk, canvas);
        renderer = globe;
        draw();
        setGlobe(globe);
        void loadBorders(lifecycle.signal).then((borders) => {
          if (!lifecycle.signal.aborted) globe.setBorders(borders);
        }).catch(() => {
          if (!lifecycle.signal.aborted) setBordersUnavailable(true);
        });
      } catch {
        if (lifecycle.signal.aborted) return;
        renderer = undefined;
        frame.remove();
        setError(true);
      }
    }

    const observer = new ResizeObserver(([entry]) => {
      visible = entry.contentRect.width > 0 && entry.contentRect.height > 0;
      if (!visible) {
        cancelAnimationFrame(animation);
        animation = 0;
        return;
      }
      if (!frame) void start(host);
      else if (renderer && !animation) draw();
    });
    observer.observe(host);
    return () => {
      lifecycle.abort();
      observer.disconnect();
      cancelAnimationFrame(animation);
      // WorldWind 0.11.0 attaches listeners to its window without a dispose API.
      // Removing the frame releases that window, its listeners and its canvas.
      frame?.remove();
    };
  }, [attempt]);

  useEffect(() => globe?.setMarkers(markers, selectedId, showLabels), [globe, markers, selectedId, showLabels]);
  useEffect(() => globe?.setArcs(arcs), [globe, arcs]);
  useEffect(() => globe?.showArcs(showArcs), [globe, showArcs]);
  useEffect(() => globe?.showBorders(showCountryBorders, showStateBorders), [globe, showCountryBorders, showStateBorders]);
  useEffect(() => globe?.showOverlays(showRivers, showRoads), [globe, showRivers, showRoads]);
  useEffect(() => {
    if (!globe || !showGlobalOverlays) return;
    const controller = new AbortController();
    const { signal } = controller;
    const sdk = import('./worldWind');
    if (loadedGlobalOverlays.current !== globe) {
      setGlobalOverlayStatus('loading');
      void sdk.then(module => module.loadGlobalOverlays(signal)).then(data => {
        if (signal.aborted) return;
        globe.setGlobalOverlays(data);
        loadedGlobalOverlays.current = globe;
        setGlobalOverlayStatus('ready');
      }).catch(() => {
        if (!signal.aborted) setGlobalOverlayStatus('unavailable');
      });
    }
    if (loadedRegionalDetail.current !== globe) {
      setRegionalDetail('loading');
      void sdk.then(module => module.loadRegionalDetail(signal)).then(data => {
        if (signal.aborted) return;
        globe.setRegionalDetail(data);
        loadedRegionalDetail.current = globe;
        setRegionalDetail('ready');
      }).catch(() => {
        if (!signal.aborted) setRegionalDetail('unavailable');
      });
    }
    return () => controller.abort();
  }, [globe, showGlobalOverlays]);
  useEffect(() => {
    if (globe && focus) globe.setView({ ...globe.getView(), ...focus });
  }, [globe, focus]);

  function move(lat: number, lon: number, scale = 1) {
    if (!globe) return;
    const view = globe.getView();
    const step = 20 / Math.max(1, view.zoom);
    globe.setView({ lat: view.lat + lat * step, lon: view.lon + lon * step, zoom: view.zoom * scale });
  }

  return (
    <div ref={container} className="globe">
      {error && (
        <div className="globe-state query-state error-state" role="alert">
          <strong>The WorldWind globe could not start.</strong>
          <span>Check that WebGL is available, or open Node Inventory.</span>
          <Button small onClick={() => { setError(false); setAttempt((value) => value + 1); }}>
            Retry
          </Button>
        </div>
      )}
      {!error && !globe && <div className="globe-state query-state" role="status">Loading globe…</div>}
      {globe && (
        <>
          <div className="globe-controls">
            <div className="overlay-group" role="group" aria-label="Rotate and tilt">
              <IconButton label="Rotate west" onClick={() => move(0, -1)}>◀</IconButton>
              <IconButton label="Tilt north" onClick={() => move(1, 0)}>▲</IconButton>
              <IconButton label="Tilt south" onClick={() => move(-1, 0)}>▼</IconButton>
              <IconButton label="Rotate east" onClick={() => move(0, 1)}>▶</IconButton>
            </div>
            <div className="overlay-group globe-zoom" role="group" aria-label="Zoom">
              <IconButton label="Zoom out" onClick={() => move(0, 0, 1 / ZOOM_STEP)}>−</IconButton>
              <input type="range" min="0" max="100" step="0.5" aria-label="Globe zoom"
                aria-valuetext={camera.zoom.toFixed(1) + '×'} value={zoomPercent(camera.zoom)}
                onChange={event => {
                  const next = { ...globe.getView(), zoom: zoomAt(event.currentTarget.valueAsNumber) };
                  globe.setView(next);
                  setCamera(next);
                }} />
              <IconButton label="Zoom in" onClick={() => move(0, 0, ZOOM_STEP)}>+</IconButton>
            </div>
            <div className="overlay-group">
              <button type="button" className="text" title="Reset view" onClick={() => globe.reset(overview())}>Reset</button>
            </div>
          </div>
          <div className="globe-readout mono">
            {bordersUnavailable && <div role="status">Borders unavailable</div>}
            {showGlobalOverlays && regionalDetail === 'unavailable' && <div role="status">Florida map detail unavailable</div>}
            {showGlobalOverlays && globalOverlayStatus === 'loading' && <div role="status">Loading worldwide overlays…</div>}
            {showGlobalOverlays && globalOverlayStatus === 'unavailable' && <div role="status">Worldwide overlays unavailable</div>}
            <div>NASA{showGlobalOverlays && ' · Natural Earth'}{showGlobalOverlays && regionalDetail === 'ready' && ' \u00b7 USGS \u00b7 U.S. Census Bureau'}</div>
            {readout(camera)}
          </div>
        </>
      )}
    </div>
  );
}
