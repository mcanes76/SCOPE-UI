/**
 * Full-panel network topology. Each group is drawn as its own cluster, and
 * ungrouped nodes sit together in an "Unassigned" cluster. The caller decides
 * which links exist (BLOS passes links only between members of the same group).
 *
 * Mouse: scroll wheel zooms around the pointer, drag pans, click selects a node,
 * right-click reports the node through onNodeContextMenu.
 * Overlay buttons zoom in, zoom out and reset.
 */
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import './TopologyView.css';

export interface TopologyNode {
  id: string;
  label: string;
  /** Core fill: the node's status color. */
  color: string;
  /** Group the node belongs to, or null when ungrouped. */
  groupId: string | null;
}

export interface TopologyGroup {
  id: string;
  name: string;
  color: string;
}

export interface TopologyLink {
  id: string;
  from: string;
  to: string;
  color: string;
  dashed?: boolean;
}

interface Props {
  nodes: TopologyNode[];
  groups: TopologyGroup[];
  links: TopologyLink[];
  selectedId: string | null;
  camera: TopologyCamera;
  setCamera: Dispatch<SetStateAction<TopologyCamera>>;
  onSelect: (id: string) => void;
  /** Right-click on a node. Coordinates are client (viewport) pixels for placing a menu. */
  onNodeContextMenu?: (id: string, clientX: number, clientY: number) => void;
}

export interface TopologyCamera { k: number; x: number; y: number }

const MIN_K = 0.5;
const MAX_K = 4;
export const DEFAULT_TOPOLOGY_CAMERA: TopologyCamera = { k: 1, x: 0, y: 0 };
const clampK = (k: number) => Math.max(MIN_K, Math.min(MAX_K, k));

const UNASSIGNED_COLOR = 'var(--muted)';

// Spacing, in canvas units. Node core r=13, ring r=36, selection ring r=46,
// id label at +64 and name label at +84 below each node.
const MIN_NODE_SPACING = 190; // center-to-center distance between neighbors on a ring
const CHAR_WIDTH = 9;         // rough width of one name-label character (16px)
const CLUSTER_PADDING = 120;  // ring edge to cluster outline (covers rings and labels)
const TITLE_SPACE = 48;       // room above the outline for the group title
const CLUSTER_GAP = 110;      // space between neighboring cluster outlines
const MARGIN = 60;
const MIN_WIDTH = 1000;
const MIN_HEIGHT = 700;

interface Cluster {
  key: string;
  label: string;
  color: string;
  grouped: boolean;
  ids: string[];
  x: number;
  y: number;
  /** Radius of the ring the members sit on. */
  radius: number;
  /** Radius of the cluster outline. */
  outer: number;
}

/** Ring radius that keeps neighbors at least `spacing` apart. */
function ringRadius(count: number, spacing: number) {
  if (count <= 1) return 0;
  if (count === 2) return spacing / 2;
  return spacing / (2 * Math.sin(Math.PI / count));
}

/**
 * Lays out one cluster per group (plus "Unassigned") in a grid. Each ring is
 * sized from its member count and label widths, each grid column and row is
 * sized from the clusters in it, and the canvas grows to fit.
 */
function layout(nodes: TopologyNode[], groups: TopologyGroup[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const known = new Set(groups.map((g) => g.id));
  const raw = groups
    .map((g) => ({ key: g.id, label: g.name, color: g.color, grouped: true, ids: nodes.filter((n) => n.groupId === g.id).map((n) => n.id) }))
    .filter((c) => c.ids.length > 0);
  const unassigned = nodes.filter((n) => !n.groupId || !known.has(n.groupId)).map((n) => n.id);
  if (unassigned.length) raw.push({ key: 'unassigned', label: 'Unassigned', color: UNASSIGNED_COLOR, grouped: false, ids: unassigned });

  const sized = raw.map((c) => {
    const longest = Math.max(0, ...c.ids.map((id) => byId.get(id)?.label.length ?? 0));
    const spacing = Math.max(MIN_NODE_SPACING, longest * CHAR_WIDTH + 70);
    const radius = ringRadius(c.ids.length, spacing);
    return { ...c, radius, outer: radius + CLUSTER_PADDING };
  });

  const count = sized.length;
  const cols = Math.max(1, Math.min(count, Math.round(Math.sqrt(count * 1.5))));
  const rows = Math.max(1, Math.ceil(count / cols));
  const colWidth = Array.from({ length: cols }, (_, c) => Math.max(0, ...sized.filter((_, i) => i % cols === c).map((x) => x.outer * 2)));
  const rowHeight = Array.from({ length: rows }, (_, r) => Math.max(0, ...sized.filter((_, i) => Math.floor(i / cols) === r).map((x) => x.outer * 2 + TITLE_SPACE)));

  const contentW = colWidth.reduce((a, b) => a + b, 0) + CLUSTER_GAP * (cols - 1);
  const contentH = rowHeight.reduce((a, b) => a + b, 0) + CLUSTER_GAP * (rows - 1);
  const width = Math.max(MIN_WIDTH, contentW + MARGIN * 2);
  const height = Math.max(MIN_HEIGHT, contentH + MARGIN * 2);
  const left = (width - contentW) / 2;
  const top = (height - contentH) / 2;

  // labelsAbove: nodes in the top part of a ring put their labels above, so labels point away from the ring.
  const positions = new Map<string, { x: number; y: number; labelsAbove: boolean }>();
  const clusters: Cluster[] = sized.map((c, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cellX = left + colWidth.slice(0, col).reduce((a, b) => a + b, 0) + CLUSTER_GAP * col;
    const cellY = top + rowHeight.slice(0, row).reduce((a, b) => a + b, 0) + CLUSTER_GAP * row;
    const x = cellX + colWidth[col] / 2;
    const y = cellY + TITLE_SPACE + (rowHeight[row] - TITLE_SPACE) / 2;
    const n = c.ids.length;
    // Two members sit side by side; larger groups start at the top of the ring.
    const start = n === 2 ? Math.PI : -Math.PI / 2;
    c.ids.forEach((id, j) => {
      const angle = start + (j * 2 * Math.PI) / n;
      positions.set(id, { x: x + c.radius * Math.cos(angle), y: y + c.radius * Math.sin(angle), labelsAbove: n > 2 && Math.sin(angle) < -0.3 });
    });
    return { ...c, x, y };
  });

  return { positions, clusters, width, height };
}

export function TopologyView({ nodes, groups, links, selectedId, camera, setCamera, onSelect, onNodeContextMenu }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; camera: TopologyCamera; moved: boolean; pointerId: number; scale: number } | null>(null);
  const lastDragEnd = useRef(0);
  const { positions, clusters, width, height } = layout(nodes, groups);
  const size = useRef({ width, height });
  size.current = { width, height };

  // Converts a client point to SVG user coordinates (accounts for viewBox scaling).
  const toSvg = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return { x: size.current.width / 2, y: size.current.height / 2 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  const zoomAround = (factor: number, point = { x: size.current.width / 2, y: size.current.height / 2 }) => {
    setCamera((c) => {
      const k = clampK(c.k * factor);
      const ratio = k / c.k;
      return { k, x: point.x - (point.x - c.x) * ratio, y: point.y - (point.y - c.y) * ratio };
    });
  };

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoomAround(Math.exp(-event.deltaY * 0.0015), toSvg(event.clientX, event.clientY));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [setCamera]);

  const onPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    const ctm = svgRef.current?.getScreenCTM();
    drag.current = { x: event.clientX, y: event.clientY, camera, moved: false, pointerId: event.pointerId, scale: ctm ? ctm.a : 1 };
  };

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = event.clientX - d.x;
    const dy = event.clientY - d.y;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 3) return;
      d.moved = true;
      setDragging(true);
      svgRef.current?.setPointerCapture(d.pointerId);
    }
    setCamera({ ...d.camera, x: d.camera.x + dx / d.scale, y: d.camera.y + dy / d.scale });
  };

  const endDrag = () => {
    if (drag.current?.moved) lastDragEnd.current = performance.now();
    drag.current = null;
    setDragging(false);
  };

  const select = (id: string) => {
    if (performance.now() - lastDragEnd.current < 200) return;
    onSelect(id);
  };

  const groupColor = new Map(groups.map((g) => [g.id, g.color]));
  const ringColor = (node: TopologyNode) => (node.groupId && groupColor.get(node.groupId)) || UNASSIGNED_COLOR;

  return (
    <div className={`topology ${dragging ? 'is-dragging' : ''}`}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Network topology. Scroll to zoom, drag to pan."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        // The browser's own menu is never useful on the canvas.
        onContextMenu={(e) => e.preventDefault()}
      >
        <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.k})`}>
          {clusters.map((c) => (
            <g key={c.key} className="topology-cluster">
              <circle cx={c.x} cy={c.y} r={c.outer} fill={c.color} fillOpacity={c.grouped ? 0.06 : 0.03}
                stroke={c.color} strokeOpacity={0.45} strokeWidth={1.5} strokeDasharray={c.grouped ? undefined : '8 6'} vectorEffect="non-scaling-stroke" />
              <text x={c.x} y={c.y - c.outer - 16} textAnchor="middle" className="topology-cluster-label" fill={c.color}>
                {c.label} · {c.ids.length}
              </text>
            </g>
          ))}
          {links.map((link) => {
            const a = positions.get(link.from);
            const b = positions.get(link.to);
            if (!a || !b) return null;
            const hot = link.from === selectedId || link.to === selectedId;
            return (
              <line key={link.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={link.color}
                strokeWidth={hot ? 5 : 2.5} strokeOpacity={selectedId && !hot ? 0.3 : 0.75}
                strokeDasharray={link.dashed ? '10 8' : undefined} vectorEffect="non-scaling-stroke" />
            );
          })}
          {nodes.map((node) => {
            const p = positions.get(node.id)!;
            const selected = node.id === selectedId;
            return (
              <g
                key={node.id}
                className="topology-node"
                onClick={() => select(node.id)}
                onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onNodeContextMenu?.(node.id, e.clientX, e.clientY); }}
              >
                <title>{`${node.id} · ${node.label}`}</title>
                {selected && <circle cx={p.x} cy={p.y} r={46} fill="none" stroke="var(--text)" strokeWidth={3} />}
                <circle cx={p.x} cy={p.y} r={36} fill="var(--topology-edge)" stroke={ringColor(node)} strokeWidth={5} strokeDasharray={node.groupId ? undefined : '7 5'} />
                <circle cx={p.x} cy={p.y} r={13} fill={node.color} />
                <text x={p.x} y={p.labelsAbove ? p.y - 76 : p.y + 64} textAnchor="middle" className="topology-label">{node.id}</text>
                <text x={p.x} y={p.labelsAbove ? p.y - 56 : p.y + 84} textAnchor="middle" className="topology-sublabel">{node.label}</text>
              </g>
            );
          })}
        </g>
      </svg>

      <div className="overlay overlay-top-right" onPointerDown={(e) => e.stopPropagation()}>
        <div className="overlay-group column" role="group" aria-label="Zoom">
          <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => zoomAround(1.3)}>+</button>
          <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => zoomAround(1 / 1.3)}>−</button>
        </div>
        <div className="overlay-group">
          <button type="button" className="text" title="Reset view" onClick={() => setCamera(DEFAULT_TOPOLOGY_CAMERA)}>Reset</button>
        </div>
      </div>
      <div className="topology-readout mono">{camera.k.toFixed(2)}×</div>
    </div>
  );
}
