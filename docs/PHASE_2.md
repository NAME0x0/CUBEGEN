# CUBEGEN Phase 2 gate

## Delivered

The standalone browser solves a validated fixed-center cube in a dedicated worker. It reports the solver identity, depth and time limits, half-turn and quarter-turn counts, and separate table and solve timings. The main thread parses each answer and independently replays it from the captured input before exposing it. A partial or illegal draft cannot enter the solver.

The beginner tutor uses the verified sequence to guide one turn at a time. It supports play and pause, animated forward and inverse steps, checkpoint seeking in either direction, three playback speeds, and reduced motion. Progressive hints reveal the goal, highlighted layer, turn arrow and center-color instruction, then exact sticker changes. The optional notation display uses canonical face labels. White-layer guidance is computed from the exact before and after snapshots.

Each committed tutor step is checked against its exact checkpoint. A reported physical move advances the lesson when it matches that checkpoint. Otherwise, the tutor shows the mismatch with the expected state. A proposed inverse is available when replay verifies that it restores that checkpoint. The user can also replan from the current verified sandbox state, including a legal sticker edit. Physical-cube accuracy depends on the user’s report or entered stickers.

## Solver and worker

Cube.js 1.3.2 implements Kociemba’s two-phase search. The shell could not reach the registry, so the three upstream runtime files were fetched through the GitHub connector from commit `678bde034370bb14d095877bc0aaabe9dc52330f`. The upstream Cube.js and solver blobs matched Git hashes `01d706be7d7a91313d3490f21636e958d0098652` and `d263e3aa2989b6798ac5b208351e3263b9c8527c`. The package is pinned as a local file dependency. Its MIT notice ships under `/licenses/cubejs.txt`. [Upstream release commit](https://github.com/ldez/cubejs/commit/678bde034370bb14d095877bc0aaabe9dc52330f) · [Vendor notice](../public/licenses/cubejs.txt)

The adapter sends canonical URFDLB facelets to the upright search, with a depth cap of 22 moves. A solved input returns an empty word and a one-turn input is checked against all 18 exact outer turns before warming tables. The production worker is approximately 25 kB and builds its own tables locally. Development pre-bundles the linked CommonJS package with Vite.

The client binds each request to a job ID and source revision and enforces a 15-second deadline. Changes to the input clear the active request. Cancel, deadline, and worker transport errors terminate the worker, and a subsequent request can start a new one. A healthy worker stays warm for repeated requests in the tab.

## Verification

| Check                                                                            | Observed result                                                                                |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `npm install --offline --no-audit --ignore-scripts --save-exact ./vendor/cubejs` | Installed the pinned local package                                                             |
| `npm run check`                                                                  | Formatting, zero-warning ESLint, 101 tests, strict TypeScript, and the production build passed |
| `npm run dev -- --port 4173 --strictPort`                                        | Chromium loaded the worker and pre-bundled Cube.js and verified a scrambled solution           |
| `npm run preview -- --port 4174 --strictPort`                                    | Chromium loaded the built worker asset and verified a scrambled solution                       |

The corpus included solved, all 18 one-turn states, three fixed reference states, and 24 independent seeded scrambles. The nontrivial states came from static fixture permutations applied outside the cube engine. Every accepted word solved both the CUBEGEN state and the independent facelet replay. Tests also covered incomplete and illegal input, malformed, non-solving and over-limit answers, stale messages, worker failure and timeout, warm reuse, exact playback commits, and recovery.

### Browser evidence

Chromium 149.0.7827.55 exercised the built site at desktop 1440 × 1000 and mobile 390 × 844. Desktop checks verified animated forward and inverse actions, checkpoint seeking, pause between moves, speed settings, layer highlights, notation, reported-turn correction, and multi-turn replanning. Mobile checks verified touch playback and reduced motion without WebGL. The desktop and mobile tutor layouts and the highlighted 3D layer were inspected.

A cold solve of the default seeded scramble returned 22 HTM and 32 QTM. One measured run took 2.43 seconds through the browser UI, including 2.19 seconds to build tables and 92 ms of search. A replan reused the same worker with zero table initialization. All requests in the successful production flow were same-origin. Chromium also loaded the 3D bundle, worker, and license under the optional `/CUBEGEN/` base and solved a seeded scramble.

The isolated failure checks intercepted a blocked worker asset, a malformed move word, and a hung worker with a simulated deadline. Cancelling real cold table initialization prevented the first worker from publishing a solution. Retrying created a distinct worker and solved the unchanged cube. Session reset during a pending solve left the tutor clear.

### Concrete trace

From solved, apply `U`. The engine keeps the white face solved while sending the red top strip to the front, breaking the aligned layer. The solve worker returns `U'`, which independent replay verifies in both the cubie engine and the reference permutation. Visual guidance highlights the 21 positions in the white layer and identifies the 12 sticker colors that change. Advancing restores the solved cube. Stepping back applies `U` and returns to the exact original checkpoint.

## Acceptance and risk

Phase 2 passed the required acceptance checks.

The mechanism provides visual guidance for the verified two-phase solution. The enabled search targets one solution within its configured limits. Move counts describe that solution. Autonomous discovery, speed-cost search, and partial-state inference are later-phase work.

The tutor math and worker client were independently implemented by two scoped subagents each configured as `gpt-6.2-astra/high`. Their work was integrated and reverified in the current checkout.

Browser verification used Windows Chromium with software WebGL and emulated mobile input. Safari, Firefox, native mobile, and assistive technology remain untested. The selected upstream release dates to 2019. The size and Three.js deprecation warnings from Phase 1 remain. Hosted CI and production latency across devices remain unverified.

Phase 3 requires a new approval. Its acceptance includes exact completion counts and exhaustive small-case cross-checks, candidate validity, active sticker questions, pose hypotheses, and explicit incomplete and unsupported outcomes.
