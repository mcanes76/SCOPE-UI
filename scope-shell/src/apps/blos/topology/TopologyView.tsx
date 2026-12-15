import { IconButton } from '../../../shared/ui/Tooltip';
/**
 * Full-panel network topology. Each set of connected nodes shares a bubble
 * across BLOS and Native-LOS links.
 *
 * Mouse: scroll wheel zooms around the pointer, drag pans, click selects a node,
 * right-click reports the node through onNodeContextMenu.
 * Click the canvas or press Escape to dismiss the selection.
 * Overlay buttons zoom in, zoom out and reset.
 */
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { nextIndex } from '../../../shared/ui/navigation';
import './TopologyView.css';

export interface TopologyNode {
  id: string;
  displayId?: string;
  hasActions?: boolean;
  nativeLosActive: boolean;
  hybrid: boolean;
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
  nativeLos: boolean;
  title: string;
}

interface Props {
  nodes: TopologyNode[];
  groups: TopologyGroup[];
  links: TopologyLink[];
  components: readonly ReadonlySet<string>[];
  selectedId: string | null;
  camera: TopologyCamera;
  setCamera: Dispatch<SetStateAction<TopologyCamera>>;
  onSelect: (id: string) => void;
  onDeselect: () => void;
  /** Right-click on a node. Coordinates are client (viewport) pixels for placing a menu. */
  onNodeContextMenu?: (id: string, clientX: number, clientY: number) => void;
}

export interface TopologyCamera { k: number; x: number; y: number }

const MIN_K = 0.5;
const MAX_K = 4;
export const DEFAULT_TOPOLOGY_CAMERA: TopologyCamera = { k: 1, x: 0, y: 0 };
const clampK = (k: number) => Math.max(MIN_K, Math.min(MAX_K, k));

const UNASSIGNED_COLOR = 'var(--muted)';
const nodeLabel = (node: TopologyNode) => node.nativeLosActive ? `${node.label} · Native-LOS` : node.label;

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
  labels: string[];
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
 * Lays out one cluster per connected component, plus a separate area for
 * nodes with no links. Each ring is
 * sized from its member count and label widths, each grid column and row is
 * sized from the clusters in it, and the canvas grows to fit.
 */
function layout(nodes: TopologyNode[], links: TopologyLink[], components: readonly ReadonlySet<string>[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const raw = components.filter((component) => component.size > 1).map((component) => {
    const ids = [...component];
    const componentLinks = links.filter((link) => component.has(link.from) && component.has(link.to));
    const ordered = [...componentLinks].sort((a, b) => Number(a.nativeLos) - Number(b.nativeLos));
    return {
      key: ids[0], ids, labels: [...new Set(ordered.map((link) => link.title))],
      color: ordered[0]?.color ?? UNASSIGNED_COLOR, grouped: true,
    };
  });
  const isolated = components.filter((component) => component.size === 1).flatMap((component) => [...component]);
  if (isolated.length) raw.push({ key: 'unlinked', labels: ['No reported links'], color: UNASSIGNED_COLOR, grouped: false, ids: isolated });

  const sized = raw.map((c) => {
    const longest = Math.max(0, ...c.ids.map((id) => {
      const node = byId.get(id);
      return node ? nodeLabel(node).length : 0;
    }));
    const spacing = Math.max(MIN_NODE_SPACING, longest * CHAR_WIDTH + 70);
    const radius = ringRadius(c.ids.length, spacing);
    const titleWidth = Math.max(0, ...c.labels.map((label) => label.length * 12));
    const titleSpace = Math.max(TITLE_SPACE, c.labels.length * 22 + 16);
    return { ...c, radius, titleSpace, outer: Math.max(radius + CLUSTER_PADDING, titleWidth / 2 + 10) };
  });

  const count = sized.length;
  const cols = Math.max(1, Math.min(count, Math.round(Math.sqrt(count * 1.5))));
  const rows = Math.max(1, Math.ceil(count / cols));
  const colWidth = Array.from({ length: cols }, (_, c) => Math.max(0, ...sized.filter((_, i) => i % cols === c).map((x) => x.outer * 2)));
  const rowHeight = Array.from({ length: rows }, (_, r) => Math.max(0, ...sized.filter((_, i) => Math.floor(i / cols) === r).map((x) => x.outer * 2 + x.titleSpace)));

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
    const y = cellY + c.titleSpace + (rowHeight[row] - c.titleSpace) / 2;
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

export function TopologyView({ nodes, groups, links, components, selectedId, camera, setCamera, onSelect, onDeselect, onNodeContextMenu }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [focusedNode, setFocusedNode] = useState<string>();
  const tabStop = nodes.some(node => node.id === focusedNode) ? focusedNode
    : nodes.some(node => node.id === selectedId) ? selectedId : nodes[0]?.id;
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; camera: TopologyCamera; moved: boolean; pointerId: number; scale: number } | null>(null);
  const lastDragEnd = useRef(-Infinity);
  const { positions, clusters, width, height } = useMemo(() => layout(nodes, links, components), [nodes, links, components]);
  const selectedComponent = selectedId ? components.find((component) => component.has(selectedId)) : undefined;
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

  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && svgRef.current?.getClientRects().length
        && !(event.target instanceof Element && event.target.closest('dialog'))) onDeselect();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDeselect, selectedId]);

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

  const select = (id: string | null) => {
    if (performance.now() - lastDragEnd.current < 200) return;
    if (id === null || id === selectedId) onDeselect();
    else onSelect(id);
  };

  const groupColor = new Map(groups.map((g) => [g.id, g.color]));
  const ringColor = (node: TopologyNode) => (node.groupId && groupColor.get(node.groupId)) || UNASSIGNED_COLOR;

  return (
    <div className={`topology ${dragging ? 'is-dragging' : ''}`}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label="Network topology. Arrow keys move between nodes. Enter selects. Shift+F10 opens node actions."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClick={() => select(null)}
        // The browser's own menu is never useful on the canvas.
        onContextMenu={(e) => e.preventDefault()}
      >
        <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.k})`}>
          {clusters.map((c) => (
            <g key={c.key} className="topology-cluster" data-node-count={c.ids.length}>
              <circle cx={c.x} cy={c.y} r={c.outer} fill={c.color} fillOpacity={c.grouped ? 0.06 : 0.03}
                stroke={c.color} strokeOpacity={0.45} strokeWidth={1.5} strokeDasharray={c.grouped ? undefined : '8 6'} vectorEffect="non-scaling-stroke" />
              {c.labels.map((label, index) => (
                <text key={label} x={c.x} y={c.y - c.outer - 16 - (c.labels.length - index - 1) * 22}
                  textAnchor="middle" className="topology-cluster-label" fill={c.color}>{label}</text>
              ))}
            </g>
          ))}
          {[...links].sort((a, b) => Number(a.nativeLos) - Number(b.nativeLos)).map((link) => {
            const a = positions.get(link.from);
            const b = positions.get(link.to);
            if (!a || !b) return null;
            const hot = link.from === selectedId || link.to === selectedId;
            return (
              <line key={link.id} data-layer={link.nativeLos ? 'native-los' : 'blos'} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={link.color}
                strokeWidth={link.nativeLos ? (hot ? 3 : 2) : (hot ? 6 : 3.5)} strokeOpacity={selectedComponent && !selectedComponent.has(link.from) ? 0.3 : 0.85}
                strokeDasharray={link.nativeLos ? undefined : '10 8'} vectorEffect="non-scaling-stroke">
                <title>{link.title}</title>
              </line>
            );
          })}
          {nodes.map((node, index) => {
            const p = positions.get(node.id)!;
            const selected = node.id === selectedId;
            const actions = node.hasActions && !!onNodeContextMenu;
            return (
              <g
                key={node.id}
                className="topology-node"
                role="button"
                aria-label={`${node.displayId ?? node.id}, ${nodeLabel(node)}`}
                aria-pressed={selected}
                aria-haspopup={actions ? 'menu' : undefined}
                aria-keyshortcuts={actions ? 'Shift+F10' : undefined}
                tabIndex={tabStop === node.id ? 0 : -1}
                onFocus={event => {
                  setFocusedNode(node.id);
                  if (!event.currentTarget.matches(':focus-visible')) return;
                  const x = p.x * camera.k + camera.x;
                  const y = p.y * camera.k + camera.y;
                  if (x < 0 || x > width || y < 0 || y > height) {
                    setCamera({ ...camera, x: width / 2 - p.x * camera.k, y: height / 2 - p.y * camera.k });
                  }
                }}
                onKeyDown={event => {
                  if (event.altKey || event.ctrlKey || event.metaKey) return;
                  const axis = event.key === 'ArrowUp' || event.key === 'ArrowDown' ? 'vertical' : 'horizontal';
                  const next = nextIndex(event.key, index, nodes.length, axis);
                  if (next !== null) {
                    event.preventDefault();
                    svgRef.current?.querySelectorAll<SVGGElement>('.topology-node')[next]?.focus({ preventScroll: true });
                  } else if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    if (!event.repeat) select(node.id);
                  } else if (actions && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
                    event.preventDefault();
                    const rect = event.currentTarget.getBoundingClientRect();
                    onNodeContextMenu?.(node.id, rect.left + rect.width / 2, rect.top + rect.height / 2);
                  }
                }}
                onClick={(event) => { event.stopPropagation(); select(node.id); }}
                onContextMenu={event => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (!actions) return;
                  event.currentTarget.focus({ preventScroll: true });
                  onNodeContextMenu?.(node.id, event.clientX, event.clientY);
                }}
              >
                <title>{`${node.displayId ?? node.id} · ${node.label}${node.hybrid ? ' · Hybrid: BLOS and Native-LOS active' : node.nativeLosActive ? ' · Native-LOS active' : ''}`}</title>
                {selected && <circle cx={p.x} cy={p.y} r={node.hybrid ? 50 : 46} fill="none" stroke="var(--text)" strokeWidth={3} />}
                {node.hybrid && <circle className="topology-hybrid-ring" cx={p.x} cy={p.y} r={44} fill="none" stroke="var(--accent)" strokeWidth={3} />}
                <circle cx={p.x} cy={p.y} r={36} fill="var(--topology-edge)" stroke={ringColor(node)} strokeWidth={5} strokeDasharray={node.groupId ? undefined : '7 5'} />
                <circle cx={p.x} cy={p.y} r={13} fill={node.color} />
                <text x={p.x} y={p.labelsAbove ? p.y - 76 : p.y + 64} textAnchor="middle" className="topology-label">{node.displayId ?? node.id}</text>
                <text x={p.x} y={p.labelsAbove ? p.y - 56 : p.y + 84} textAnchor="middle" className="topology-sublabel">{nodeLabel(node)}</text>
              </g>
            );
          })}
        </g>
      </svg>

      <div className="overlay overlay-top-right" onPointerDown={(e) => e.stopPropagation()}>
        <div className="overlay-group column" role="group" aria-label="Zoom">
          <IconButton label="Zoom in" onClick={() => zoomAround(1.3)}>+</IconButton>
          <IconButton label="Zoom out" onClick={() => zoomAround(1 / 1.3)}>−</IconButton>
        </div>
        <div className="overlay-group">
          <button type="button" className="text" title="Reset view" onClick={() => setCamera(DEFAULT_TOPOLOGY_CAMERA)}>Reset</button>
        </div>
      </div>
      <div className="topology-readout mono">{camera.k.toFixed(2)}×</div>
    </div>
  );
}
