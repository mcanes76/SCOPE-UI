import { useEffect, useMemo, useRef, useState } from 'react';
import type { ScopeAppProps } from '../../shell/contracts';
import { useAppView } from '../../shared/appView';
import { useConnectivity } from '../../shared/api/network';
import { useNodes } from '../../shared/api/nodes';
import { groupColor } from '../../shared/groupColors';
import { statusColor, statusWord } from '../../shared/status';
import { QueryGate, StatusTag, Tabs } from '../../shared/ui';
import { Globe, type GlobeArc, type GlobeHandle, type GlobeMarker, type GlobeView } from './globe';

type Tab = 'globe' | 'inventory';
interface DisplayView {
  tab: Tab;
  selectedId: string | null;
  camera: GlobeView;
  showArcs: boolean;
  showLabels: boolean;
  showCountryBorders: boolean;
  showStateBorders: boolean;
}

const INITIAL_VIEW: GlobeView = { lat: 30.5, lon: -86, zoom: 4.2 };

export default function DisplayApp({ shell, viewTransfer }: ScopeAppProps) {
  const initial = viewTransfer?.initialState as DisplayView | undefined;
  const globe = useRef<GlobeHandle>(null);
  const nodes = useNodes();
  // Same connectivity as the BLOS topology: links between members of the same group.
  const connectivity = useConnectivity();
  const [tab, setTab] = useState<Tab>(initial?.tab ?? 'globe');
  const [selectedId, setSelectedId] = useState<string | null>(initial?.selectedId ?? null);
  const [focus, setFocus] = useState<{ lat: number; lon: number } | null>(null);
  const [showArcs, setShowArcs] = useState(initial?.showArcs ?? true);
  const [showLabels, setShowLabels] = useState(initial?.showLabels ?? true);
  const [showCountryBorders, setShowCountryBorders] = useState(initial?.showCountryBorders ?? true);
  const [showStateBorders, setShowStateBorders] = useState(initial?.showStateBorders ?? true);

  useAppView(viewTransfer, () => ({
    state: {
      tab, selectedId, showArcs, showLabels, showCountryBorders, showStateBorders,
      camera: globe.current?.getView() ?? { ...(initial?.camera ?? INITIAL_VIEW), ...focus },
    } satisfies DisplayView,
  }));

  const nodeList = nodes.data ?? [];
  const selected = nodeList.find((n) => n.id === selectedId) ?? null;

  const markers = useMemo<GlobeMarker[]>(
    () => nodeList.map((n) => ({ id: n.id, lat: n.lat, lon: n.lon, label: n.label, color: statusColor[n.status] })),
    [nodeList],
  );
  const groups = connectivity.data?.groups ?? [];
  const links = connectivity.data?.links ?? [];
  const arcs = useMemo<GlobeArc[]>(() => {
    const byId = new Map(nodeList.map((n) => [n.id, n]));
    const index = new Map((connectivity.data?.groups ?? []).map((g, i) => [g.id, i]));
    return (connectivity.data?.links ?? []).flatMap((l) => {
      const a = byId.get(l.from);
      const b = byId.get(l.to);
      return a && b ? [{ id: l.id, from: a, to: b, color: groupColor(index.get(l.groupId) ?? 0) }] : [];
    });
  }, [nodeList, connectivity.data]);
  const groupOf = (nodeId: string) => groups.find((g) => g.members.includes(nodeId));

  useEffect(() => {
    if (nodes.isError || connectivity.isError) {
      shell.setStatus({ level: 'unavailable', summary: nodes.isError ? 'Could not load node data' : 'Could not load connections' });
      return;
    }
    if (!nodes.data) return;
    const attention = nodes.data.filter((n) => n.status !== 'ready').length;
    shell.setStatus({
      level: attention ? 'warning' : 'ready',
      summary: `${nodes.data.length} nodes · ${links.length} connections`,
      details: {
        'Selected node': selectedId ?? 'None',
        'Nodes needing attention': attention,
        Connections: links.length,
      },
    });
  }, [shell, nodes.data, nodes.isError, links.length, connectivity.isError, selectedId]);

  const select = (id: string, recenter = true) => {
    setSelectedId(id);
    const node = nodeList.find((n) => n.id === id);
    if (node && recenter) setFocus({ lat: node.lat, lon: node.lon });
  };

  const retryNodes = () => {
    void nodes.refetch();
    if (connectivity.isError) void connectivity.refetch();
  };

  return (
    <div className="app-root">
      <Tabs<Tab> items={[{ id: 'globe', label: 'Globe' }, { id: 'inventory', label: 'Node Inventory' }]} value={tab} onChange={setTab} />

      {/* Both tabs stay mounted so the camera keeps its position. */}
      <div className="tab-panel dark-visualization" hidden={tab !== 'globe'}>
        <QueryGate loading={nodes.isLoading} error={nodes.error} onRetry={retryNodes}>
          <Globe
            ref={globe}
            markers={markers}
            arcs={arcs}
            selectedId={selectedId}
            onSelect={(id) => select(id)}
            showArcs={showArcs}
            showLabels={showLabels}
            showCountryBorders={showCountryBorders}
            showStateBorders={showStateBorders}
            initialView={INITIAL_VIEW}
            restoredView={initial?.camera}
            focus={focus}
          />
          <div className="overlay overlay-top-left">
            <div className="overlay-toggles globe-toggles">
              <label><input type="checkbox" checked={showArcs} onChange={(e) => setShowArcs(e.target.checked)} />Connections</label>
              <label><input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} />Labels</label>
              <label><input type="checkbox" checked={showCountryBorders} onChange={(e) => setShowCountryBorders(e.target.checked)} />Country borders</label>
              <label title="Shown at 3.5× zoom and closer"><input type="checkbox" checked={showStateBorders} onChange={(e) => setShowStateBorders(e.target.checked)} />States / provinces</label>
            </div>
            <span className="overlay-hint">Drag to rotate · scroll to zoom · click a node</span>
            {connectivity.isError && (
              <div className="overlay-error actions">
                <span role="status">Could not load connections.</span>
                <button className="btn small" type="button" onClick={() => void connectivity.refetch()}>Retry connections</button>
              </div>
            )}
          </div>
          {selected && (
            <div className="overlay overlay-bottom-left">
              <div className="overlay-card">
                <h4>{selected.id} · {selected.label}</h4>
                <dl className="kv">
                  <dt>Status</dt><dd><StatusTag level={selected.status} /></dd>
                  <dt>Latitude</dt><dd className="mono">{selected.lat.toFixed(2)}°</dd>
                  <dt>Longitude</dt><dd className="mono">{selected.lon.toFixed(2)}°</dd>
                  <dt>Group</dt><dd>{groupOf(selected.id)?.name ?? 'Unassigned'}</dd>
                  <dt>Connections</dt><dd className="mono">{links.filter((l) => l.from === selected.id || l.to === selected.id).length}</dd>
                </dl>
              </div>
            </div>
          )}
        </QueryGate>
      </div>

      <div className="tab-panel scroll" hidden={tab !== 'inventory'}>
        <QueryGate loading={nodes.isLoading} error={nodes.error} onRetry={retryNodes}>
          <div className="app-body">
            <div className="table-wrap">
              <table>
                <thead><tr><th>Node</th><th>Latitude</th><th>Longitude</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {nodeList.map((n) => (
                    <tr key={n.id} className={`selectable ${n.id === selectedId ? 'selected' : ''}`} onClick={() => select(n.id, false)}>
                      <td><strong>{n.id}</strong><small>{n.label}</small></td>
                      <td className="mono">{n.lat.toFixed(2)}°</td>
                      <td className="mono">{n.lon.toFixed(2)}°</td>
                      <td><StatusTag level={n.status}>{statusWord[n.status]}</StatusTag></td>
                      <td>
                        <button className="btn small action action-purple" type="button" onClick={(e) => { e.stopPropagation(); select(n.id); setTab('globe'); shell.logEvent(`Display: centered on ${n.id}.`); }}>
                          Center on globe
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="note">Node positions come from GET /nodes. Connections come from GET /network/connectivity, the same links the BLOS topology shows.</p>
          </div>
        </QueryGate>
      </div>
    </div>
  );
}
