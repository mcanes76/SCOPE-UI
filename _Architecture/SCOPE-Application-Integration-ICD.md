# SCOPE Application Integration ICD v1

Applies to the operational shell. Paths below start in [scope-shell](../scope-shell/). See the [offline guide](SCOPE-Application-Integration-Guide.html) and [local commands](../scope-shell/README.md#quick-start-for-app-integration).

## Choose the boundary

| Host | Registration | Health, activity, confirmation | Managed transfer | Trust |
|---|---|---|---|---|
| React | Bundled | ShellApi | useAppView | Full document |
| DOM adapter | Bundled | AdapterContext | setState | Full document |
| Embedded with bridge | Bundled or deployment catalog | scope-embed-v1 | setState | Approved frame |
| Embedded without bridge | Bundled or deployment catalog | Unverified warning, no integration | None | Approved frame |

Suggested onboarding sequence, with no certification requirement

1. Verify visual hosting, stable routes, sizing, focus and independent sign-in.
2. Report operational status from actual reads, confirm destructive actions and record outcomes.
3. Implement visibility, cancellation, clean disposal, checkpoints, pending writes and handoff.
4. Agree on shared service ownership and refresh after committed writes.
5. Align keyboard navigation, theme, units, empty states, accessibility and recovery.

## Registration

Vite discovers default exports of `src/apps/<id>/manifest.ts`. Use the union in [contracts.ts](../scope-shell/src/shell/contracts.ts). All variants have id, name, identityColor, optional numeric order and optional lazy loadMonitor. A React manifest has optional hosting "react", icon and lazy load returning the default component. An adapter uses hosting "adapter" and loadAdapter returning a default mount function. An embedded manifest uses hosting "embedded", url and optional bridge (defaults on). Adapter and frame manifests may declare resources. Review bundled URLs and code at build time. Keep implementation identity internal. A monitor reports health before first visit and must release its subscriptions on unmount. Never leave a bundled monitor reporting on behalf of a replacement.

Deploy `scope-apps.json` beside index.html. Development source is `public/scope-apps.json`. Legacy form remains valid for bundled IDs

```json
{"apps":{"display":{"order":5},"calibration":{"enabled":false}}}
```

Version 1 uses a closed array schema. This complete [example](../scope-shell/examples/catalog/native-los.json) registers an independent page

```json
{
  "version": 1,
  "apps": [
    {
      "id": "native-los",
      "name": "Native-LOS",
      "order": 40,
      "identityColor": "#49E2CD",
      "hosting": "embedded",
      "url": "integration/native-los.html",
      "version": "fixture-1",
      "bridge": true,
      "resources": [
        "nodes",
        "connectivity"
      ],
      "provenance": "Local demo only"
    }
  ]
}
```

* Root version must be number 1 and apps an array. Reject malformed JSON, duplicate keys or IDs, unknown fields, unsupported hosts and text over 262144 characters. One invalid entry rejects the revision as a unit.
* Each entry requires id matching `^[a-z0-9]+(?:-[a-z0-9]+)*$` excluding Object prototype names. Optional enabled is Boolean (default true), order a safe integer (default manifest order or 999, ascending then name then ID). With only these fields the ID must already be bundled.
* For an addition or replacement require hosting "embedded", name, identityColor (#RRGGBB), url and Boolean bridge. Optional version and provenance are display strings. Labels must be nonblank, at most 100 characters, without control characters. Bump the implementation version when changing a page in place. Optional resources defaults to [], with unique values from nodes, connectivity, groups and sensors. For bridge false omit resources or use []. No loader, script, authentication, gateway or policy fields.
* Relative URLs resolve from the Vite deployment base. Use a root-relative base such as /scope/ for subpaths. Use HTTPS on the shell origin or exact origins compiled into VITE_SCOPE_FRAME_ORIGINS (comma separated, scheme and port, no path). HTTP is limited to localhost, 127.0.0.1 or [::1] in development with the same origin checks. No protocol-relative URLs, credentials, query strings, fragments, whitespace or backslashes. HTTP preview is unsuitable for production frame tests.

## Deployment and lifecycle

Serve index.html for /apps/&lt;id&gt; and serve standalone.html?app=&lt;id&gt;, assets, scope-bridge.js, frame files and JSON directly under the base. Both entry points use the same enabled list, including direct links. Previously standalone could bypass hiding. Visibility never grants or denies API access.

Startup and focus fetch uncached configuration with a five-second timeout. Only the newest read wins. A 404 requests bundled defaults, including after deletion. A malformed response, timeout or other failure keeps the current list, or starts with bundled defaults when cold. Inspect Application Manager and Recent activity. Avoid SPA HTML fallbacks for missing JSON. Revision is normalized catalog content, not a server concurrency token.

New IDs and ordering can refresh immediately. A revision that removes, disables or changes an enabled implementation waits as a unit for review in a running shell. Save or discard drafts, finish writes and return affected pop-outs before confirming. Direct standalone views keep their implementation until reopened. Fresh documents load the deployed revision immediately. Coordinate rollout across users. No cross-client lock exists. Preserve route and workspace identity by ID. Frame definition changes other than order and enabled restart the host, dispose monitors, listeners and channels and drop incompatible view state. Removing a replacement restores its bundled manifest. Keep an override for any desired nondefault enabled/order settings.

Use Applications to inspect running health separately from staged configuration. Import JSON, review the resource diff, discard or export. Export does not publish. No authenticated writer exists here. Restrict deployment writes, compare against the last reviewed file, archive its matching child builds and backend mapping, install atomically and record the release. Roll back by restoring the compatible services, page versions and saved catalog, then refocus, review and reopen windows. If reverting a policy or profile change, also restore the matching shell build.

## Host contract and wire protocol

React receives shell and optional viewTransfer. The external hosts also supply visibility callbacks. Restore viewTransfer.initialState after checking its schema and register `useAppView(viewTransfer, () => ({state, busy, dirty}))`. Adapters synchronously return {dispose, onActiveChange?, onDataChanged?} from mount(container, context). Honor context.signal, initialState and active. Release timers, listeners and subscriptions on dispose. Scope CSS to the supplied root.

For a page, serve a reviewed copy of [scope-bridge.js](../scope-shell/public/scope-bridge.js) and follow [fixture.js](../scope-shell/public/integration/fixture.js). Set appId and an exact shellOrigin for a separate origin.

1. The child sends APP_CONNECT. The host verifies the configured origin, exact iframe window, protocol scope-embed-v1 and appId. The child accepts APP_INIT only from its expected parent and origin with matching identity, active, optional state and one MessagePort.
2. APP_READY establishes transport. Report actual health with setStatus (APP_STATUS). A load event alone never verifies readiness. The channel checks protocol, ID and payload. APP_SUSPEND and APP_RESUME drive onActiveChange. Pause expensive work while hidden. Initialization times out after 15 seconds. On APP_ERROR, load failure or timeout diagnose framing, origin, ID and service availability, then retry the affected host.
3. Status level is initializing, ready, warning, reconnecting or unavailable. Provide a nonblank summary up to 512 characters, optional epoch-millisecond dataUpdatedAt and up to 24 details with keys up to 80 characters and finite numbers or strings up to 512 characters. logEvent (APP_EVENT) takes info, warning or error. Await confirm({title,message,confirmLabel}) before destructive work. APP_CONFIRM_RESULT correlates by requestId. Allow one outstanding confirmation. Titles allow 100 characters, messages 1024 and optional confirmation labels 64. Activity text allows 512 characters. Host disposal cancels the request and closes the channel. Use reportError for fatal errors.
4. Send setState(state,busy,dirty) via APP_STATE on edits and transitions. For frame and adapter checkpoints keep plain JSON within 65536 serialized characters, depth 24 and the host traversal budget. Reject invalid or incompatible state. Avoid datasets, secrets, cycles and DOM objects. Set busy before a write and clear only after settlement. Mark unsaved drafts dirty until saved or discarded. Legacy two-argument calls remain valid. The shell cannot infer private unsaved changes from a silent page. Require operational coordination for those apps.
5. Managed handoff requires a usable checkpoint and same-origin shell and standalone entries with opener preserved. The handoff timeout is ten seconds. The opener suspends editing, validates window, origin, token and implementation, and transfers ownership. Return freezes the child before restoration. Resolve mismatches by finishing work and closing the previous window. Independent direct links do not participate in managed locking.
6. After a successful write call dataChanged with declared names. DATA_CHANGED carries invalidations. onDataChanged must re-read authoritative records. Frame reload or removal closes the old port and subscriptions. Ignore late messages. Across supported same-origin windows invalidations use BroadcastChannel with matching source keys.

## REST ownership and security

| Service selection | Owner and contract |
|---|---|
| system | /system/status, shell connection independent of app health |
| network | /nodes, /network/* and /blos/* including groups. BLOS and Display share node and link authority |
| sensors | /calibration/* for Sensor Alignment. Mock alignment is simulation only |
| app:&lt;id&gt; | Private reads through getPrivate or adapter apiBaseUrl. Use apiBaseFor(path) for mapped services |

Default development uses mock /api. Global `npm run dev:live` uses .env.live and disables mock middleware. Keep the UI and adapt responses in the gateway or existing API layer. Obtain schemas, auth, error and revision semantics from service owners. Preserve stable string IDs, WGS84 coordinates, missing values, membership and link references. Check empty, denied, stale, invalid and failed responses. Never substitute mock success on failure or test writes against production. No live automatic alignment or hardware commands are supplied.

Mixed mode uses a mock /api baseline and VITE_SCOPE_LIVE_SERVICES (comma-separated keys). See .env.mixed. Selected reads go to /scope-live via a GET-only Vite proxy to SCOPE_LIVE_TARGET. The local fixture supplies system status and /items only. A real mixed deployment requires separately provisioned gateways, authorization, isolation of mock traffic and equivalent method restrictions. Vite middleware is absent from dist. Profile selection is build-time. Bump VITE_SCOPE_PROFILE_REVISION when upstream identity changes behind a stable path, rebuild and reopen all documents. Source keys include mode, base and revision. A source switch invalidates cached records, cancels obsolete reads and isolates notifications.

Embedded applications own their own requests, authentication and source mapping. Provenance is declarative. Before enabling invalidations ensure both sides use the same authority. The bridge neither routes REST nor verifies the child's service. Prefer separate approved origins. Same-origin pages and bundled modules are fully trusted. Restrict shell CSP frame-src to self and approved origins and child frame-ancestors to approved shell origins. Check framing headers, login redirects and cookie policies. Keep credentials out of configuration, URLs, checkpoints, logs and client environment variables. Require service-side authorization on every operation. Server publishing, arbitrary remote code imports, desktop executables and automatic API translation are unsupported.

## Verification

Run the optional `npm run test:browser` with installed Chrome for the shell and managed-window smoke test. Run `npm run check`, `npm run test:resources`, `npm test` and `npm run build`. Use [the checklist](SCOPE-Application-Integration-Guide.html#test) for browser verification. Test both entries under the deployed base, keyboard and pane resizing, retry after failure, inactive dirty views, blocked writes, pop-out return, version changes, bad JSON, missing file and rollback. Verify the installed JSON directly from the authorized host independently of a successful export.
