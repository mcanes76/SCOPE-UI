import sdkUrl from '@nasaworldwind/worldwind/build/dist/worldwind.min.js?url&no-inline';
import blueMarbleUrl from '@nasaworldwind/worldwind/build/dist/images/BMNG_world.topo.bathy.200405.3.2048x1024.jpg?url&no-inline';
import type { GlobeArc, GlobeMarker, GlobeView } from './types';

interface Position {
  latitude: number;
  longitude: number;
}

type BorderLine = [longitude: number, latitude: number][];

interface BorderLines {
  countries: BorderLine[];
  states: BorderLine[];
}

interface GeographicOverlays {
  rivers: BorderLine[];
  roads: BorderLine[];
}

interface RegionalDetail extends GeographicOverlays {
  tiles: { file: string; bounds: [west: number, south: number, east: number, north: number] }[];
}

interface Navigator {
  lookAtLocation: Position;
  range: number;
  heading: number;
  tilt: number;
}

interface Renderable {
  pickEnabled: boolean;
}

interface Layer extends Renderable {
  enabled: boolean;
}

interface RenderableLayer extends Layer {
  addRenderable(renderable: Renderable): void;
  removeAllRenderables(): void;
}

interface ImageTile {
  level: { levelNumber: number };
  row: number;
  column: number;
}

interface TiledImageLayer extends Layer {
  displayName: string;
  detailControl: number;
  urlBuilder: { urlForTile(tile: ImageTile): string };
}

interface PlacemarkAttributes {
  imageSource: object;
  imageOffset: object;
  labelAttributes: { offset: object };
}

interface Placemark extends Renderable {
  label: string;
  altitudeMode: string;
}

interface LineAttributes {
  outlineColor: object;
  outlineWidth: number;
}

interface Gesture {
  clientX: number;
  clientY: number;
  button: number;
}

interface WorldWindow {
  navigator: Navigator;
  globe: { equatorialRadius: number };
  addLayer(layer: Layer): void;
  redraw(): void;
  redrawIfNeeded(): void;
  canvasCoordinates(x: number, y: number): object;
  pick(point: object): { topPickedObject(): { userObject: unknown } | null };
}

export interface WorldWindSdk {
  WorldWindow: new (canvas: HTMLCanvasElement, elevationModel: object) => WorldWindow;
  ElevationModel: new () => object;
  RenderableLayer: new (name: string) => RenderableLayer;
  SurfaceImage: new (sector: object, url: string) => Renderable;
  TiledImageLayer: new (
    sector: object, levelZeroDelta: Position, numLevels: number, imageFormat: string,
    cachePath: string, tileWidth: number, tileHeight: number,
  ) => TiledImageLayer;
  SurfacePolyline: new (locations: Position[] | Position[][], attributes: LineAttributes) => Renderable & { pathType: string };
  ShapeAttributes: new (attributes: null) => LineAttributes;
  Position: new (lat: number, lon: number, altitude: number) => Position;
  Location: {
    new (lat: number, lon: number): Position;
    interpolateGreatCircle(amount: number, from: Position, to: Position, result: Position): Position;
  };
  Color: { colorFromHex(hex: string): object };
  ClickRecognizer: new (target: WorldWindow, handler: (gesture: Gesture) => void) => object;
  TapRecognizer: new (target: WorldWindow, handler: (gesture: Gesture) => void) => object;
  PlacemarkAttributes: new (attributes: null) => PlacemarkAttributes;
  Placemark: new (position: Position, eyeDistanceScaling: boolean, attributes: PlacemarkAttributes) => Placemark;
  ImageSource: new (canvas: HTMLCanvasElement) => object;
  Offset: new (xUnits: string, x: number, yUnits: string, y: number) => object;
  Sector: { new (minLatitude: number, maxLatitude: number, minLongitude: number, maxLongitude: number): object; FULL_SPHERE: object };
  OFFSET_FRACTION: string;
  OFFSET_PIXELS: string;
  CLAMP_TO_GROUND: string;
  GREAT_CIRCLE: string;
  LINEAR: string;
}

export async function loadBorders(signal: AbortSignal): Promise<BorderLines> {
  const response = await fetch(`${import.meta.env.BASE_URL}geodata/natural-earth-borders.json`, { signal });
  if (!response.ok) throw new Error('Could not load the local border data.');
  return response.json();
}

export async function loadRegionalDetail(signal: AbortSignal): Promise<RegionalDetail> {
  const response = await fetch(`${import.meta.env.BASE_URL}geodata/florida-detail.json`, { signal });
  if (!response.ok) throw new Error('Could not load the Florida map detail.');
  return response.json();
}

export async function loadGlobalOverlays(signal: AbortSignal): Promise<GeographicOverlays> {
  const response = await fetch(`${import.meta.env.BASE_URL}geodata/natural-earth-overlays.json`, { signal });
  if (!response.ok) throw new Error('Could not load the worldwide rivers and roads.');
  return response.json();
}

export function loadWorldWind(frame: HTMLIFrameElement, signal: AbortSignal): Promise<WorldWindSdk> {
  const doc = frame.contentDocument;
  if (!doc) return Promise.reject(new Error('The globe document is unavailable.'));
  return new Promise((resolve, reject) => {
    const script = doc.createElement('script');
    script.src = new URL(sdkUrl, window.location.href).href;
    script.onload = () => {
      const sdk = (frame.contentWindow as (Window & { WorldWind?: WorldWindSdk }) | null)?.WorldWind;
      if (sdk) resolve(sdk);
      else reject(new Error('WorldWind did not initialize.'));
    };
    script.onerror = () => reject(new Error('Could not load the local WorldWind SDK.'));
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    doc.head.append(script);
  });
}

const MIN_ZOOM = 0.8;
const MAX_ZOOM = 320;
const DETAIL_MIN_ZOOM = 2;
const REGIONAL_IMAGERY_MIN_ZOOM = 28;
const STATE_BORDERS_MIN_ZOOM = 3.5;
const clampLat = (lat: number) => Math.max(-85, Math.min(85, lat));
const wrapLon = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

export function createWorldWindGlobe(
  sdk: WorldWindSdk,
  canvas: HTMLCanvasElement,
  initialView: GlobeView,
  onSelect: (id: string) => void,
) {
  // 0.11.0 owns a perpetual frame loop by default. The React host drives the
  // pinned SDK's redraw step only while this canvas is visible.
  class ManagedWorldWindow extends sdk.WorldWindow {
    animationFrameLoop() {}
  }

  const world = new ManagedWorldWindow(canvas, new sdk.ElevationModel());
  const baseMap = new sdk.RenderableLayer('Blue Marble');
  baseMap.pickEnabled = false;
  baseMap.addRenderable(new sdk.SurfaceImage(
    sdk.Sector.FULL_SPHERE, new URL(blueMarbleUrl, window.location.href).href,
  ));
  world.addLayer(baseMap);

  // Match the offline tile grid built by scripts/generate-blue-marble-tiles.py.
  const detailMap = new sdk.TiledImageLayer(
    sdk.Sector.FULL_SPHERE, new sdk.Location(45, 45), 2, 'image/webp', 'SCOPE Blue Marble', 1024, 1024,
  );
  const tileRoot = new URL(`${import.meta.env.BASE_URL}imagery/blue-marble/`, window.location.href);
  detailMap.displayName = 'Blue Marble detail';
  detailMap.pickEnabled = false;
  detailMap.detailControl = 1;
  detailMap.enabled = false;
  detailMap.urlBuilder = {
    urlForTile: ({ level, row, column }) => new URL(`${level.levelNumber}/${row}/${column}.webp`, tileRoot).href,
  };
  world.addLayer(detailMap);

  const regionalImagery = new sdk.RenderableLayer('USGS Florida imagery');
  regionalImagery.enabled = false;
  const globalRivers = new sdk.RenderableLayer('Worldwide rivers');
  globalRivers.enabled = false;
  const globalRoads = new sdk.RenderableLayer('Worldwide roads');
  globalRoads.enabled = false;
  const rivers = new sdk.RenderableLayer('Florida rivers');
  rivers.enabled = false;
  const roads = new sdk.RenderableLayer('Florida roads');
  roads.enabled = false;
  const stateBorders = new sdk.RenderableLayer('State and province borders');
  const countryBorders = new sdk.RenderableLayer('Country borders');
  for (const layer of [regionalImagery, stateBorders, countryBorders, globalRivers, globalRoads, rivers, roads]) {
    layer.pickEnabled = false;
    world.addLayer(layer);
  }

  const links = new sdk.RenderableLayer('Connections');
  links.pickEnabled = false;
  world.addLayer(links);
  const nodes = new sdk.RenderableLayer('Nodes');
  world.addLayer(nodes);

  const ids = new Map<unknown, string>();
  const textures = new Map<string, object>();
  const rangeAtOne = world.globe.equatorialRadius * 3;
  const { navigator } = world;
  let showStates = true;

  function setView({ lat, lon, zoom, heading, tilt }: GlobeView) {
    navigator.lookAtLocation.latitude = clampLat(lat);
    navigator.lookAtLocation.longitude = wrapLon(lon);
    navigator.range = rangeAtOne / Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
    if (heading !== undefined) navigator.heading = heading;
    if (tilt !== undefined) navigator.tilt = tilt;
    world.redraw();
  }

  function getView(): GlobeView {
    return {
      lat: navigator.lookAtLocation.latitude,
      lon: navigator.lookAtLocation.longitude,
      zoom: rangeAtOne / navigator.range,
      heading: navigator.heading,
      tilt: navigator.tilt,
    };
  }

  function pick(gesture: Gesture) {
    const picked = world.pick(world.canvasCoordinates(gesture.clientX, gesture.clientY)).topPickedObject();
    const id = ids.get(picked?.userObject);
    if (id !== undefined) onSelect(id);
  }

  new sdk.ClickRecognizer(world, (gesture) => {
    if (gesture.button === 0) pick(gesture);
  });
  new sdk.TapRecognizer(world, pick);

  function markerTexture({ color, nativeLosActive = false, hybrid = false }: GlobeMarker, selected: boolean) {
    const key = `${color}:${selected}:${nativeLosActive}:${hybrid}`;
    const cached = textures.get(key);
    if (cached) return cached;

    const image = canvas.ownerDocument.createElement('canvas');
    const center = hybrid ? 16 : 12;
    image.width = image.height = center * 2;
    const ctx = image.getContext('2d');
    if (!ctx) throw new Error('The browser could not draw globe markers.');
    if (selected) {
      ctx.beginPath();
      ctx.arc(center, center, hybrid ? 14 : 10, 0, Math.PI * 2);
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (hybrid) {
      ctx.strokeStyle = '#7DD3FC';
      ctx.lineWidth = 1.5;
      for (const radius of [8.5, 11.5]) {
        ctx.beginPath();
        ctx.arc(center, center, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.arc(center, center, 6, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (nativeLosActive) {
      ctx.beginPath();
      ctx.moveTo(center + 7, 1);
      ctx.lineTo(center + 11, 5);
      ctx.lineTo(center + 7, 9);
      ctx.lineTo(center + 3, 5);
      ctx.closePath();
      ctx.fillStyle = '#7DD3FC';
      ctx.fill();
      ctx.stroke();
    }

    const texture = new sdk.ImageSource(image);
    textures.set(key, texture);
    return texture;
  }

  function setMarkers(markers: GlobeMarker[], selectedId: string | null | undefined, showLabels: boolean) {
    ids.clear();
    nodes.removeAllRenderables();
    for (const marker of markers) {
      const attributes = new sdk.PlacemarkAttributes(null);
      attributes.imageSource = markerTexture(marker, marker.id === selectedId);
      attributes.imageOffset = new sdk.Offset(sdk.OFFSET_FRACTION, 0.5, sdk.OFFSET_FRACTION, 0.5);
      attributes.labelAttributes.offset = new sdk.Offset(sdk.OFFSET_PIXELS, -12, sdk.OFFSET_PIXELS, 5);
      const placemark = new sdk.Placemark(new sdk.Position(marker.lat, marker.lon, 0), false, attributes);
      placemark.altitudeMode = sdk.CLAMP_TO_GROUND;
      const label = marker.nativeLosActive ? `${marker.id} · Native-LOS` : marker.id;
      placemark.label = showLabels ? label : '';
      nodes.addRenderable(placemark);
      ids.set(placemark, marker.id);
    }
    world.redraw();
  }

  function setArcs(arcs: GlobeArc[]) {
    links.removeAllRenderables();
    for (const arc of [...arcs].sort((a, b) => Number(Boolean(a.nativeLos)) - Number(Boolean(b.nativeLos)))) {
      const from = new sdk.Location(arc.from.lat, arc.from.lon);
      const to = new sdk.Location(arc.to.lat, arc.to.lon);
      const attributes = new sdk.ShapeAttributes(null);
      attributes.outlineColor = sdk.Color.colorFromHex(`${arc.color.replace(/^#/, '')}e6`);
      attributes.outlineWidth = arc.nativeLos ? 2 : 4;

      function addLine(start: Position, end: Position) {
        const line = new sdk.SurfacePolyline([start, end], attributes);
        line.pathType = sdk.GREAT_CIRCLE;
        links.addRenderable(line);
      }

      if (!arc.nativeLos) {
        const pointAt = (amount: number) => sdk.Location.interpolateGreatCircle(amount, from, to, new sdk.Location(0, 0));
        for (let segment = 0; segment < 12; segment++) {
          addLine(pointAt(segment / 12), pointAt((segment + 0.6) / 12));
        }
      } else {
        addLine(from, to);
      }
    }
    world.redraw();
  }

  function drawLines(layer: RenderableLayer, lines: BorderLine[], color: string, width: number, cellDegrees = 10) {
    const attributes = new sdk.ShapeAttributes(null);
    attributes.outlineColor = sdk.Color.colorFromHex(color);
    attributes.outlineWidth = width;

    // WorldWind 0.11.0 accepts multiple independent paths per surface shape.
    // Group nearby segments so the renderer can cull regions together.
    const regions = new Map<string, Position[][]>();
    for (const coordinates of lines) {
      const [longitude, latitude] = coordinates[0];
      const key = `${Math.floor(longitude / cellDegrees)},${Math.floor(latitude / cellDegrees)}`;
      const paths = regions.get(key) ?? [];
      paths.push(coordinates.map(([lon, lat]) => new sdk.Location(lat, lon)));
      regions.set(key, paths);
    }
    for (const positions of regions.values()) {
      const shape = new sdk.SurfacePolyline(positions, attributes);
      shape.pathType = sdk.LINEAR;
      layer.addRenderable(shape);
    }
  }

  setView(initialView);
  return {
    getView,
    setView,
    setMarkers,
    setArcs,
    setBorders({ countries, states }: BorderLines) {
      drawLines(countryBorders, countries, 'f8dfaae0', 1.8);
      drawLines(stateBorders, states, 'dce6e6a8', 1.2);
      world.redraw();
    },
    setRegionalDetail(detail: RegionalDetail) {
      const root = new URL(`${import.meta.env.BASE_URL}imagery/florida/`, window.location.href);
      for (const { file, bounds: [west, south, east, north] } of detail.tiles) {
        const sector = new sdk.Sector(south, north, west, east);
        regionalImagery.addRenderable(new sdk.SurfaceImage(sector, new URL(file, root).href));
      }
      drawLines(rivers, detail.rivers, '64c9f4ec', 2, 0.15);
      drawLines(roads, detail.roads, 'ffd187ee', 1.5, 0.15);
      world.redraw();
    },
    setGlobalOverlays(detail: GeographicOverlays) {
      drawLines(globalRivers, detail.rivers, '64c9f4d8', 1.5);
      drawLines(globalRoads, detail.roads, 'ffd187c8', 1);
      world.redraw();
    },
    showOverlays(showRivers: boolean, showRoads: boolean) {
      globalRivers.enabled = rivers.enabled = showRivers;
      globalRoads.enabled = roads.enabled = showRoads;
      world.redraw();
    },
    showBorders(countries: boolean, states: boolean) {
      countryBorders.enabled = countries;
      showStates = states;
      world.redraw();
    },
    showArcs(show: boolean) {
      links.enabled = show;
      world.redraw();
    },
    reset() {
      navigator.heading = navigator.tilt = 0;
      setView(initialView);
    },
    draw() {
      // Constrain native mouse and touch zoom to the same bounds as the buttons.
      navigator.range = Math.min(rangeAtOne / MIN_ZOOM, Math.max(rangeAtOne / MAX_ZOOM, navigator.range));
      const showDetail = navigator.range <= rangeAtOne / DETAIL_MIN_ZOOM;
      const showRegionalImagery = navigator.range <= rangeAtOne / REGIONAL_IMAGERY_MIN_ZOOM;
      const showStateBorders = showStates && navigator.range <= rangeAtOne / STATE_BORDERS_MIN_ZOOM;
      if (detailMap.enabled !== showDetail || regionalImagery.enabled !== showRegionalImagery || stateBorders.enabled !== showStateBorders) {
        detailMap.enabled = showDetail;
        regionalImagery.enabled = showRegionalImagery;
        stateBorders.enabled = showStateBorders;
        world.redraw();
      }
      world.redrawIfNeeded();
    },
  };
}

export type WorldWindGlobe = ReturnType<typeof createWorldWindGlobe>;
