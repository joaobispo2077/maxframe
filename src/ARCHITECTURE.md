# Maxframe Architecture (Root `src`)

Maxframe uses a normal root `src/` folder for core application code.

The React renderer runs in Tauri. Rust owns the native application boundary.

## Layer Layout

- `src/domain`: pure business rules and policies
- `src/application`: use cases and ports
- `src/infrastructure`: implementations for external tools/services (ffmpeg, axios, filesystem)
- `src/interface`: TypeScript analysis adapters for fixture tests
- `src/shared`: cross-layer primitives and shared contracts

## Dependency Rule

Allowed direction is inward:

`interface -> application -> domain`  
`infrastructure -> application -> domain`

Disallowed:

- `domain` importing from any outer layer
- `application` importing from `interface` or `infrastructure`

## Tauri boundary

- Only packages/renderer/src/lib/tauriApi.ts imports Tauri commands and events. Renderer components use the typed Maxframe API.
- src-tauri/src/app.rs manages windows, dialogs, diagnostics and cancellation. The media, tools and process modules handle media selection, local tools and child processes.
- The renderer shares the TypeScript queue and progress models in src/domain. The TypeScript media adapters support tests and do not ship as a second desktop runtime.

## Mutation testing scope

- PR promotion CI uses the **fast profile** (`stryker.config.pr.mjs`): `ignoreStatic`, excludes `InMemoryVideoMetadataGateway` (test double).
- Weekly strict runs mutate full `src/**` including static mutants and test doubles.
