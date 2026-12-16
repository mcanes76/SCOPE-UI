# Phase Seven progress

Branch `feature/framework-independent-app-hosting` started from `d0e5744`.

## Checkpoint 1 ? 7A?7C

- **7A ? Manifest and dispatch.** Existing manifests default to React. An embedded manifest uses `hosting: 'embedded'` and a trusted URL. A custom icon and a React background monitor are optional.
- **7B ? Embedded host.** The shell and standalone entry share the same frame lifecycle, startup timeout, error boundary and retry. A page with `bridge: false` has unverified health and no managed pop-out.
- **7C ? Messaging.** The browser client in `public/scope-bridge.js` connects over a private message channel. The host checks the parent/child window relationship, origin and app identity during connection. The bridge carries health, events, confirmation requests, errors, view checkpoints, suspension, resumption and declared data changes.

Read [the integration guide](../_Architecture/SCOPE-Reference-Architecture.html#i-embedded) before registering a page. The existing BLOS, Display and Sensor Alignment registrations remain unchanged.

## Verification

From `scope-shell/`, run `npm test` and `npm run build`. At this checkpoint all 44 tests passed, including tests using real MessageChannel ports and simulated window and frame events. The build ships the bridge and excludes the test fixture.

Browser smoke check remains open because the automation helper could not start. With `npm run dev`, open `/scripts/test-embedded.html`. Verify the child connects, returns a snapshot count of 2, responds to Suspend and Resume, and reports the confirmation result. Exercise cross-origin deployment and a complete pop-out round trip with an integrated page before rollout.

## Next checkpoints

- **7D?7E** Add the direct DOM adapter, reference apps and broader browser coverage.
- **7F** Expand the architecture reference with a dedicated hosting models guide.
