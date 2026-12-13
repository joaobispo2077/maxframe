# Maxframe quality gates

Desktop PRs require the core Windows Tauri tests. The release workflow requires the full desktop suite and smoke tests of the exact Windows installer and portable executable. `CI readiness` also requires the existing source gates and their evidence. A required result that is missing, failed, skipped, or cancelled blocks readiness. See the [Windows desktop UI test plan](desktop-test-plan.md) for the required cases.

| Gate                    | Measurement                                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop E2E             | Launch Maxframe, analyze a controlled source, save a download with progress, cancel a second transfer, and verify recovery.                             |
| Windows release         | Exercise all desktop cases, install the release installer, and run the portable executable on a separate runner. Record the package checksums and size. |
| Renderer                | Cypress components and the built-renderer axe scan.                                                                                                     |
| Rust                    | Cargo formatting, Clippy and unit tests, plus the Tauri capability and media-resource contract.                                                         |
| Source and dependencies | Typecheck, lint, format, coverage, complexity and CRAP, duplication, unused code, import boundaries, dependency audit and lockfile duplication.         |
| Mutation                | Stryker at 68 for applicable JavaScript and TypeScript changes. Changes outside its scope are informational.                                            |

The current numeric limits and waivers come from [the gate registry](../scripts/ci/quality-floors.mjs) and the existing CI helpers. Package size stays advisory.

The Rust gate checks the release shell’s local-only window permissions, content security policy, and packaged media paths.

The app and Windows test harness have independent npm installations. Each lockfile must stay at or below the same duplication and audit ceilings. The report includes both counts, and missing evidence for either installation blocks readiness.

## GitHub evidence

The desktop report lists the required desktop case IDs before source results. It includes the tested revision, run attempt, per-case outcomes and evidence links. A Windows CI run can attach one recording capped at 720p with seven-day retention. The verdict and test results are stored separately from the video.

Use the `CI readiness` check in branch protection where the repository requires CI. Find the readable report with the workflow run’s summary and artifacts. Publishing also verifies CI readiness for the release commit and waits for both production package checks.

To run the core UI suite locally on Windows, install the harness with `npm --prefix tests/desktop ci`, stage the media tools, run `npm run desktop:build:test` and run `npm run test:desktop`. The desktop test build maps fixed test URLs to a local fixture and uses the real Rust bridge and bundled media tools. Set `MAXFRAME_DESKTOP_SUITE=full` for the full UI matrix on an interactive Windows desktop.
