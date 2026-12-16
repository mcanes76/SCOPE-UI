# Phase Seven progress

Branch `feature/framework-independent-app-hosting` started from `d0e5744`.

## Checkpoint 1 (7A-7C)

- **7A. Manifest and dispatch.** Existing manifests default to React. An embedded manifest uses `hosting: 'embedded'` and a trusted URL. A custom icon and a React background monitor are optional.
- **7B. Embedded host.** The shell and standalone entry share the same frame lifecycle, startup timeout, error boundary and retry. A page with `bridge: false` has unverified health and no managed pop-out.
- **7C. Messaging.** The browser client in `public/scope-bridge.js` connects over a private message channel. The host checks the parent/child window relationship, origin and app identity during connection. The bridge carries health, events, confirmation requests, errors, view checkpoints, suspension, resumption and declared data changes.

Read [the integration guide](../_Architecture/SCOPE-Reference-Architecture.html#i-embedded) before registering a page. The existing BLOS, Display and Sensor Alignment registrations remain unchanged.

## Verification

From `scope-shell/`, run `npm test` and `npm run build`. At this checkpoint all 44 tests passed, including tests using real MessageChannel ports and simulated window and frame events. The build ships the bridge and excludes the test fixture.

Browser smoke check remains open because the automation helper could not start. With `npm run dev`, open `/scripts/test-embedded.html`. Verify the child connects, returns a snapshot count of 2, responds to Suspend and Resume, and reports the confirmation result. Exercise cross-origin deployment and a complete pop-out round trip with an integrated page before rollout.

## Checkpoint 2 (7D-7E)

- **7D. Direct DOM hosting.** Trusted JavaScript modules can mount in the shell and standalone workspace. Each mount gets a dedicated root, cancellation signal, visibility and resource notifications, shell services and validated view checkpoints.
- **7E. Reference apps.** Run `npm run dev:examples`. Filter Node Directory, navigate away and return, then pop it out and back. Repeat with a draft in Session Notes. Cancel a clear, then confirm it and check the activity log. Both examples are temporary development registrations. Neither changes backend data.

All 50 automated tests passed. The production build passed and excluded both examples. Local HTTP checks covered routes, example scripts, the bridge and the mock nodes endpoint. Visual verification and full browser pop-out round trips remain open.

## Checkpoint 3 (7F)

- **7F. Hosting guide.** The [Hosting Models tab](../_Architecture/SCOPE-Reference-Architecture.html#hosting) covers React views, embedded pages and trusted DOM adapters. It includes registration steps, the BLOS replacement decision, lifecycle and state transfer, and a [verification checklist](../_Architecture/SCOPE-Reference-Architecture.html#h-verify) for the reference apps.
