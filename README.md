# CUBEGEN

A feature-first, session-only Rubik's Cube intelligence lab. The authoritative specification is [PROJECT_BRIEF.md](PROJECT_BRIEF.md).

## Current gate

The public release is live on GitHub Pages and Vercel Hobby. [GitHub Pages](https://name0x0.github.io/CUBEGEN/) · [Vercel](https://cubegen-ten.vercel.app/)

[Phase 6 verification](docs/PHASE_6.md) · [Phase 5 verification](docs/PHASE_5.md) · [Phase 4 verification](docs/PHASE_4.md) · [Phase 3 verification](docs/PHASE_3.md) · [Phase 2 verification](docs/PHASE_2.md) · [Phase 1 verification](docs/PHASE_1.md)

## Run locally

Use Node >=22.12 and npm. The local release check used Node 25.6.1. GitHub Actions and the Vercel project use Node 24.

```text
npm ci
npm run dev
```

Open the address printed by Vite. No credentials or environment file is required.

```text
npm run check
npm run preview
```

The combined check runs formatting, lint, tests, strict typechecking, and the production build. The tests cover exact moves, solver replay, tutor checkpoints, partial-state counts, universal planning proofs, macro effects, and matched benchmarks.

## Use the sandbox

- Choose a turn or enter a space-separated sequence such as `F R2 U'`. **Apply inverse** plays its inverse from the current cube. The notation supports `U R F D L B`, prime, and `2`.
- Drag to orbit and scroll or pinch to zoom. **Yaw cube** and **Pitch cube** change the inspection pose. The displayed up, front, and right labels identify the canonical faces in that pose. Turn controls and the 2D view always use canonical face labels.
- Enter a seed from 0 through 4,294,967,295 and choose **Scramble** to replay a 25-move scramble from solved. History includes its seed and move sequence. **Cancel turns** rolls back the active turn and clears queued turns. **Undo** and **Redo** move through committed snapshots.
- Select a sticker in either view and choose a color. With a 2D sticker focused, type `U R F D L B` or `?` to edit it directly. **Start with unknowns** keeps the six known centers. **Load facelet text** accepts 54 sticker symbols in URFDLB order, with optional whitespace.
- **Apply draft** becomes available when all stickers describe a legal cube. The playable cube keeps its state until then. The white face and the whole aligned white layer have separate indicators. From solved, a single `U` leaves the face solved and breaks the aligned layer.
- **Reset cube** records a solved cube in history. **Reset session** clears history, edits, controls, and the view. Reload starts a fresh session. The turn controls and 2D editor work while the 3D view loads and if it becomes unavailable.

## Solve and replay

- Open **Solver & visual tutor** and choose **Find a solution** for the current playable cube. Apply or discard any sticker draft first. A first nontrivial search builds local tables in the worker. **Cancel search** stops it.
- Watch a verified solution with **Play solution**, or use **Next step**, **Previous step**, and **Checkpoint**. Pausing allows the current animated turn to finish. **Cancel turns** rolls that turn back. Playback speed and hint detail are adjustable, and **Show notation** reveals the exact sequence.
- To record a turn on a physical cube, open **Report a physical turn** and select the move you performed. A matching move advances the lesson. If the cube diverges, use a verified correction when available or replan from the current state. A newly entered legal sticker draft can supply the actual state for replanning.
- The solver reports half-turn and quarter-turn counts, table initialization time, and search time. These describe the returned solution under a 22-move depth limit and a 15-second deadline.

## Analyze sticker clues

- Open **Cube inference**. Enter only the sticker colors you know, or use **Copy current draft** to start from a sandbox draft. The **White face is solid** preset fixes nine white stickers. **White layer is solved** also fixes the four aligned side rows, for 21 stickers.
- Use **Record a face with an uncertain orientation** to enter a front face as seen from outside. If you know the center above its top edge, enter it too. Unresolved pose counts appear separately. Select a pose for a conditional preview or answer a center question to narrow the possibilities.
- Choose **Analyze observations** to count legal completions. A checkable sticker question highlights its canonical location and shows the exact remaining count for each answer. The percentage and ranking use a uniform prior over compatible states in the selected pose. **Can't see this sticker** skips it while preserving the clues.
- Small compatible sets can be previewed in full. Larger sets show up to 24 distinct seeded samples. Inferred colors and previews stay separate from the observations and the playable cube. A contradiction can include rechecked changes to consider. Cancelled or limited analysis shows an unknown count.

## Verify a plan

- Enter clues in **Cube inference**, then open **Verified planning**. Choose a goal, with an optional white face, cross, or layer to protect. You can require protection before and after the sequence or at every turn boundary.
- Enter an outer-turn word and choose **Verify sequence**, or use **Search for plans** to check up to 48 candidate words. Each certificate records the captured clues, pose-specific exact counts, and protection checks. Editing a clue or changing the simulator clears the result for rechecking.
- Use the canonical frame for fixed center notation. For a physical-frame word, record the held-front observation and keep the same front and top. The planner checks each compatible pose. When no word is certified within the limits, follow **Next observation** to refine the clues.
- **Session preferences** can reorder verified options by simplicity, move count, a grip heuristic, or known algorithms. With **Hint detail** set to **Auto**, recent committed tutor reports adjust guidance. **Reset session** clears observations, preferences, and reports.

## Explore strategies

- In **Strategy lab**, select an available PLGM seed or generate a commutator or conjugate. The seed list retains the guide’s original words. The top-center selector supplies its unspecified roll. Green is the default inspection choice. Slice-dependent seeds are listed as unavailable.
- Use **Exact effect inspector** to inspect cycles, twists, flips, and fixed oriented slots. Capture the current simulator cube for a before-and-after preview. The preservation view distinguishes end-state checks from checks after each turn. Inverting and compressing words updates the inspector.
- Open **Discover bounded macro effects** to select allowed faces, joint goals, protected pieces, and search limits. To find alternate words for the current exact effect, enable the alternate-word option. Reading a discovery result restores its captured start in the inspector.
- Open **Compare on a matched corpus** to compare a verified conventional solve with the inspected macro followed by the same solver. Use **Export benchmark JSON** for the exact seed list, input states, algorithms, timings, budgets, and counts. The default target is 18 HTM. Both branches retain every scheduled case in the denominator.

## Architecture

Core mathematical code lives in `src/core` and has no UI, DOM, or solver dependencies. Cube state is eight oriented corners and twelve oriented edges in the fixed-center frame. `validateFacelets` accepts the canonical sticker symbols by default, or an explicitly supplied physical center scheme through its API. `serializeCube` emits canonical URFDLB symbols.

The sandbox reducer owns committed snapshots, drafts, and the turn queue. React Three Fiber renders those snapshots and animates the active turn. The app honors the operating system’s reduced-motion setting. All session data lives in memory.

The solve worker uses pinned [Cube.js 1.3.2](https://github.com/ldez/cubejs/tree/678bde034370bb14d095877bc0aaabe9dc52330f), included locally with its [MIT notice](public/licenses/cubejs.txt). The main thread independently replays the returned moves through `src/core` before presenting a solution.

The inference worker counts corner and edge assignments with BigInt subset dynamic programs and joins only matching parities. With supported sticker-domain constraints it computes exact answer partitions and inferred certainty under a three-second deadline. The planning worker uses the same exact counter for pulled-back goal and protection constraints, with a four-second deadline. The strategy worker runs bounded exact-effect discovery and matched-corpus benchmarks. See the brief for proof rules and the research catalogue.

## Hosting

The Vercel build uses Vite, `npm run build`, and the `dist` output directory with base `/`. The app serves static files and needs no environment variables. [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite)

The GitHub Pages workflow builds `dist` under the site base reported by GitHub. For a local preview of the project-path build, run `npm run build -- --base=/CUBEGEN/` and `npm run preview -- --base=/CUBEGEN/`. [Pages workflow](.github/workflows/pages.yml) · [Vite static deployment guide](https://vite.dev/guide/static-deploy)

The first-party source is licensed under [MIT](LICENSE). The production build includes third-party notices in `dist/licenses/`.
