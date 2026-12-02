# SCOPE-UI

Front end for SCOPE: one web application that hosts several operator applications (BLOS, Display, Sensor Calibration) inside a shared shell.

| Folder | What it is |
| --- | --- |
| [`scope-shell/`](scope-shell/README.md) | The application. React 19, TypeScript, Vite 8. Start here. |
| [`_Architecture/`](_Architecture/) | `SCOPE-Reference-Architecture.html`: architecture and developer notes for `scope-shell`. `SCOPE-Operator-Standalone-DISCO.html`: the visual reference the shell follows. Open both in a browser. |
| [`design-studio-shell/`](design-studio-shell/README.md) | The earlier SCOPE Design Studio used for design exploration. Separate from `scope-shell`; nothing in the application depends on it. |

## Quick start

Needs Node.js 22.12 or later.

```bash
cd scope-shell
npm install
npm run dev        # http://localhost:5173, with a mock API backed by scope-shell/mock-api/*.json
```

See [`scope-shell/README.md`](scope-shell/README.md) for scripts, the mock API and the endpoint list, and the Developer Notes tab of `_Architecture/SCOPE-Reference-Architecture.html` for how to add applications and connect the real API.
