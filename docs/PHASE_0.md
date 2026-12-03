# CUBEGEN — Phase 0 gate report

2 December 2026

## Outcome

Phase 0 is complete. Phase 1 requires explicit user approval.

The selected folder was empty and not a repository when inspected. It now contains the complete PROJECT_BRIEF.md specification, a React/Vite application, strict TypeScript, pinned dependencies, tests, code checks, and a GitHub Actions quality-check definition. A local repository was initialized on main. There are no commits, configured remotes, publications, or deployments.

The brief preserves R01–R40, PLGM seeds, phase gates, exact-engine conventions, worker boundaries, inference design, proof requirements, session privacy and hosting decisions.

## Working behavior

The current application is a Phase 0 shell with a working outer-turn notation/inverse tool. It accepts space-separated U/R/F/D/L/B turns with prime or 2 suffixes, reports unsupported tokens, and labels all future phases as planned.

Concrete trace: input `F R2 U'` becomes `U R2 F'` when inverted: reverse order, reverse quarter turns, retain the half turn. A deterministic test verifies the output and nonmutation. This is notation behavior; no cube-state engine is claimed yet.

## Verification

| Check                                | Observed result                                                                               |
| ------------------------------------ | --------------------------------------------------------------------------------------------- |
| Clean install in the project root    | npm ci passed; 210 packages installed                                                         |
| Formatting                           | npm run format:check passed                                                                   |
| Lint                                 | npm run lint passed, zero warnings                                                            |
| Unit/property suite                  | 20 tests passed; two properties ran 250 generated cases each, seed 20261202                   |
| Strict TypeScript                    | npm run typecheck passed during build                                                         |
| Production build                     | npm run build passed; static dist output generated                                            |
| Combined gate                        | npm run check passed in the actual project folder                                             |
| Local production HTTP                | Explicit GET for root, JavaScript and CSS returned 200; temporary server stopped              |
| Source inspection                    | No persistence APIs, network calls, remote fonts or external URLs found in application source |
| CI definition                        | YAML parsed with yq; remote execution unverified                                              |
| Git                                  | Local main, no commits, no configured remote                                                  |
| Independent architecture/math review | Completed; state–pose proof clarification incorporated                                        |

The first HTTP probe used a client default that produced a 404. Explicit GET with ignored stdin returned 200 for the page and its assets. No application change was needed.

These tests verify notation only. They do not establish cube-state, solver, 3D, inference or planning correctness.

## Review decisions

The independent reviewer was requested with gpt-6.2-astra/high through the supported subagent controls. The main chat's model was not switched or independently verified.

The proposed exact inference baseline is a subset dynamic program over compatible piece assignments, orientation residues and permutation parity. Its implementation and latency remain Phase 3 work.

The brief now requires physical instructions to be proved over every compatible state–pose pair. A displayed right turn could map to canonical R in one grip and F in another. A certificate for R alone is insufficient; resolve the grip or prove both mappings.

Independent BigInt arithmetic confirmed the proposed count anchors: all fixed-center states 43,252,003,274,489,856,000; whole white layer 1,672,151,040; white face only 963,158,999,040; white layer plus yellow face 55,296. These are acceptance anchors, not outputs of an implemented inference engine.

Optional slices and slice-dependent PLGM seeds remain disabled until moving-center semantics and reference tests exist. Solving relative to current centers and restoring an original external frame are distinct objectives.

## Toolchain

Verification used Node 25.6.1 and npm 11.20.0 on Windows. CI is configured for Node 24 and has not run remotely.

Pinned packages include React 19.3.1, React Three Fiber 9.8.2, Three.js 0.187.0, Vite 8.4.1, TypeScript 5.9.3, Vitest 4.1.12, fast-check 4.11.0 and ESLint 10.16.0. The installer reported zero known dependency vulnerabilities at install time. Phase 6 still requires a release audit.

React Three Fiber and Three.js are installed for Phase 1 but are not rendered in the current shell. No environment file or credentials are needed.

## Phase 1 approval scope

1. Establish independent coordinate, facelet, move and orientation fixtures.
2. Implement the exact cubie engine, conversion and full-state legality diagnostics.
3. Verify clockwise labeled fixtures, noncommuting moves, random legal traces, invalid states, invariants and round-trips.
4. Add undo/redo, reset, seeded legal scrambling, edit drafts with unknowns and separate pose controls.
5. Add the React Three Fiber sandbox, clickable/color-editable facelets, synchronized animations and keyboard-accessible 2D input.
6. Verify rapid input, reset, undo, reduced motion and browser interactions; pass applicable tests, lint, typecheck and production build.
7. Report evidence and stop before Phase 2 for approval.

The full solver/tutor, inference, belief planning, adaptation, discovery and hosting remain later phases.

## Limits and risk

No browser interaction or visual QA was performed in Phase 0; HTTP checks confirm delivery, not JavaScript behavior in a browser. There is no remote CI result, GitHub repository or Vercel site. Solver maintenance, worker cancellation, inference latency and PLGM completeness remain unverified. The foundation build establishes no claim that those future product features work.
