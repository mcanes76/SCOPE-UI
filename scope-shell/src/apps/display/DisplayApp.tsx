import { useEffect, useMemo, useRef, useState } from 'react';
import { API_MODE } from '../../api/client';
import type { ScopeAppProps } from '../../shell/contracts';
import { useAppView } from '../../shared/appView';
import { nativeLosNetworkNames, NATIVE_LOS_LINK_COLOR, useConnectivity } from '../../shared/api/network';
import { isHybridNode, useNodes } from '../../shared/api/nodes';
import { groupColor } from '../../shared/groupColors';
import { statusColor, statusWord } from '../../shared/status';
import { Button, DataTable, ConnectionLegend, LayerBadge, QueryGate, StatusTag, Tabs, TabPanel, useTabs } from '../../shared/ui';
import { Globe, type GlobeArc, type GlobeHandle, type GlobeMarker, type GlobeProps, type GlobeView } from './globe';

type Tab = 'globe' | 'inventory';
interface DisplayView {
  tab: Tab;
  selectedId: string | null;
  camera: GlobeView;
  showArcs: boolean;
  showLabels: boolean;
  showCountryBorders: boolean;
  showStateBorders: boolean;
  showRivers: boolean;
  showRoads: boolean;
}

const INITIAL_VIEW: GlobeView = API_MODE === 'mock'
  ? { lat: 34.0, lon: -84.3, zoom: 8 }
  : { lat: 30.5, lon: -86, zoom: 4.2 };
const NATIVE_LOS_FOCUS_ZOOM = 140;

export default function DisplayApp({ shell, viewTransfer }: ScopeAppProps) {
  const initial = viewTransfer?.initialState as DisplayView | undefined;
  const globe = useRef<GlobeHandle>(null);
  const nodes = useNodes();
  // Same connectivity as BLOS. The globe draws links with positions at both ends.
  const connectivity = useConnectivity();
  const [tab, setTab] = useState<Tab>(initial?.tab ?? 'globe');
  const tabs = useTabs(tab);
  const [selectedId, setSelectedId] = useState<string | null>(initial?.selectedId ?? null);
  const [focus, setFocus] = useState<GlobeProps['focus']>(null);
  const [showArcs, setShowArcs] = useState(initial?.showArcs ?? true);
  const [showLabels, setShowLabels] = useState(initial?.showLabels ?? true);
  const [showCountryBorders, setShowCountryBorders] = useState(initial?.showCountryBorders ?? true);
  const [showStateBorders, setShowStateBorders] = useState(initial?.showStateBorders ?? true);
  const [showRivers, setShowRivers] = useState(initial?.showRivers ?? false);
  const [showRoads, setShowRoads] = useState(initial?.showRoads ?? false);

  useAppView(viewTransfer, () => ({
    state: {
      tab, selectedId, showArcs, showLabels, showCountryBorders, showStateBorders, showRivers, showRoads,
      camera: globe.current?.getView() ?? { ...(initial?.camera ?? INITIAL_VIEW), ...focus },
    } satisfies DisplayView,
  }));

  const nodeList = nodes.data ?? [];
  const selected = nodeList.find((n) => n.id === selectedId) ?? null;

  const markers = useMemo<GlobeMarker[]>(
    () => nodeList.map((n) => ({
      id: n.id, lat: n.lat, lon: n.lon, label: n.label, color: statusColor[n.status], nativeLosActive: n.layers?.nativeLos === true, hybrid: isHybridNode(n),
    })),
    [nodeList],
  );
  const groups = connectivity.data?.groups ?? [];
  const arcs = useMemo(() => {
    const byId = new Map(nodeList.map((n) => [n.id, n]));
    const index = new Map((connectivity.data?.groups ?? []).map((g, i) => [g.id, i]));
    return (connectivity.data?.links ?? []).flatMap((l) => {
      const a = byId.get(l.from);
      const b = byId.get(l.to);
      if (!a || !b) return [];
      return [{
        id: l.id, from: a, to: b,
        nativeLos: l.layer === 'nativeLos',
        color: l.layer === 'nativeLos' ? NATIVE_LOS_LINK_COLOR : groupColor(index.get(l.groupId) ?? 0),
      }];
    }) satisfies GlobeArc[];
  }, [nodeList, connectivity.data]);
  const groupOf = (nodeId: string) => groups.find((g) => g.members.includes(nodeId));
  const selectedLinks = (connectivity.data?.links ?? []).filter((link) => link.from === selectedId || link.to === selectedId);

  useEffect(() => {
    if (nodes.isError || connectivity.isError) {
      shell.setStatus({ level: 'unavailable', summary: nodes.isError ? 'Could not load node data' : 'Could not load connections' });
      return;
    }
    if (!nodes.data || !connectivity.data) {
      shell.setStatus({ level: 'initializing', summary: 'Waiting for application data' });
      return;
    }
    const attention = nodes.data.filter((n) => n.status !== 'ready').length;
    shell.setStatus({
      dataUpdatedAt: Math.max(nodes.updatedAt ?? 0, connectivity.updatedAt ?? 0),
      level: attention ? 'warning' : 'ready',
      summary: `${nodes.data.length} nodes · ${arcs.length} connections`,
      details: {
        'Selected node': selectedId ?? 'None',
        'Nodes needing attention': attention,
        Connections: arcs.length,
      },
    });
  }, [shell, nodes.updatedAt, connectivity.updatedAt, nodes.data, nodes.isError, arcs.length, connectivity.data, connectivity.isError, selectedId]);

  const select = (id: string, recenter = true, minimumZoom?: number) => {
    setSelectedId(id);
    const node = nodeList.find((n) => n.id === id);
    if (!node || !recenter) return;
    const view = globe.current?.getView() ?? initial?.camera ?? INITIAL_VIEW;
    setFocus({ lat: node.lat, lon: node.lon, ...(minimumZoom ? { zoom: Math.max(view.zoom, minimumZoom) } : {}) });
  };

  const retryNodes = () => {
    void nodes.refetch();
    if (connectivity.isError) void connectivity.refetch();
  };

  return (
    <div className="app-root">
      <Tabs<Tab> label="Display views" {...tabs} items={[{ id: 'globe', label: 'Globe' }, { id: 'inventory', label: 'Node Inventory' }]} onChange={setTab} />

      {/* Both tabs stay mounted so the camera keeps its position. */}
      <TabPanel {...tabs} name="globe" className="dark-visualization">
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
            showRivers={showRivers}
            showRoads={showRoads}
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
              <label title="Major rivers worldwide, with local streams in Florida"><input type="checkbox" checked={showRivers} onChange={(e) => setShowRivers(e.target.checked)} />Rivers</label>
              <label title="Major roads worldwide"><input type="checkbox" checked={showRoads} onChange={(e) => setShowRoads(e.target.checked)} />Roads</label>
            </div>
            <span className="overlay-hint">Drag to rotate · scroll to zoom · click a node</span>
            {showArcs && <ConnectionLegend />}
            {connectivity.isError && (
              <div className="overlay-error actions">
                <span role="status">Could not load connections.</span>
                <Button small onClick={() => void connectivity.refetch()}>Retry connections</Button>
              </div>
            )}
          </div>
          {selected && (
            <div className="overlay overlay-bottom-left">
              <div className="overlay-card">
                <h4>{selected.id} · {selected.label}</h4>
                <dl className="kv">
                  <dt>Status</dt><dd><StatusTag level={selected.status} /></dd>
                  <dt>BLOS</dt><dd><LayerBadge active={selected.layers?.blos} /></dd>
                  <dt>Native-LOS</dt><dd><LayerBadge active={selected.layers?.nativeLos} /></dd>
                  <dt>Latitude</dt><dd className="mono">{selected.lat.toFixed(2)}°</dd>
                  <dt>Longitude</dt><dd className="mono">{selected.lon.toFixed(2)}°</dd>
                  <dt>Group</dt><dd>{groupOf(selected.id)?.name ?? 'Unassigned'}</dd>
                  <dt>BLOS links</dt><dd className="mono">{selectedLinks.filter((link) => link.layer !== 'nativeLos').length}</dd>
                  <dt>Native-LOS networks</dt><dd>{nativeLosNetworkNames(selectedLinks).join(', ') || '—'}</dd>
                </dl>
              </div>
            </div>
          )}
        </QueryGate>
      </TabPanel>

      <TabPanel {...tabs} name="inventory" className="scroll">
        <QueryGate loading={nodes.isLoading} error={nodes.error} onRetry={retryNodes}>
          <div className="app-body">
            <DataTable label="Node inventory" empty="No nodes in the inventory."
              columns={['Node', 'Latitude', 'Longitude', 'Status', 'Native-LOS', 'Action']}>
              {nodeList.map((n) => (
                <tr key={n.id} className={`selectable ${n.id === selectedId ? 'selected' : ''}`} onClick={() => select(n.id, false)}>
                  <td>
                    <button className="node-select" type="button" aria-pressed={n.id === selectedId}
                      onClick={event => { event.stopPropagation(); select(n.id, false); }}>
                      <strong>{n.id}</strong><small>{n.label}</small>
                    </button>
                  </td>
                  <td className="mono">{n.lat.toFixed(2)}°</td>
                  <td className="mono">{n.lon.toFixed(2)}°</td>
                  <td><StatusTag level={n.status}>{statusWord[n.status]}</StatusTag></td>
                  <td><LayerBadge active={n.layers?.nativeLos} /></td>
                  <td>
                    <Button small variant="action" className="action-purple" aria-label={`Center on globe: ${n.id}`} onClick={(e) => {
                      e.stopPropagation();
                      select(n.id, true, n.layers?.nativeLos ? NATIVE_LOS_FOCUS_ZOOM : undefined);
                      setTab('globe');
                      shell.logEvent(`Display: centered on ${n.id}.`);
                    }}>
                      Center on globe
                    </Button>
                  </td>
                </tr>
              ))}
            </DataTable>
            <p className="note">Display draws connections from BLOS topology when both nodes have positions in the node inventory.</p>
          </div>
        </QueryGate>
      </TabPanel>
    </div>
  );
}
