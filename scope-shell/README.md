# SCOPE shell

React + TypeScript + Vite front end for SCOPE. The shell is the container: header, application navigation on the left, the active application in the middle, and a status pane on the right. It ships with three applications: BLOS, Display and Sensor Calibration.

The look follows the DISCO reference in `../_Architecture/SCOPE-Operator-Standalone-DISCO.html`. The full architecture and developer notes are in `../_Architecture/SCOPE-Reference-Architecture.html` (open it in a browser; it has an Architecture tab and a Developer Notes tab). This README is the short version. When the two disagree, fix both.

## Prerequisites

- **Node.js 22.12 or later** (current LTS recommended), which includes npm 10 or later. `package.json` declares `"engines": { "node": ">=22.12.0" }`. Vite 8 itself also accepts Node 20.19, but Node 20 is end of life and the project is not tested on it.
- **Git**, to clone the repo and reset the mock data (`git checkout -- mock-api`).
- **A current browser**: Microsoft Edge or Google Chrome (Firefox and Safari also work).
- Access to the npm registry (or your npm mirror) for the first `npm install`. The mock setup then runs without public network access. Vite serves the WorldWind SDK and basemap with SCOPE.

No global packages are needed. Vite and TypeScript are installed into the project by `npm install`.

## Run it

```bash
npm install            # or npm ci for an exact, clean install
npm run dev            # http://localhost:5173, mock API on /api backed by mock-api/*.json
npm run dev:live       # same app, /api forwarded to the real REST service (uses .env.live)
npm run check          # typecheck + boundary check (no build)
npm run test:resources # shared read, retry, write refresh and polling regression tests
npm run build          # check + production build into dist/
npm run preview        # serve the production build (no mock API, needs a real API)
```

`npm run typecheck` and `npm run check:boundaries` run the two halves of `check` on their own.

If port 5173 is taken, Vite picks the next free port and prints it.

Resource tests use Node's built-in test runner. Check UI changes in the browser as well.

## Appearance

Use the compact **Dark / Light** dropdown in the top-right header. Dark uses the DISCO palette and is the default. Light uses light-gray panels, medium-gray app borders, and blue accents from the Design Studio Civic Neutral Blue mock-up. The BLOS Network Topology and Display Globe retain the DISCO palette inside their viewports, including their controls and overlays. The preference is saved in browser storage and shared by the shell, standalone apps, and open pop-outs on the same origin.

## Production deployment

Serve `dist/` from the site root. Serve `standalone.html`, `scope-apps.json`, and the files under `assets/`, `imagery/`, `geodata/`, and `licenses/` directly. Configure `/apps/<id>` to return `index.html` so direct links and page reloads work. Serve API responses separately. A missing `scope-apps.json` should return HTTP 404 so the shell can use its bundled defaults.

The production build needs a REST backend. Set `VITE_API_MODE=live` at build time for the live data-source label. The default API URL is the same-origin `/api`. To use another URL, set `VITE_API_BASE_URL` at build time and configure the backend for browser access from the deployment origin. The globe's SDK and data are served with SCOPE, so globe rendering requires no public map service.

### Release verification

Run `npm run test:resources` and `npm run build`. Use a disposable copy of the mock data for checks that write to the API.

- Open `/apps/display` directly, switch apps, and use Back and Forward. Check that enabled apps report status in the background and keep their state when revisited.
- Reorder and disable apps through `scope-apps.json`. Return focus to the shell and check the navigation and status count. Open each `standalone.html?app=<id>` entry directly to check that it runs only the selected app.
- Pop out Display with a changed camera and Calibration with a draft. Change the view or draft in the pop-out, return to the shell, and verify that it picked up where you left off. Save a BLOS or Calibration change and verify that another same-origin window refreshes its data.
- With public network requests blocked, open Display and verify imagery at close zoom, both border toggles, and marker selection. Switch tabs and apps and check that the globe restores its view.
- Change a BLOS membership and verify that the topology and Display's connections both update without a page reload. Check Calibration read and write feedback, and verify recovery after a failed system status poll.

## Application registration

The shell discovers bundled apps through their manifests. To enable, disable, or reorder them for a deployment, edit `public/scope-apps.json` in development or replace `scope-apps.json` beside `index.html` in the deployed output. For example, this puts Display first and disables Calibration in the shell.

```json
{
  "apps": {
    "display": { "order": 5 },
    "calibration": { "enabled": false }
  }
}
```

Unlisted apps use their manifest order and are enabled by default. The shell reads the file at startup and when its window regains focus. Ranking uses the lowest order first, then the app name. If the active app is disabled, the first enabled app opens. Reordering keeps enabled apps mounted. Disabling an app unmounts it, clears its status, and cancels any open confirmation it owns. Configuration errors appear in Recent activity. A failed read keeps the last valid list, or uses the bundled defaults on first load. A missing file uses the bundled defaults.

### Standalone apps

Open `/standalone.html?app=blos`, `/standalone.html?app=display`, or `/standalone.html?app=calibration`. Each URL runs one app with its own React root, page-local resource cache, status, and confirmation dialog. `/standalone.html` lists the available apps. Standalone entries use the same REST configuration as the shell. `scope-apps.json` controls shell visibility. Authorization belongs to the API or deployment host.

### Pop out and return

**Pop out** in the application header opens that standalone app in a separate browser window. Keep both windows on the same origin and allow pop-ups for SCOPE. Once connected, the pop-out owns the app's view and unsaved edits. The shell shows a placeholder with **Focus pop-out**. **Return to shell** brings back the current state and closes the pop-out. Closing the pop-out directly restores its last captured state in the shell. If the browser blocks the pop-out, editing continues in the shell.

Display carries its active tab, selection, camera, and overlay toggles. BLOS carries its tab, selections, topology camera, and unfinished group edits. Calibration carries the selected sensor and its outstanding drafts, including their original revisions. Wait for an in-progress write to complete before transferring. Draft checkpoints live in memory while the shell or the pop-out is open. Save your work before closing both windows.

Completed BLOS writes trigger a refresh of group and connectivity data in other same-origin SCOPE windows. Calibration writes refresh the sensor list. This also works for independently opened standalone pages. Each editor retains its own draft unless it is transferred through the managed pop-out.

## API calls and mock data

Every application talks to a REST API through `src/api/client.ts`:

```ts
api.get<NodeRecord[]>('/nodes');
api.post('/blos/groups', { name: 'Group 04' });
```

Each endpoint that supplies UI data has a shared resource in its API module. Components subscribe through React's `useSyncExternalStore`. Matching reads in one page share a request and reuse data for 30 seconds when a subscriber mounts. Failed reads retry once, and views can expose a manual retry. The header and status pane share one 30-second status poll while the page is visible.

After a successful BLOS write, the group list and the connectivity resource refresh. BLOS topology and Display draw from the same connectivity snapshot. Calibration publishes the returned sensor record to its resource immediately. An older in-flight read cannot replace data after a write. Writes run once per action and keep their existing pending and error feedback.

`VITE_API_MODE` decides who answers:

| Mode | Behavior |
| --- | --- |
| `mock` (default, `.env`) | The Vite dev server answers `/api` itself (`scripts/mockApiPlugin.ts`), using the JSON files in `mock-api/` as its database. |
| `live` (`.env.live`) | `npm run dev:live` turns the mock off and forwards `/api` to `VITE_API_PROXY_TARGET` (`http://localhost:8080` in `.env.live`). If that variable is empty, nothing is forwarded. |

In both modes the browser makes real HTTP requests to `VITE_API_BASE_URL` (default `/api`), so the network tab looks the same and applications don't know which mode they are in. `VITE_` values are compiled into the bundle, so changing one for a production build means rebuilding.

`.env` and `.env.live` are committed. Put machine-specific values in `.env.local` or `.env.live.local`, which git ignores.

How the mock works:

- It runs in Node inside the dev server (`src/api/mock/server.ts`), not in the browser.
- A `GET` with no route returns the matching file: `GET /nodes` returns `mock-api/nodes.json`, and `GET /blos/groups` returns `mock-api/blos/groups.json`. A missing file is a `404`.
- Writes, and reads that are computed, are handled by `mock/routes.ts` files: one per application (`src/apps/<id>/mock/routes.ts`) and one for shared endpoints (`src/shared/mock/routes.ts`). They are found automatically. They validate the request the way the real API should and return the updated record or an error (`400`, `404`, `409`).
- A successful route always answers `200` with JSON. A write with no route is a `404`, a request body that is not valid JSON is a `400`, and an unexpected exception in a route is a `500`. Query strings are ignored.
- **Writes are saved to the JSON files**, like a real backend saving to its database. Data survives page reloads and dev-server restarts. Requests are handled one at a time, and each file is written to a temporary file and then renamed, so a write is never left half done.
- To reset the sample data, run `git checkout -- mock-api`. Don't commit data changed by test clicks unless you mean to change the seed data. To change the data, edit the files; no rebuild or restart is needed, and saving a data file does not reload the page.
- Edits to route code apply on the next request, without restarting the dev server.
- Each response waits 120–300 ms, so you can see loading states.
- The mock exists only in `npm run dev`. `npm run preview` and production builds need a real API.
- `mock-api/system/status.json` has `"connected": false`, so in mock mode the header reads "No system connection". That is expected.

### Endpoints the UI uses

These are the endpoints the real API needs to provide. The mock defines the request and response shapes, and the TypeScript types in each `api.ts` describe them. Paths in the last column are relative to `mock-api/`.

| Method | Path | Used by | Mock data, errors |
| --- | --- | --- | --- |
| GET | `/system/status` | Shell (header, status pane), polled every 30 s | `system/status.json` |
| GET | `/nodes` | BLOS, Display (node `status` is `ready` or `warning`) | `nodes.json` |
| GET | `/blos/groups` | BLOS | `blos/groups.json` |
| POST | `/blos/groups` `{ name }` | BLOS (create) | route. 400 invalid name, 409 duplicate name |
| POST | `/blos/groups/:groupId/members` `{ nodeId }` | BLOS (assign) | route. 404 unknown group or node, 409 node already in a group |
| DELETE | `/blos/groups/:groupId/members/:nodeId` | BLOS (leave) | route. 404 unknown group or not a member |
| PATCH | `/blos/groups/:groupId` `{ name }` | BLOS (rename) | route. 400 invalid name, 404 unknown group, 409 duplicate |
| DELETE | `/blos/groups/:groupId` | BLOS (delete) | route. 404 unknown group, 409 while the group has members |
| GET | `/network/connectivity` | BLOS topology, Display globe | route (derived from `blos/groups.json`) |
| GET | `/calibration/sensors` | Sensor Calibration (includes `alignmentState`: `aligned` or `out-of-alignment`) | `calibration/sensors.json` |
| POST | `/calibration/sensors/:id/read` | Sensor Calibration | route. 404 unknown sensor |
| PUT | `/calibration/sensors/:id/alignment` `{ values, expectedRevision }` | Sensor Calibration | route. 400 missing or out-of-range values, 404, 409 stale revision |
| POST | `/calibration/sensors/:id/restore` | Sensor Calibration | route. 404 unknown sensor |

Group names are 1–40 characters after trimming and unique ignoring case. Errors are expected as JSON `{ "message": "..." }` with a non-2xx status; the UI shows the message as is.

## Layout

```
scope-shell/
├─ .env, .env.live          API mode, base URL, live proxy target
├─ index.html               page shell; loads src/main.tsx
├─ standalone.html          single-app entry point
├─ public/                  scope-apps.json, favicon, imagery and geodata
├─ mock-api/                JSON files the mock API reads and writes
├─ scripts/
│  ├─ mockApiPlugin.ts      Vite plugin that serves the mock API on /api
│  └─ check-boundaries.mjs  import rules, run by check and build
└─ src/
   ├─ main.tsx              router and shell providers
   ├─ standalone.tsx        hosts one app with its own providers
   ├─ vite-env.d.ts         types for the VITE_ environment variables
   ├─ assets/               SCOPE logo used in the header
   ├─ api/
   │  ├─ client.ts          api.get/post/put/patch/delete (HTTP)
   │  ├─ dataChanges.ts     cross-window saved-data invalidation
   │  ├─ errors.ts          ApiError, errorMessage()
   │  ├─ resource.ts        cached reads, React subscriptions and polling
   │  ├─ useApiMutation.ts  async writes with pending state
   │  └─ mock/              mock REST server (runs in the dev server): file db + route matching
   ├─ shell/
   │  ├─ contracts.ts       ScopeAppManifest, ShellApi (the app contract)
   │  ├─ ScopeShell.tsx     routes, header and the overall grid
   │  ├─ AppNav.tsx         scrollable app list
   │  ├─ StatusPane.tsx     connection, inventory, active app status, events
   │  ├─ AppHost.tsx        mounts enabled apps, shows the active one
   │  ├─ popOutMessages.ts  same-origin handoff message contract
   │  ├─ useDetachedApps.ts manages pop-outs from the shell
   │  ├─ usePopOut.ts       connects the standalone window and returns its state
   │  ├─ ErrorBoundary.tsx  per-app crash screen with Reload application
   │  ├─ ConfirmDialog.tsx  the modal behind shell.confirm()
   │  ├─ SidePane.tsx       shared expand / collapse and drag-to-widen behavior
   │  ├─ usePaneState.ts    open/collapsed and width, saved to localStorage
   │  ├─ ShellContext.tsx   status, events, confirm dialog state
   │  ├─ useRegisteredApps.ts   loads and refreshes the enabled app list
   │  ├─ systemApi.ts       GET /system/status
   │  └─ icons.tsx          shell-only icons
   ├─ apps/
   │  ├─ registry.ts        discovers bundled manifests and resolves deployment overrides
   │  ├─ blos/              groups, discovery, full-panel topology/
   │  ├─ display/           globe/ (isolated component) and node inventory
   │  └─ calibration/       read, edit, validate and apply alignment
   ├─ shared/
   │  ├─ appView.ts         app snapshot registration for pop-outs
   │  ├─ api/               read-only services used by several apps (nodes, network)
   │  ├─ mock/routes.ts     mock handlers for shared endpoints
   │  ├─ ui/                StatusTag, Tabs, QueryGate, OverlayControls, ContextMenu
   │  ├─ status.ts          status levels, colors and words
   │  └─ groupColors.ts     group colors used by every app
   └─ theme/                appearance selector, Dark and Light tokens, shared styles
```

## Adding an application

1. Create `src/apps/<id>/manifest.ts`:

   ```ts
   import type { ScopeAppManifest } from '../../shell/contracts';
   import { MyIcon } from './icon';

   const manifest: ScopeAppManifest = {
     id: 'my-app',            // in the URL (/apps/my-app); don't change it after release
     name: 'My App',
     order: 40,               // BLOS 10, Display 20, Calibration 30
     identityColor: '#49E2CD',
     icon: MyIcon,
     load: () => import('./MyApp'),
   };
   export default manifest;
   ```

2. Add `icon.tsx`: a 24×24 outline SVG that takes `className` (default `'icon'`, so it picks up the shared stroke style).
3. Write `MyApp.tsx` with a default export that takes `{ shell }: ScopeAppProps`. Use `shell.setStatus(...)` to feed the status pane, `shell.logEvent(...)` for the activity list, and `shell.confirm(...)` for confirmations. An app that never calls `setStatus` is counted as Ready.
4. Put the app's endpoint calls in its own `api.ts`. Define a shared read with `createResource`, expose it through `useResource`, and use `useApiMutation` to track pending writes. Place endpoints used by multiple apps in `src/shared/api`. Add data files under `mock-api/<id>/` and `mock/routes.ts` for writes. Routes read and save data with `await db.read(...)` and `await db.write(...)`.
5. Add any new endpoints to the table above and to the endpoint table in the reference architecture.
6. Run `npm run check`.

The next build adds the app to the catalog and makes it available through the shell and `/standalone.html?app=<id>`. Enabled apps start in the background so they can publish health before anyone opens them. To remove an app from subsequent builds, remove its folder, mock data, and any deployment override for its ID.

To enable **Pop out** for an app, initialize its view from `viewTransfer.initialState` and register its current view with `useAppView` from `src/shared/appView.ts`. Include any drafts and report pending writes through the snapshot's `busy` flag. See [Managed pop-outs](../_Architecture/SCOPE-Reference-Architecture.html#d-pop-outs) for the handoff lifecycle.

## Boundaries

`npm run check:boundaries` (also run by `npm run build`) fails the build if:

- an application imports another application,
- an application imports anything from `src/shell` other than `contracts.ts`,
- the shell imports anything from `src/apps` other than `registry.ts`,
- `src/shared` imports the shell or an application.

The check reads relative `import` and `export ... from` statements. `src/api` is not checked; its mock server loads every `mock/routes.ts` through `import.meta.glob`, and nothing else in `src/api` should know about apps.

Apps share data through `src/shared/api` (the node service and the network connectivity service), never through each other. Group colors come from `src/shared/groupColors.ts`, so a group has the same color in every app.

## Side panes

Both panes work the same way, and everything is done with the mouse:

| State | Result |
| --- | --- |
| Expanded | Full width. Takes space from the workspace. This is the default. |
| Collapsed | Icon rail. App icons stay clickable and status badges stay visible. |

The arrow in each pane's header collapses it, and the arrow on the rail expands it again. Arrows point the way the pane moves: the left pane collapses with ◀ and expands with ▶, and the status pane the other way round.

Expanded panes can be widened. Hovering a pane's inner edge shows a grip with ◀ ▶ arrows. Drag it to widen the pane, and double-click it to go back to the default width. The defaults (225px navigation, 250px status) are also the minimum. The maximum is 420px for navigation and 480px for status, and never more than 40% of the window. Defaults and maximums are `NAV_SIZING` and `STATUS_SIZING` in `src/shell/ScopeShell.tsx`.

Whether each pane is open, and its width, are saved in `localStorage` under `scope.shell.pane.nav` and `scope.shell.pane.status`.

## The globe

`src/apps/display/globe/` wraps NASA Web WorldWind 0.11.0 in a React component. It draws status-colored node placemarks and group connections over NASA's bundled Blue Marble imagery. The first visible visit loads the SDK and the 2048×1024 overview image. From 2× zoom, WorldWind requests sharper tiles for the visible area from `public/imagery/blue-marble/`. The globe uses a zero-elevation model. SDK notices are in `public/licenses/worldwind/`.

The tiles come from NASA Earth Observatory's [May 2004 Blue Marble Next Generation global image, with topography and bathymetry](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/#may). The finest bundled tiles are equivalent to a global 16384×8192 raster, about 2.4 km per pixel at the equator. Zoom runs from 0.8× to 28×. The closest views magnify the same imagery. To regenerate the tiles, download the 21600×10800 JPEG and run `python scripts/generate-blue-marble-tiles.py <jpeg-path>` with Pillow installed.

**Country borders** and **States / provinces** are independent toggles. State and province lines appear at 3.5× zoom and closer. The offline vector data uses Natural Earth's 1:10 million-scale country land borders and first-level administrative boundaries. To regenerate it, run `python scripts/generate-boundaries.py <country-lines.geojson> <state-lines.geojson>` using `ne_10m_admin_0_boundary_lines_land.geojson` and `ne_10m_admin_1_states_provinces_lines.geojson` from the [Natural Earth v5.1.2 release](https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson).

Drag to rotate, scroll to zoom, or use the overlay controls. Click or tap a node to select and center it, or use **Center on globe** from Node Inventory. The camera is preserved when you switch tabs or applications, and the renderer pauses while hidden. If WebGL is unavailable, you can retry the globe or use Node Inventory.

## The BLOS topology

The Network Topology tab fills the panel. The scroll wheel and the + / − overlay buttons zoom it (0.5× to 4×), and dragging pans it. Right-clicking a node opens a menu to leave its group or assign it to one, with a confirmation.

Connectivity comes from `GET /network/connectivity`, which the backend derives from group membership. The Display globe draws the same links, so both views always agree. Every member of a group is linked to every other member of the same group, in that group's color. Ungrouped nodes have no links, and groups are never linked to each other. Each group with members is drawn as its own cluster (empty groups are not drawn), and ungrouped nodes sit together in an "Unassigned" cluster.
