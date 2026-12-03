# CUBEGEN — project brief and execution contract

Version 1 · 2 December 2026

## Purpose and first demonstration

Build a feature-first, browser-first Rubik's Cube intelligence lab. A person can manipulate an exact 3×3 cube, describe a physical cube incompletely, see what is mathematically known, answer useful questions, obtain verified help, and inspect reusable strategies. The demo adapts within the current page session. It has no sign-in, backend, server keys, longitudinal profiling, paid AI dependency, or training requirement.

The flagship walkthrough is: manipulate/scramble a cube → solve and replay → declare the whole white layer solved and enter a side → inspect uncertainty and answer a question → make only a universally verified subgoal move → inspect a generated commutator and compare it with a baseline. Each step becomes available only in its implementation phase. A roadmap entry is never presented as an implemented feature.

The supplied conversation is design provenance, not evidence of working code or mathematical correctness. Its claim that work was handed off did not establish a repository or deployment. This session inspected the user-selected folder: it was empty and not a Git repository. No remote identity or site URL is assumed.

## Fixed decisions

- TypeScript strict; React + Vite; Three.js through React Three Fiber; CSS.
- Vitest with fast-check properties, independent golden fixtures, later browser integration checks.
- Pure independent cubie engine owns truth. Three.js renders snapshots; floating-point transforms never define cube state.
- Heavy solving, inference, macro search, and benchmarking execute in bounded Web Workers.
- Session data lives in memory. No cookies, localStorage, sessionStorage, IndexedDB, remote analytics, preference telemetry, or service-worker state. Reload/new tab starts a fresh session. Explicit export/import of a user-requested benchmark or cube file may be added later; it is not automatic persistence.
- Reset session cancels jobs and clears observations, history, tutor progress, preferences, samples, errors, and metrics. Reset cube is a separate action with a clear scope.
- GitHub stores source; Vercel builds and serves the static output directly from GitHub. GitHub Pages is an optional alternate static host, never an intermediary.
- No Next.js, API routes, database, account system, Docker, or GPU training is needed for the demo.
- Initially use React state/reducers at feature boundaries. Add a state library only if a measured integration need warrants it.
- Favor correctness and working features over a final visual identity. Accessible 2D input remains usable without WebGL.

## Model, delegation, and authority

The main chat's runtime model cannot be switched or independently verified with the exposed controls. Do not claim otherwise. The subagent interface supports model and reasoning settings: one Phase 0 mathematical reviewer was requested as gpt-6.2-astra/high. This records a requested setting, not a comparative performance claim.

For future architecture, engine, inference, solver, and gate reviews, prefer the strongest suitable exposed coding/reasoning option with high reasoning, subject to the user's quota preferences. Bounded UI/integration tasks can use medium reasoning. Never invent an unavailable Codex model or imply that these demo algorithms require a cloud model.

Delegate only independent work with explicit ownership and a checkable output. Example: one agent owns reference fixtures while another owns an isolated UI shell; the primary agent owns integration and re-runs checks. Never let agents edit the same files. Keep reviews small and reuse context. Do not spawn agents just to fill slots.

The Phase 0 authorization covers the local project. Remote creation, visibility, GitHub owner, first publication, and Vercel project/account selection require a separate release decision. Phase 0 does not include commits, pushes, remote creation, or deployment.

## Phase gates

Only Phase 0 is currently authorized to completion. Stop after its report and ask for approval to begin Phase 1. Every later phase requires a fresh user approval after the preceding gate. An app button cannot grant coding approval. If interactive gating is unavailable, stop at the first gate and report.

Each gate report states: implemented scope, checks and results, concrete traced example, unresolved risks, excluded scope, and next-phase acceptance criteria. Every gate requires a successful production build and the applicable tests. A blocked check remains blocked, never silently passed. No skipped future test counts as evidence.

| Phase                                  | Deliverables                                                                                                                                                                                                       | Acceptance evidence                                                                                                                                                                                                                                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 — specification/foundation           | This complete brief, architecture contracts, research catalogue, runnable React/Vite shell, strict compiler, lint/format, Vitest/property harness, local repository, CI definition                                 | No existing project overwritten; fresh install; formatting, lint, typecheck, focused tests and production build pass; independent architecture/math review; status lists all product features as pending                                                                                                                        |
| 1 — exact cube/sandbox                 | Cubie engine, facelet conversion, validator, outer turns/parser, inverse/undo/redo, seeded legal scrambles, edit draft with unknowns, 3D rendering, 2D view, pose controls, animation queue and history            | Reference fixtures and all invariants pass; invalid-state cases diagnosed; legal random traces round-trip; labeled clockwise fixture and noncommuting trace checked independently; animated state matches engine after every completion/cancel; keyboard and reduced-motion paths work                                          |
| 2 — full solver/tutor                  | Pinned solver adapter, cancelable worker lifecycle, full-state validation, independently replayed solutions, playback/checkpoints, visual beginner mode and unexpected-move recovery                               | Browser feasibility spike passes; fixed seeded corpus solves via independent engine; cancellation prevents stale results; table assets load locally; pause/back/forward/redo/reset are deterministic; no optimality claims; actual observed changes drive explanations                                                          |
| 3 — partial inference/active queries   | Sticker constraints, solved-layer macro, exact counting/propagation baseline, bounded candidate enumeration and sampling, candidate previews, active queries, pose hypotheses, contradiction assistance            | Counts match exhaustive small fixtures, combinatorial anchors and fully known 0/1 cases; every returned candidate legal and compatible; samples distinct or deduplicated and labeled; unknown/deadline/cancel is never impossible; pose hypotheses not double-counted; accessible questions visibly target the intended sticker |
| 4 — belief planning/session adaptation | Universally certified subgoal/preservation actions, question fallback, session preference priorities, known moves/algorithms, grip costs, recent errors and dynamic hint depth, reset session                      | Every certified action has exhaustive or sound symbolic proof over nonempty complete belief; a failing unsampled counterexample prevents certification; two distinct states cannot share a fixed full-solve action; preference changes alter scoring without weakening verification; reload/reset loses session data            |
| 5 — strategy research/benchmarks       | Verified PLGM seed inspection, conventional solve baseline, commutator/conjugate generator, effect inspector, inverse/compression, bounded macro discovery, deduplication, strategy explorer, reproducible metrics | Exact effects/preservation checked independently; compression preserves the full transformation; hash collisions resolved by equality; benchmark seeds/corpus/options/versions included; separate train/tune/evaluate sets if learned features appear; bounded jobs cancel; experimental and deferred research labels honest    |
| 6 — QA/publication                     | Full flow integration, accessibility/responsive/performance QA, dependency/license checks, GitHub remote and Vercel integration after approval, hosted verification                                                | Clean install and all applicable checks pass; workers/assets/optional base paths verified from built site; representative desktop/mobile flows and no-WebGL path checked; user approves actual owner/visibility/site; report real commit/deploy URLs only after observing them                                                  |

## Architecture and ownership boundaries

Proposed source boundaries (create only when used):

- src/core: notation, cubie types and transforms, facelet conversion, legality, exact effect composition. No React, Three.js, solver-library, worker, DOM, or persistence imports.
- src/features/sandbox: edit draft, exact-state commits, view pose, animation queue, history and 2D/3D controls.
- src/features/solver: solver adapter and tutor/playback state; no dependency-specific types escape the adapter.
- src/features/inference: observation domains, exact completion counts, query ranking, candidate models and pose hypotheses.
- src/features/planning: proof certificates and subgoal verification; consumes complete belief representations rather than samples.
- src/features/session: current-session preferences, error events, costs and reset.
- src/features/lab: bounded generation/discovery, effect comparison, corpus metrics.
- src/workers: solver/inference/lab entrypoints and job lifecycle; algorithms remain independently testable.
- tests/fixtures: manually sourced golden data with source/convention notes, never generated by the engine under test.
- docs: architecture/test evidence, phase reports, sources and benchmark recipes.

Data flow: user action → validated command → exact state/revision → render/animation intent. Worker request includes immutable input, request ID, source revision and explicit work limits. Result is accepted only for the still-current request/revision. The UI renders committed engine state; it never reads sticker state back from a mesh.

Every job has cancel, deadline, node/work budget, progress where meaningful, and a terminal status: completed, cancelled, deadline, budget, unsupported or error. Distinguish completed with zero solutions from incomplete search with zero samples. A sync third-party solver may require terminating and replacing its worker; a cancel message alone cannot interrupt blocked JS. Test nested workers/assets and lifecycle leaks. BigInt counts cross worker boundaries by structured clone or explicit decimal strings for exports.

Initial UX budgets are targets to measure, not established performance: responsive interactions within 100 ms; cancel visible within 250 ms; no heavy search on the main thread; default worker deadlines 5 s inference, 15 s solve, 5 s discovery, with documented per-job work caps. Benchmark on a recorded device before making speed claims.

## Cube conventions and legality contract

Canonical fixed-center frame: U white, R red, F green, D yellow, L orange, B blue. Opposites U/D, R/L, F/B. Accept a different physical color scheme only through a deliberately supplied valid center scheme. Reject mirrored center arrangements; allow only the 24 proper cube poses.

Coordinates: x right, y up, z front. Facelets are row-major 1–9 viewed directly from outside each face; serialization URFDLB. Turn clockwise means clockwise as seen looking directly at that face from outside. Record all face local bases in fixtures before implementation. Camera orbit never changes the mathematical cube or notation frame. Pose remaps instructions and observed input explicitly.

Use Kociemba corner order URF,UFL,ULB,UBR,DFR,DLF,DBL,DRB and edge order UR,UF,UL,UB,DR,DF,DL,DB,FR,FL,BL,BR, with matching orientation tables documented from the original definitions. State says which piece occupies each slot and that piece's orientation. Never mix “is at” and “moves to” arrays.

Validation order: correct dimensions/domains → center scheme → counts when complete → each legal edge/corner identity exactly once → cyclic corner chirality → edge orientation sum mod 2 = 0 → corner orientation sum mod 3 = 0 → edge/corner permutation parity equal. Return multiple structured diagnostics with involved facelets where sound. Counts and opposite-color tests alone are insufficient. Partial unknown input is not a full legal state and must not be forced through a full-state solver.

Manual color edits modify a separate observation/edit draft. Only a complete validated draft can replace the playable exact cube. Editing invalidates pending solutions and proofs. Preserve unknowns rather than choosing invented colors.

Outer moves U,R,F,D,L,B with optional prime and 2 are required. Phase 0 notation accepts whitespace-delimited outer turns only; display this limitation. Reject partial parsing, bad suffixes and unsupported symbols. Full shorthand/grammar is a later lab concern.

M/E/S are optional and disabled until tested. If implemented: M turns like L, E like D, S like F, in the fixed external frame; they move center positions. A single M has odd edge permutation with stationary corners, so naive fixed-center parity checks would misdiagnose it. Extend center representation, normalize by a proper center rotation before standard legality/solving, then map moves back. Verify all 24 frames and slice reference fixtures. PLGM seeds needing slices remain unavailable until this gate passes. Do not redefine a slice as a face turn or silently ignore its centers.

State history records exact snapshots/revisions and command provenance. Undo/redo is deterministic; a new branch drops redo. Reset/scramble/import cancel active jobs. Scramble uses recorded seeds and legal random moves; never call a random-move scramble a uniformly random cube state.

Animation is a presentation transaction over exact states. Queue turns serially; commit the exact next state once at a defined boundary. Cancel either finishes or rolls back the visible turn consistently. Undo, reset, rapid input and reduced motion must not leave duplicate commits or intermediate mesh positions as truth.

## Full-state solver and tutor

Use an existing browser-compatible maintained two-phase solver if verified at the Phase 2 spike, or a verified implementation. Candidate: cubing.js experimentalSolve3x3x3IgnoringCenters. Its API is experimental, so maintenance, exact pinned version, license, bundle size, local assets, output convention, center normalization and termination must be checked before adoption. An established alternative may be chosen with a recorded decision. Phase 0 does not claim a selected solver is working.

For every answer, parse it and apply it from the original validated state through the independent CUBEGEN engine; present it only if exactly solved. Return solver identity/options/time and HTM/QTM metrics. “Shortest-known” means the best found among compared runs, with searched limits and metric; two-phase solutions are not advertised as globally optimal. Speed mode uses a named human-cost heuristic, not promised physical speed.

Modes: beginner visual, shortest-known, speed-cost and generative/PLGM. Only enable a mode when it actually produces supported, verified behavior. A baseline solution with different captions is not a generative method. If a mode fails within its limit, explain the bounded result and offer the baseline.

Tutor supports play/pause, single step, inverse step, speed, move/layer arrows, plain-language physical directions, notation toggle, exact before/after highlights, and checkpoints. Assertions like “preserves the white layer” are computed at the appropriate sequence boundary. Temporary disruption must be explained. Physical moves are known only when the user reports or confirms them; no camera tracking is assumed.

Unexpected input invalidates the previous plan. Compare the actual state with the expected checkpoint, offer a verified undo/replan, and state what is observed versus inferred. Never pretend to see the physical cube. Hints deepen from goal → highlighted piece → visual turn → notation/algorithm, using session preferences.

## Partial input, exact counts, and active perception

“White face solved” fixes only white face stickers. “Whole white layer solved” also fixes its four corners, four edges and matching side stickers: 21 visible stickers including the center. The input uses explicit checkboxes and a preview. A user may enter one face, any sticker subset, or a structured known subgoal; unsupported language constraints stay unsupported.

Inference represents each sticker as an allowed-color domain plus provenance. Build each edge/corner slot's allowed (piece, orientation) assignments from domains. Only cyclic orientations of corners are valid. Propagate uniqueness and zero-support assignments.

Proposed exact baseline for sticker-local constraints: assign corner and edge slots separately by subset dynamic programming. State is (used-piece mask, orientation residue, permutation parity); append a compatible unused piece and orientation. Added inversion parity is the count of previously used piece IDs greater than the new ID modulo 2. Combine corner/edge totals with equal parity and zero orientation residues. Use BigInt throughout counts/products. This can count huge completion sets without enumerating their members. The architecture review supports the method; implementation correctness and latency remain Phase 3 acceptance work. Compound constraints outside this representation require a sound extension or an explicit unsupported/bounded outcome.

Derived anchor counts to verify with independent arithmetic and implementation tests, for fixed labeled centers and ordinary unmarked 3×3:

- No observations: 8! × 12! × 3^7 × 2^11 / 2 = 43,252,003,274,489,856,000.
- Whole white layer: 4! × 8! × 3^3 × 2^7 / 2 = 1,672,151,040.
- White face only: previous count × (4!)^2 = 963,158,999,040.
- White layer plus all yellow face stickers yellow: (4!)^3 × 2^3 / 2 = 55,296.

Exact counts, explicit candidates and sampling are different results. Enumerate only when the exact set is small enough (initial cap 200); show a virtualized sample gallery capped at 24 otherwise. Deduplicate samples by canonical state. Sampling distribution must be named; DP completion-weighted sampling is uniform over compatible states only if exact branch weights and unbiased draws are implemented and tested. Otherwise label the method biased/heuristic and never imply probability calibration.

For each accessible unknown sticker/face q, count answer partitions. Under an explicitly stated uniform compatible-state prior, rank expected entropy reduction minus configurable effort/rotation cost. The counts can be exact while logarithms and scores are floating point. Prior weights are a modelling choice, not a measured likelihood of the user's physical state. Sample-derived scores are labeled estimates. Include unknown/cannot-see as a permitted response.

A sticker is certain only when every compatible legal state agrees. Show allowed colors, exact count if available, samples explored, job limits and current certainty. The uncertainty view (“Cube MRI”) must not reuse inferred colors as observations.

Input pose is a finite set of proper center-frame/face-rotation hypotheses, separate from cube ambiguity. Ask center/adjacent-face alignment questions; never claim uniquely detected pose from inadequate evidence. Counts across poses must not be blindly summed if equivalent physical states overlap. Maintain per-hypothesis counts or deduplicate a proven canonical union.

On contradiction, first identify violated rules and a small conflicting set if supported. Suggest minimal color/pose edits only after rechecking feasibility. Don't silently apply corrections, call a heuristic edit “the cause,” or diagnose physical damage from color input alone. Bounded correction searches report their limits.

## Belief-state planning and adaptation

A certified action requires a nonempty complete belief representation plus an exact proof. Exhaustive verification is allowed for small candidate sets. Samples never certify a guarantee.

For representable sticker conjunction goals G and a move sequence w, pull G back through the exact facelet permutation. Prove count(B intersection inverse(w)(G)) = count(B) > 0. The same check covers each protected invariant; check intermediate prefixes only when preservation is claimed at every step. General progress objectives need a sound verifier or remain unsupported. A subgoal already true on some states may be nondecreasing; don't advertise strict progress on all unless proved.

Certificates include belief revision, complete input constraints, goal, protected predicates, sequence, verifier version, proof method and result. Any edit/observation/state change invalidates them. Cancelled, unsupported and incomplete proofs mean unknown. If no certified common subgoal is found, ask an informative question. Unverified exploration is opt-in, clearly labeled and never presented as physical guidance with certainty.

An unresolved physical pose is part of the belief. A displayed physical instruction needs a defined move/goal mapping and a successful proof for every nonempty compatible state–pose pair. A certificate in one canonical pose is insufficient. Ask an alignment question if these mappings cannot be verified. Add a two-pose fixture where displayed “right” maps to canonical R in one grip and F in the other, and only R meets the goal.

Before optional slices are enabled, define the solver endpoint explicitly: uniform faces relative to the actual current centers, up to a proper whole-cube orientation. Restoring the original external center frame is a separate objective. Outer turns cannot restore center positions moved by M/E/S. Never report that stronger objective as achieved from an outer-turn solution.

Reversibility limits claims: a single fixed sequence cannot take two distinct full states to the same solved state. A branching observe/act policy may solve both only by distinguishing them. Complete policy guarantees require branch coverage and termination proof, not a few examples.

Session priorities: beginner/simplicity, shortest-known move count, speed-cost, generative rules. User specifies known moves/algorithms, preferred grip and avoided turns. Recent mistakes adjust hint depth and recovery suggestions; they do not train a model. Cost changes rank already verified options. Explain score components and allow overrides/reset. Do not infer durable personal traits.

## Strategy lab, PLGM, and discovery

Treat PLGM as a seed family from the supplied guide, not an established correct complete solving method. Its original holding convention is white at back/yellow at front; canonical engine orientation must be mapped explicitly. Preserve names and original words alongside normalized sequences. The earlier conversation's testing claims are unverified here.

Candidate commutator seeds [A,B] = A B A^-1 B^-1:

| Seed         | A           | B             |
| ------------ | ----------- | ------------- |
| Transfer 1   | F           | R S R'        |
| Transfer 2   | F           | R' S2 R       |
| Middle cycle | S           | R2            |
| Front cycle  | M           | U F U'        |
| Mixed cycle  | S or S2     | R F R'        |
| Corner cycle | R           | U L U'        |
| Corner twist | F, F2 or F' | (R D' R' D)^2 |

Expand each seed and compute its actual effect before enabling it. Don't repeat purported “only three edges” or preservation claims without checking full permutations, orientations and centers. Slice-dependent seeds wait for optional slice support; the lab can start with verified outer-turn commutators.

Provide a conventional full-solve baseline, generator [A,B], conjugate A B A^-1, inverse, safe adjacent-face compression, and effect inspector (cycles, orientations, displaced/changed cubies, fixed cubies and protected predicates). Preservation at a final boundary is different from preservation throughout execution.

Bound macro discovery by alphabet, maximum depth, expanded move count, nodes, time and output count. Prune obvious inverse/repetition redundancies without losing claimed coverage. Deduplicate by full exact group transformation, including orientations and centers if supported; hash collisions receive equality checks. Rotation-equivalent classes may be grouped with explicit frame mappings. Same solved-piece count is not same transformation.

Label “generated candidate,” “verified effect,” “tested on corpus,” and “proven family” separately. Do not claim novel algorithms, complete strategy discovery, learning, universal correctness or optimality without the corresponding measurement/proof/literature review.

Benchmarks record engine/solver/package versions, hardware/browser, seed, corpus hash or explicit states, limits, metric definition, initialization vs warm time, correctness, solved fraction, nodes, memory estimate where measurable, HTM, QTM, cost, rotations, known-rule count, and variance/p50/p95. Compare matched corpora with the conventional baseline. Failed/timeout cases remain in denominator; separate count/candidate/solve latency. Reproduce results from an explicit user export without storing a profile.

## Research catalogue R01–R40

These names preserve the referenced conversation. “Core” means representative scoped demo planned at a later gate; “experiment” means bounded prototype with honest limitations; “deferred” means a visible research proposal, not a working button. None is implemented merely by appearing here.

| ID  | Direction                          | Demo treatment and success measure                                                       |
| --- | ---------------------------------- | ---------------------------------------------------------------------------------------- |
| R01 | Neural shortest-path solver        | Deferred training/GPU work; baseline solve correctness and move-count distribution first |
| R02 | Autonomous macro discovery         | Phase 5 bounded search; distinct exact transformations per budget                        |
| R03 | Minimum-knowledge solving          | Phase 5 experiment; rule/grammar complexity versus verified solve cost                   |
| R04 | Generative solving grammar         | Phase 5 core commutator/conjugate grammar; effects independently verified                |
| R05 | Autonomous phase discovery         | Deferred full discovery; compare a few explicit candidate subgoals experimentally        |
| R06 | Personalised method generation     | Phase 4 session scoring; chosen verified options versus stated preferences               |
| R07 | Adversarial scramble generation    | Phase 5 bounded hard-case corpus; legal states and held-out baseline failures            |
| R08 | Symmetry-aware learning            | Deferred learned model; 24-frame equivalence tests in core                               |
| R09 | Cross-puzzle transfer learning     | Deferred beyond 3×3                                                                      |
| R10 | Protected-piece optimisation       | Phase 5 core preservation inspector and constrained search success                       |
| R11 | Parallel subgoal planning          | Bounded Phase 5 joint-goal experiment; verified effects and cost                         |
| R12 | Explainable heuristic learning     | Exact transition explanations core; learned explanations deferred                        |
| R13 | Formal strategy verification       | Phase 4/5 finite/symbolic action certificates; no unsupported whole-method proof         |
| R14 | Human biomechanics optimisation    | Session grip heuristic only; real biomechanics measurements deferred                     |
| R15 | Adaptive learning curriculum       | Phase 4 scoped exercise/hint selection; current-session completion/error metrics         |
| R16 | Evolutionary strategy competition  | Deferred autonomous population learning; bounded macro comparisons first                 |
| R17 | Intermediate-state discovery       | Phase 5 experiment over named subgoals; matched-corpus cost                              |
| R18 | Partial-observation solving        | Phase 3/4 core; exact uncertainty and certified subgoal coverage                         |
| R19 | Error-tolerant solving             | Phase 2/4 reported-move recovery; replayed recovery correctness                          |
| R20 | Generative puzzle design           | Deferred mechanical/other-puzzle scope                                                   |
| R21 | Partial-state reconstruction       | Phase 3 core; exact count anchors and candidate validity                                 |
| R22 | Active information acquisition     | Phase 3 core; questions to identification and information/effort score                   |
| R23 | Belief-state solving               | Phase 4 core; complete-set action certificates                                           |
| R24 | Automatic pose estimation          | Phase 3 finite pose disambiguation; camera recognition deferred                          |
| R25 | Probabilistic sticker prediction   | Named uniform-prior partition probabilities; learned prior deferred                      |
| R26 | Constraint-based error correction  | Phase 3 bounded repair suggestions; revalidated feasible edits                           |
| R27 | Minimum-observation solving        | Experiment comparing policies; no theoretical global optimum claim                       |
| R28 | Natural-language state encoding    | Structured preset constraints first; free-language parser deferred                       |
| R29 | Continuous state tracking          | Phase 1/2 session event history; no unseen physical telemetry                            |
| R30 | Counterfactual move analysis       | Phase 5 verified branch previews; bounded cost comparison                                |
| R31 | Adaptive recovery planning         | Phase 2/4 core; verified actual-state recovery                                           |
| R32 | Personal algorithm mutation        | Phase 5 bounded equivalent-word search; identical full effect required                   |
| R33 | Adversarial curriculum generation  | Session targeted fixtures experiment; legal setup and measured error coverage            |
| R34 | Multi-objective algorithm fusion   | Phase 5 bounded conjunctive-goal search; exact preservation/progress checks              |
| R35 | State-space visualisation          | Uncertainty/effect/history views core; terrain projection labeled illustrative           |
| R36 | Confidence-aware reasoning         | Core status/uncertainty/proof labels; no sample-to-proof promotion                       |
| R37 | Active manipulation for perception | Phase 4 experiment only with complete safety/preservation proof                          |
| R38 | Physical cube diagnostics          | Phase 1/3 invariant diagnostics; physical cause remains a hypothesis                     |
| R39 | Intent-driven constrained solving  | Phase 4/5 supported structured goals only; bounded verification                          |
| R40 | Progressive assistance reduction   | Phase 4 session hint depth/notation toggle; long-term teaching efficacy deferred         |

Camera/photo input, voice, Bluetooth, neural/GPU training, cross-puzzle transfer, automatic long-term learning, and native wrappers are beyond the current demo gates. A later PWA/desktop/mobile wrapper can reuse the browser engine after this product flow is verified. No speculative feature receives a production-ready label.

## Test strategy and required traced cases

Phase 0 checks only the foundation and notation. Do not install passing placeholder tests for future features. Add real assertions when each implementation lands.

1. Independent direction fixture: uniquely label 54 facelets; published clockwise F maps F1 to F3. Check strips too, six outer moves and noncommuting R U versus U R on a non-symmetric state.
2. Engine properties: fourth powers and inverse words identity; state stays legal; cubie/facelet round-trip; nonmutation; deterministic seeded traces; all 24 proper orientations; reject reflected poses/corners.
3. Invalid fixtures: one flipped edge, one twisted corner, odd edge-only swap, duplicate/missing piece, impossible color pair, mirrored corner, wrong counts, invalid centers, unknown/incomplete full-solver input.
4. Solved layer trace: solved with white up → U keeps the white face but breaks aligned layer → U' restores it. This independently tests the UI's two claims.
5. Slice counterexample: M moves centers; no ordinary fixed-frame parity shortcut. Slices stay disabled if normalization is unverified.
6. Solver replay: solved/one move/fixed corpus/random legal corpus; solutions checked by independent engine. Simulate stale job result, reset, cancel, timeout, malformed solver answer and asset failure.
7. Inference: count anchors above; exact 1 on a known legal state, exact 0 on illegal complete input; exact bounded enumeration cross-checks DP; contradictory clues; all colors of a query partition sum to parent count; inferred certainty agrees with every enumerated member.
8. Belief adversary: two similar samples suggest a move but a compatible third state breaks it; certification must fail. Empty beliefs cannot prove actions vacuously. Observation revision invalidates certificates.
9. UX: keyboard-edit every facelet with color text; focus/error announcements; 2D usable without WebGL; reduced motion, camera pose and physical turns separate; animation queue/undo/reset and rapid input preserve exact history.
10. Privacy/deploy: no session-storage or analytics APIs; reload and reset clear session; built worker/assets resolve under root and optional project base; all observed site requests are static assets.

## Sources and evidence policy

Checked in Phase 0 on 2 December 2026:

- Original project discussion for the provenance of R01–R40 and the PLGM seed catalogue.
- Vite static deployment: https://vite.dev/guide/static-deploy
- Vite worker constructor guidance: https://github.com/vitejs/vite/blob/main/docs/guide/features.md
- Vercel Git integration: https://vercel.com/docs/git
- React Three Fiber installation/React-major pairing: https://github.com/pmndrs/react-three-fiber/blob/master/docs/getting-started/installation.mdx
- Vitest configuration: https://vitest.dev/config/
- Kociemba coordinate constraints/count: https://kociemba.org/math/coordlevel.htm
- Kociemba facelets: https://kociemba.org/math/faceletlevel.htm
- Kociemba piece and move definitions: https://kociemba.org/math/CubeDefs.htm
- Candidate solver API: https://js.cubing.net/cubing/api/functions/search.experimentalSolve3x3x3IgnoringCenters.html

Dependency versions must come from actual registry/install evidence and the committed lockfile, not remembered version numbers. Sources from the earlier conversation about external AI research were not reverified; do not reproduce its performance/novelty claims as established facts.

## Main risks and response

Exact mathematical ideas can still be implemented with inverted conventions or parity bugs: independent labeled fixtures and exhaustive small-case checks are mandatory. Solver maintenance, browser bundling and cancellation need a real Phase 2 spike. General inference constraints and belief progress may exceed the exact representation; return unsupported/unknown and ask for information. PLGM seeds and complete-method claims remain unverified until exact inspection. Publication/account decisions and hosted QA remain pending until Phase 6. A successful Phase 0 build is evidence for the foundation only.
