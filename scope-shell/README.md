# SCOPE shell

React + TypeScript + Vite front end for SCOPE. The shell is the container: header, application navigation on the left, the active application in the middle, and a status pane on the right. It ships with BLOS, Display, and Sensor Alignment.

The look follows the DISCO reference in `../_Architecture/SCOPE-Operator-Standalone-DISCO.html`. The full architecture and developer notes are in `../_Architecture/SCOPE-Reference-Architecture.html` (Architecture, Developer Notes, Testing & Diagnostics, [App Integration](../_Architecture/SCOPE-Reference-Architecture.html#integration), [Hosting Models](../_Architecture/SCOPE-Reference-Architecture.html#hosting) and [Application Templates](../_Architecture/SCOPE-Reference-Architecture.html#templates)). This README is the short version. When the two disagree, fix both.

## Quick start for app integration

Open the [offline integration guide](../_Architecture/SCOPE-Application-Integration-Guide.html), [reference walkthrough](../_Architecture/SCOPE-Reference-Architecture.html#i-quick-start) or [Application Integration ICD v1](../_Architecture/SCOPE-Application-Integration-ICD.md). Commands below run in `scope-shell/` after installation.

| Deliverable | Command |
|---|---|
| Bundled React view | `npm run create:app -- my-view "My View" --hosting react` |
| Trusted DOM module | `npm run create:app -- my-module "My Module" --hosting adapter` |
| New bridged page and bundled manifest | `npm run create:app -- my-page "My Page" --hosting embedded` |
| Existing approved page, catalog JSON on stdout | `node scripts/create-app.mjs native-los "Native-LOS" --catalog --url integration/native-los.html --bridge` |

The first three require a build for deployment. The last prints a draft. Use **Applications** in the header to import, validate, edit and export a catalog. Only an authorized deployment engineer can install the file. A browser download leaves the running deployment unchanged.

### Try a catalog without rebuilding

Start `npm run dev`. In a second PowerShell terminal in `scope-shell/`, use the following commands **one at a time** against a local stock checkout. Each example replaces the whole file. Keep your backup and merge entries in Application Manager for customized deployments.

```powershell
$backup = New-TemporaryFile
Copy-Item public/scope-apps.json $backup.FullName
Copy-Item examples/catalog/native-los.json public/scope-apps.json
# Refocus SCOPE. Visit /apps/native-los and /standalone.html?app=native-los.
Copy-Item examples/catalog/replace-blos.json public/scope-apps.json
# Refocus, choose Review applications, then Activate deployed changes.
# Visit /apps/blos and /standalone.html?app=blos.
Copy-Item examples/catalog/native-los.json public/scope-apps.json
# Repeat review to restore bundled BLOS while keeping Native-LOS.
Copy-Item $backup.FullName public/scope-apps.json
# Refocus and review removal of the fixture.
```

Save drafts and return managed windows before activation. Reopen direct standalone windows. [All fixtures](examples/catalog/all-fixtures.json) also replaces Display and Sensor Alignment. These pages exercise integration only. They do not control devices.

For a local mixed environment start `npm run fixture:service`, then `npm run dev:mixed` in another terminal. System status uses the local REST fixture through `/scope-live`. Network and sensors stay on mock `/api`. Stop the fixture to exercise failure. See the ICD for profiles, HTTPS policy, shared data and rollback.

Run `npm run test:browser` for an optional local browser check. It starts a temporary loopback Vite server, uses a separate headless Chrome profile and serves test catalogs from memory. Set `CHROME_BIN` to your Chrome executable if needed. The smoke test checks the bridge, keyboard pane controls, pop-out draft transfer, manager preview and cancellation, blocked activation, restoration and standalone launch.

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
npm test               # full regression suite, including generated applications
npm run test:templates # generator and cross-host integration tests
npm run test:resources # shared read, retry, write refresh and polling regression tests
npm run build          # check + production build into dist/
npm run preview        # serve the production build (no mock API, needs a real API)
```

`npm run typecheck` and `npm run check:boundaries` run the two halves of `check` on their own.

If port 5173 is taken, Vite picks the next free port and prints it.

The suites use Node's built-in test runner. UI and integration tests share Vite transforms without opening a port. The mock write test uses a temporary fixture directory. Check browser interactions separately.

## Workspace and application health

Choose **Standard** to dock both panels, **Compact** to show icon rails or **Focus** to hide both. **Exit focus** restores the previous layout. Double-click the application heading to toggle focus. **Reset** restores the default widths and Standard layout for the current application. The shell remembers each application's layout in local storage and uses existing global pane settings as initial preferences.

Narrow windows temporarily collapse panels to preserve working space. Expand a rail to open its panel over the workspace if it cannot fit. Escape dismisses the overlay or exits Focus. Use **Alt+1** for navigation, **Alt+2** for status and **Alt+3** for Focus. Drag a divider or focus it and use the arrow keys. Double-click the divider or press Home to reset its width.

An application stays **Initializing** until it reports health. **Reconnecting** indicates a pending pop-out handshake after a shell reload. A render or module failure marks the application **Unavailable** and adds a timestamped event. **Copy diagnostics** provides the error details for troubleshooting. **Reload application** retries just that application. In-memory edits within a crashed component may be lost.

For a browser recovery check, open `/scripts/test-recovery.html` on the dev server. The fixture intentionally fails its first import. Check for Unavailable and one event, reload the application, trigger **Simulate render failure**, then reload the application again. Verify that each retry reaches Ready and each failure logs once.

## Status and recent activity

The status pane lists enabled applications with their current health. Select a row to open the application. Expand **Connection details** for the environment, API root and backend message. **Last response** is the local time the browser received the most recent successful system check, including a response reporting a disconnected system. **Data updated** shows the most recent successful read or write across the active application's resources. **Status changed** tracks changes to the active application's health, summary or details. Hover over a time for the full date.

Under **System link**, choose **System diagnostics** to review a point-in-time JSON snapshot. Copy or download the preview locally. Reopen it to refresh. It includes the API mode, last successful response time, app IDs, health, pop-out phases and activity totals across all retained events. It omits raw responses, URLs, tokens, drafts, free text and stack traces. See [Testing & Diagnostics](../_Architecture/SCOPE-Reference-Architecture.html#testing) for the field guide and recovery checks.

**Recent activity** keeps the latest 50 events in memory for this window. Reloading starts a new log. The first eight matches appear newest first. Use **Show more** for older entries or expand an event for its date, source and any additional details. Filter by severity, source or text. **Clear matches** includes all matches, even those below the first eight. Confirmation preserves events received after you clicked Clear. Clearing the log leaves application and system data untouched.

The shell records connection and application health transitions. Applications can call `shell.logEvent(text, severity)` with `info` (default), `warning` or `error`. The shell automatically identifies the source. The shell tracks pop-out health, while individual actions remain local to the window that logged them.

## Keyboard controls and shared UI

- In BLOS and Display, navigate the tab strip with Left and Right. Home and End select the first and last views. Tab moves into the active panel. Discovery Channel and Node Inventory mount on first use. Network Topology loads separately and restores its camera when reopened.
- In Network Topology, Tab into the node list, use the arrows to move between nodes, and use Enter or Space to toggle details. Shift+F10 or the context menu key opens actions on discovered nodes. Use Up, Down, Home or End in a menu. Escape closes it and returns focus to the node.
- In Node Inventory, activate a node name to select it or use **Center on globe** to switch views. A table that overflows its container has a keyboard focus stop for scrolling.
- Icon controls display hints on hover and keyboard focus. Escape dismisses the hint. Confirmation dialogs start on Cancel and support Escape.

Use the exports in `src/shared/ui` for new views. Pass the same `useTabs(value)` result to `Tabs` and its `TabPanel` components. Supply a descriptive label and matching panel names. Use `DataTable` for a caption, column headings and an empty message, with native rows as children. `Button` defaults to a non-submitting button. Set `type="submit"` explicitly for form submissions. Application confirmations continue to use `shell.confirm`.

## Appearance

Use the compact **Dark / Light** dropdown in the top-right header. Dark uses the DISCO palette and is the default. Light uses light-gray panels, medium-gray app borders, and blue accents from the Design Studio Civic Neutral Blue mock-up. The BLOS Network Topology and Display Globe retain the DISCO palette inside their viewports, including their controls and overlays. The preference is saved in browser storage and shared by the shell, standalone apps, and open pop-outs on the same origin.

## Production deployment

Serve `dist/` from the site root. Serve `standalone.html`, `scope-apps.json`, and the files under `assets/`, `imagery/`, `geodata/`, and `licenses/` directly. Configure `/apps/<id>` to return `index.html` so direct links and page reloads work. Serve API responses separately. A missing `scope-apps.json` should return HTTP 404 so the shell can use its bundled defaults.

The production build needs a REST backend. Set `VITE_API_MODE=live` at build time for the live data-source label. The default API URL is the same-origin `/api`. To use another URL, set `VITE_API_BASE_URL` at build time and configure the backend for browser access from the deployment origin. The globe's SDK and data are served with SCOPE, so globe rendering requires no public map service.

### Release verification

Run `npm test` and `npm run build`. Use a disposable copy of the mock data for checks that write to the API.

- Open `/apps/display` directly, switch apps, and use Back and Forward. Check that enabled apps report status in the background and keep their state when revisited.
- Reorder and disable apps through `scope-apps.json`. Return focus to the shell and check the navigation and status count. Open each `standalone.html?app=<id>` entry directly to check that it runs only the selected app.
- Pop out Display with a changed camera and BLOS with a Manage Nodes draft. Change the view or draft in the pop-out, return to the shell, and verify that it picked up where you left off. Save a BLOS or Sensor Alignment change and verify that another same-origin window refreshes its data.
- With public network requests blocked, open Display and verify imagery at close zoom, both border toggles, and marker selection. Switch tabs and apps and check that the globe restores its view.
- Change a BLOS membership and verify that topology and Display update without a page reload. In Mock API mode, use **Align** in a sensor row, then add and remove a BLOS topology node with and without a link.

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

The shell loads the active app and starts lightweight health monitors for the other bundled apps. On first visit, the full view replaces its monitor and reuses the same data resources. Opened views stay mounted when hidden so drafts and selections survive navigation. Returning a pop-out also restores its view, even in the background.

Unlisted apps use their manifest order and are enabled by default. The shell reads the file at startup and when its window regains focus. Ranking uses the lowest order first, then the app name. After activation, if the active app is disabled, the first enabled app opens. Reordering keeps enabled apps mounted. Disabling an app unmounts it, clears its status, and cancels any open confirmation it owns. Configuration errors appear in Recent activity. A failed read keeps the last valid list, or uses the bundled defaults on first load. A missing file (404) requests bundled defaults. Changes that would unmount a running view wait for review.

### Standalone apps

Open `/standalone.html?app=blos`, `/standalone.html?app=display`, or `/standalone.html?app=calibration`. Each URL runs one app with its own React root, page-local resource cache, status, and confirmation dialog. `/standalone.html` lists the available apps. Standalone entries use the same REST configuration as the shell. `scope-apps.json` controls visibility in both entry points. Disabled IDs are unavailable in standalone. Authorization belongs to the API or deployment host.

### Pop out and return

**Pop out** in the application header opens that standalone app in a separate browser window. Keep both windows on the same origin and allow pop-ups for SCOPE. Once connected, the pop-out owns the app's view and unsaved edits. The shell shows a placeholder with **Focus pop-out**. **Return to shell** brings back the current state and closes the pop-out. Closing the pop-out directly restores its last captured state in the shell. If the browser blocks the pop-out, editing continues in the shell.

Display carries its active tab, selection, camera, and overlay toggles. BLOS carries its tab, selections, collapsed groups, topology camera, and unfinished group and node edits. Sensor Alignment shows the shared sensor state and blocks transfers while a row action is in progress. Draft checkpoints live in memory while the shell or the pop-out is open.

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
| PATCH | `/nodes/:id/blos` `{ active }` | BLOS Ownship Node and Manage Nodes (mock) | Sets the discovered node’s BLOS state. Returns 409 if activation would add a second BLOS bridge to a Native-LOS network. |
| PUT | `/blos/nodes/:id/group` `{ groupId, expectedGroupId }` | BLOS Manage Nodes (mock) | Assigns or moves a discovered node in a single update. Returns 409 if its group changed since selection. |
| GET | `/blos/groups` | BLOS | `blos/groups.json` |
| POST | `/blos/groups` `{ name }` | BLOS (create) | route. 400 invalid name, 409 duplicate name |
| POST | `/blos/groups/:groupId/members` `{ nodeId }` | BLOS (assign) | route. 404 unknown group or node, 409 node already in a group |
| DELETE | `/blos/groups/:groupId/members/:nodeId` | BLOS (leave) | route. 404 unknown group or not a member |
| PATCH | `/blos/groups/:groupId` `{ name }` | BLOS (rename) | route. 400 invalid name, 404 unknown group, 409 duplicate |
| DELETE | `/blos/groups/:groupId` | BLOS (delete) | route. 404 unknown group, 409 while the group has members or configured nodes |
| POST | `/blos/groups/:groupId/topology/nodes` | BLOS Manage Nodes (mock) | Validates IDs, layer states, and optional BLOS target. Saves the node and link together. |
| PATCH | `/blos/groups/:groupId/topology/nodes/:nodeId` | BLOS Manage Nodes (mock) | Updates a configured node’s role, IDs, and layer states. |
| DELETE | `/blos/groups/:groupId/topology/nodes/:nodeId` | BLOS Manage Nodes (mock) | Removes the configured node and its links. 404 unknown group or configured node. |
| GET | `/network/connectivity` | BLOS topology, Display globe | route (derived from `blos/groups.json`) |
| GET | `/calibration/sensors` | Sensor Alignment (includes `alignmentState`: `aligned` or `out-of-alignment`) | `calibration/sensors.json` |
| POST | `/calibration/sensors/:id/read` | Sensor Alignment | route. 404 unknown sensor |
| PUT | `/calibration/sensors/:id/alignment` `{ values, expectedRevision }` | Sensor Alignment | route. 400 missing or out-of-range values, 404, 409 stale revision |
| POST | `/calibration/sensors/:id/restore` | Sensor Alignment | route. 404 unknown sensor |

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
   │  ├─ StatusPane.tsx     connection, diagnostics, inventory, active app status, events
   │  ├─ AppHost.tsx        hosts app views and background health monitors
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
   │  ├─ ui/                buttons, tables, tabs, dialogs, query states and menus
   │  ├─ status.ts          status levels, colors and words
   │  └─ groupColors.ts     group colors used by every app
   └─ theme/                appearance selector, Dark and Light tokens, shared styles
```

## Adding an application

The [Application Templates tab](../_Architecture/SCOPE-Reference-Architecture.html#templates) compares all seven variants and walks through generation, configuration and verification.

For a separate HTML application, use the [embedded page generator](#generate-an-embedded-page). The isolated bridge test is at `/scripts/test-embedded.html`.

For a trusted DOM module, see [Direct DOM hosting](../_Architecture/SCOPE-Reference-Architecture.html#i-adapter). Run `npm run dev:examples` to add Node Directory at `/apps/node-directory` and Session Notes at `/apps/session-notes`. Both work with `/standalone.html?app=<id>`. The example manifests live in `src/examples` and are excluded from the production catalog.

### Generate a React or DOM application

From `scope-shell`, run **`npm run create:app`** for interactive setup. Enter a display name such as Mission Board, accept or change the suggested ID, then choose the hosting model, optional REST path, color and navigation order. Press Enter to accept a displayed default. Review the folder and settings, then enter `yes` to create the app. Type `/cancel` at any prompt to stop without writing files.

Choose **1. React** for the default component or **2. DOM adapter** for a trusted JavaScript module. For scripts, use one of these commands to generate an app immediately.

```bash
npm run create:app -- mission-board "Mission Board"
npm run create:app -- local-desk "Local Desk" --hosting adapter
npm run create:app -- service-desk "Service Desk" --hosting adapter --endpoint /items
```

After generating the app, start the server with `npm run dev` if needed. Open `/apps/<id>` or `/standalone.html?app=<id>`. The command copies the [React](src/templates/react) or [DOM adapter](src/templates/adapter) starter into `src/apps/<id>`. The generated manifest registers the app automatically. The template stays outside the catalog.

Both starters work without a service by default. Run the sample action to log an event, transfer the count to a pop-out and back, then try the confirmation dialog on Reset. The DOM starter uses plain JavaScript in `mount.js` and `health.js` with a typed `manifest.ts`. It shares the shell document and requires trusted code.

To read data, enter a path such as `/items` at the REST prompt or pass `--endpoint /items` with either host. The generated health module requests a JSON array under the configured API base and reports its count. Supply the endpoint through your mock or live service. The generator creates no fixture and sends no writes. See [Application template](../_Architecture/SCOPE-Reference-Architecture.html#i-template) for the step-by-step guide and verification checklist.

Run `npm run test:templates` to verify all three hosting models in isolated project copies. The suite generates local and REST variants for React and the DOM adapter, a new embedded page, and existing pages with and without the bridge. It checks registration, deployment overrides, state transfer, mock service recovery, type safety, import boundaries and production output. No live service or browser is required. See [Testing & Diagnostics](../_Architecture/SCOPE-Reference-Architecture.html#t-tests) for the remaining browser checks.

The generator uses [shared configuration](src/templates/common/config.mjs) and [file generation](src/templates/common/generate.mjs). See [Generate a DOM adapter](../_Architecture/SCOPE-Reference-Architecture.html#i-adapter-template) for lifecycle and cleanup details.

### Generate an embedded page

Run `npm run create:app`, select **3. Embedded page** and choose **new** or **existing**. For scripts, use one of these examples.

```bash
npm run create:app -- field-desk "Field Desk" --hosting embedded
npm run create:app -- reports "Reports" --hosting embedded --url "https://reports.example.org/"
```

**New** generates a manifest under `src/apps/field-desk/` and an independent HTML, CSS and JavaScript app under `public/applications/field-desk/`. Commit both folders. With `npm run dev`, compare `/applications/field-desk/index.html` directly with `/apps/field-desk` inside SCOPE. The framed app uses the existing bridge for health, events, confirmations and pop-out state.

**Existing** creates only a manifest pointing at the supplied HTTP(S) URL or deployment path. Replace the example URL with a trusted page that permits framing. Add `--bridge` only when the page implements the SCOPE protocol for that app ID. The page manages its own API and authentication. See [Embedded templates](../_Architecture/SCOPE-Reference-Architecture.html#i-embedded-template) for setup and verification.

### Build a React application manually

To defer the UI until first use, add `loadMonitor: () => import('./health')` to the manifest. Export a default component from `health.ts` that calls the same data and status hook as the view and returns `null`. Keep UI imports out of that module. Apps without a monitor load their full view when enabled.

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
3. Write `MyApp.tsx` with a default export that takes `{ shell }: ScopeAppProps`. Use `shell.setStatus(...)` to feed the status pane, `shell.logEvent(...)` for the activity list, and `shell.confirm(...)` for confirmations. An app that never calls `setStatus` remains Initializing.
4. Put the app's endpoint calls in its own `api.ts`. Define a shared read with `createResource`, expose it through `useResource`, and use `useApiMutation` to track pending writes. Place endpoints used by multiple apps in `src/shared/api`. For a [live backend](../_Architecture/SCOPE-Reference-Architecture.html#i-live), skip fixtures and mock handlers. For optional offline development, add fixtures under `mock-api/<id>/` and write handlers in `mock/routes.ts`. See the [BLOS replacement procedure](../_Architecture/SCOPE-Reference-Architecture.html#i-blos) when replacing the existing app under the same ID.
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

Expanded panes can be widened. Hovering a pane's inner edge shows a grip with ◀ ▶ arrows. Drag it to widen the pane, and double-click it to go back to the default width. The defaults (225px navigation, 250px status) are also the minimum. The maximum is 420px for navigation and 480px for status, and never more than 40% of the window. Sizing rules live in `src/shell/workspace.ts`.

Each application saves its layout in `localStorage` under `scope.shell.workspace.v1.<appId>`.

## The globe

`src/apps/display/globe/` wraps NASA Web WorldWind 0.11.0 in a React component. It draws status-colored node placemarks and group connections over NASA's bundled Blue Marble imagery. The first visible visit loads the SDK and the 2048×1024 overview image. From 2× zoom, WorldWind requests sharper tiles for the visible area from `public/imagery/blue-marble/`. The globe uses a zero-elevation model. SDK notices are in `public/licenses/worldwind/`.

The tiles come from NASA Earth Observatory's [May 2004 Blue Marble Next Generation global image, with topography and bathymetry](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/#may). The finest bundled tiles are equivalent to a global 16384×8192 raster, about 2.4 km per pixel at the equator. Zoom runs from 0.8× to 320×. The closest views magnify the same imagery and give local nodes and links more screen space. To regenerate the tiles, download the 21600×10800 JPEG and run `python scripts/generate-blue-marble-tiles.py <jpeg-path>` with Pillow installed.

**Country borders** and **States / provinces** are independent toggles. State and province lines appear at 3.5× zoom and closer. The offline vector data uses Natural Earth's 1:10 million-scale country land borders and first-level administrative boundaries. To regenerate it, run `python scripts/generate-boundaries.py <country-lines.geojson> <state-lines.geojson>` using `ne_10m_admin_0_boundary_lines_land.geojson` and `ne_10m_admin_1_states_provinces_lines.geojson` from the [Natural Earth v5.1.2 release](https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson).

The globe uses Blue Marble at every zoom level, including Tampa Bay and the Space Coast. The bundled Florida aerial tiles are unused. Regenerate the Florida source imagery and detailed vectors with `python scripts/generate-florida-detail.py` when public data services are available and Pillow with WebP support is installed. [USDA/USGS orthoimagery](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer), [USGS transportation](https://carto-wfs.nationalmap.gov/arcgis/rest/services/transportation/FeatureServer), [U.S. Census Bureau linear hydrography](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Hydro/MapServer/0).

The independent **Rivers** and **Roads** switches show major waterways and roads worldwide, with more detailed coverage around Tampa Bay and the Space Coast. Display loads the global and regional vector files when either switch is first enabled. Both overlays work offline. Regenerate the global file with `python scripts/generate-global-overlays.py <roads.zip> <rivers.zip>` and the `pyshp` and `Shapely` packages. [Natural Earth roads](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/roads/) · [Natural Earth rivers](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-rivers-lake-centerlines/).

Drag to rotate, scroll to zoom, or use the overlay controls. Click or tap a node to select and center it, or use **Center on globe** from Node Inventory. The camera is preserved when you switch tabs or applications, and the renderer pauses while hidden. If WebGL is unavailable, you can retry the globe or use Node Inventory.

## Sensor Alignment

Open **Sensor Alignment** in the shell or use `/standalone.html?app=calibration`. The table reads its sensors and measurements from `GET /calibration/sensors`. Missing measurements appear as a dash. **Align** sends the sensor’s current calibration values and revision. A successful mock alignment sets any measured ΔX, ΔY, and ΔZ values to zero. The workspace has no live automatic alignment endpoint or bulk reset.

The demo starts with Sensors 2 and 3 out of alignment and Sensor 5 offline. Click **Align** on either connected sensor to see **Aligning…** followed by **Aligned**. The mock saves the result in `mock-api/calibration/sensors.json`. Offline sensors show **Offline · not connected**, hide measurements, and reject alignment requests.

## BLOS Table, Network Topology, and Manage Nodes

Open **BLOS → Table** for Ownship Node and independently collapsible network groups. Choose a group by name before opening **Manage Nodes**, or use a group’s **View Topology** to see it in isolation. **Discovery Channel** retains membership actions for discovered nodes.

In **Manage Nodes → Existing Nodes**, select a discovered node by name or ID. Choose a destination BLOS group, then use **Assign to group** or **Move to group**. **Activate BLOS** and **Deactivate BLOS** change the layer state separately. In Mock API mode, these changes refresh Table, Discovery Channel, Topology, and Display. The panel also shows the current Native-LOS state.

Each Native-LOS network can have one BLOS bridge in the mock model. If joining or moving would add a second bridge, the node joins with BLOS turned off and the UI identifies the existing bridge. Direct activation is blocked while the other bridge is active. To switch bridges, deactivate BLOS on the existing bridge or have it leave its BLOS group, then activate the replacement.

In **Configured Topology Nodes**, the **Configured node** list shows Mission App IDs and group names across all groups. Select a node to load its role, IDs, and layer states. **Update Node** saves changes to the selected record. **Remove Selected Node** asks for confirmation before deleting it and its modeled links. Choose **New node** to add a configured node. Mission App and Native-LOS IDs accept whole numbers from 1 to 300. **None (just add)** creates no link. A modeled BLOS link requires two BLOS-active nodes in the same group.

The Network Topology tab fills the panel. The scroll wheel and the + / − overlay buttons zoom it (0.5× to 4×), and dragging pans it. Right-clicking a node opens a menu to leave its group or assign it to one, with a confirmation.

Table and Topology use the same group and node resources. `GET /network/connectivity` returns BLOS links and explicit Native-LOS links. A Native-LOS link has `layer: "nativeLos"`, `networkId`, `networkName`, and two node IDs. The mock reads these links from `mock-api/network/native-los-links.json` independently of BLOS group membership. In Live API mode, the backend must provide them in the connectivity response.

Topology and Display show BLOS links as dashed lines in their group colors and Native-LOS links as solid light-blue lines. A hybrid node can appear on both networks at once. Selecting it shows the names of the Native-LOS networks it is linked to. The enabled marker still shows configured state. Display draws links when both endpoints have geographic positions.

The mock Florida scenario has two independent Native-LOS networks, each with all of its members within 50 nautical miles of one another. Tampa Bay Relay (N03), St. Petersburg (N04), and Clearwater (N08) each have direct Native-LOS links to the other two. The Tampa Bay BLOS group includes Pensacola and Albany, Georgia. Space Coast Relay (N09) shares its BLOS group with Jacksonville Ownship, Miami and Charleston, South Carolina. Both the BLOS table and Display globe read inventory positions from `GET /api/nodes`, backed by `mock-api/nodes.json` in mock mode. These distant peers illustrate regional BLOS links. The mock API uses configured membership and links and does not calculate radio visibility. Table and Discovery Channel show direct Native-LOS peers. Topology draws nodes connected through a hybrid relay inside the same bubble. Selecting a node highlights its connected network and reports how many peers are reachable through the displayed links. Close the node details with **Close**, **Escape**, or a click on the same node or the canvas.

In mock mode, Display frames the full inventory on first open and recalculates the overview for the current window on **Reset**. Live mode keeps its configured starting view. Use the slider for large zoom changes, its arrow keys for fine adjustments, or the plus and minus buttons for a factor of 1.2 per step. In Node Inventory, **Center on globe** brings an active Native-LOS node to at least 72× zoom. Globe labels show node IDs. Select a marker for its network names and layer status. Use **Reset** on the globe to return to the overview.

The mock API shows a BLOS link between every pair of BLOS-active joined members in each group. In **Discovery Channel**, choose **Leave**, confirm, then select a destination and choose **Join Group**. Both the topology and Display refresh after each membership change. Native-LOS links follow their separate network data.

Use **Activate BLOS** or **Deactivate BLOS** in the Ownship Node row in Mock API mode. BLOS and Display refresh after the change. Nodes with both layers active have a double outline in Network Topology and on the globe. Live ownship control requires a backend integration.
