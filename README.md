# SCOPE-UI

SCOPE-UI hosts BLOS, Display, and Sensor Alignment in a shared browser shell. Each app can also run on its own. Use **Pop out** in an app header to move its current view and drafts to a separate window, then **Return to shell** to bring them back. Saved BLOS and Sensor Alignment changes refresh other same-origin SCOPE windows.

Use the header’s Appearance dropdown to switch between DISCO Dark and neutral-gray Light with blue accents. The BLOS network topology and Display globe use the dark palette in both modes.

| Folder | What it is |
| --- | --- |
| [`scope-shell/`](scope-shell/README.md) | The application. React 19, TypeScript, Vite 8. Start here. |
| [`_Architecture/`](_Architecture/) | [Reference architecture and Developer Notes](_Architecture/SCOPE-Reference-Architecture.html) for the running shell, [application integration guide](_Architecture/SCOPE-Application-Integration-Guide.html), [ICD v1](_Architecture/SCOPE-Application-Integration-ICD.md) and the [DISCO visual prototype](_Architecture/SCOPE-Operator-Standalone-DISCO.html). |
| [`design-studio-shell/`](design-studio-shell/README.md) | The earlier SCOPE Design Studio used for design exploration. Separate from `scope-shell`; nothing in the application depends on it. |

## Quick start

Needs Node.js 22.12 or later.

```bash
cd scope-shell
npm install
npm run dev        # http://localhost:5173, with a mock API backed by scope-shell/mock-api/*.json
```

See the [shell README](scope-shell/README.md#pop-out-and-return) for pop-out usage, or open the Developer Notes tab of the [reference architecture](_Architecture/SCOPE-Reference-Architecture.html) for the app handoff contract, deployment, and API integration.
