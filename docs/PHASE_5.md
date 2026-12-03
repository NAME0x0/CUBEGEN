# CUBEGEN Phase 5 gate

## Delivered

The strategy lab expands commutators and conjugates, inverts words, and compresses adjacent outer turns on the same face. The exact inspector reports source-to-destination cycles, corner twists, edge flips, displaced and changed cubies, fixed oriented slots, and the sticker changes for a captured start. It checks named goals and oriented-slot preservation at both endpoints and at every turn boundary. Before-and-after previews leave the sandbox state intact.

The PLGM catalogue retains the guide’s names and original words. Its yellow-front, white-back hold leaves four possible rolls. The inspector uses the selected top center to map the original notation into the canonical engine. Green is an explicit default inspection choice. Four outer-turn variants are inspected and six slice-dependent variants remain unavailable. Effects describe each checked word. The adjacent-turn identity is a separate algebraic claim based on the order-four outer turns.

Discovery checks bounded nonempty outer-turn words in breadth-first order with no consecutive repetitions of a face. Depth and expanded turn limits both count tokens in this grammar. The UI can require a conjunction of named goals, an unchanged oriented slot, and protection at the endpoints or all prefixes. Results deduplicate by the full exact transformation of the solved cube, including orientations. Short hash buckets also check the full serialization for equality. Alternate-word mode lists different spellings within one effect class. A limit status identifies when exploration stopped.

The matched benchmark runs Cube.js 1.3.2 directly and after a selected macro on the same legal random-move scrambles. It independently replays the entire routes. The four probe seeds start at the corpus seed plus 2³¹ with unsigned wrap. The held-out seeds start at the corpus seed. The probe ranks observed high-HTM cases. The held-out comparison reports actual misses under the chosen HTM target. JSON export includes configuration, explicit corpus states, complete words, app and engine identifiers, solver, browser and hardware hints, timings, goal coverage, and outcome counts.

The benchmark separates setup, cold table initialization, and warm timings. It reports HTM, QTM, a simple token-count cost, rotations, rule count, checkpoint subgoal hits, and nearest-rank p50 and p95 plus population variance. Pending, failed, and deadline-excluded attempts stay in the scheduled denominator. The interface labels verified effects and tested-on-corpus results separately.

## Verification

| Check                       | Observed result                                                                                                                                            |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`             | Formatting, zero-warning lint, all 177 tests, strict TypeScript, and the production build passed                                                           |
| Independent seed audit      | All 16 outer seed and roll combinations matched the published move maps on labeled stickers, solved colors, and a scrambled start                          |
| Independent discovery audit | 2,331 reduced words at depth four were checked against explicit replay on a nonsolved start. Exact buckets remained distinct under a forced hash collision |
| Independent benchmark audit | Injected failure and deadline retained all four scheduled pairs. Clock-controlled timings separated table initialization from warm samples                 |

### Browser evidence

Chromium 149.0.7827.55 exercised the built app on Windows. Desktop covered seed selection and two rolls, inspection on a nonsymmetric captured cube, generator and inverse controls, exact compression, and both preservation boundaries. Discovery found the alternate word `D U` for `U D` and three distinct effects satisfying a joint white-face and white-layer goal with UF protected throughout. Desktop and mobile layouts were inspected. Touch generation worked without WebGL, and checks at widths of 390 and 320 CSS pixels showed no page overflow.

A browser benchmark used macro `U`, held-out seeds 20261202 and 20261203, four separate probes, and an 18-HTM target. Both routes replayed to solved on both cases. The conventional and macro-first medians were 22 and 23 HTM under nearest-rank quantiles, and both routes exceeded the 18-turn target. One run measured 2,137 ms of cold table initialization. The downloaded JSON replayed independently against the reference facelet tables. A real cancellation during table initialization kept both pending cases in each scheduled denominator. A forced discovery deadline reported unfinished work, and a new worker completed the retry. Normal requests stayed local.

### Concrete trace

For the guide’s **Corner cycle**, choose red as the top center with yellow front and white back. Original R maps to canonical B, original U to R, and original L to F. Expanding the commutator in canonical notation produces `B R F R' B' R F' R'`. Independent labeled sticker replay shows the corner cycle DFR → DBL → DRB → DFR. The inspector reports the destination twists and other affected pieces along with the cycle.

Another trace uses `U U'` from solved. It restores the original full effect. The aligned white layer and oriented UF edge both hold at the end and change after the first turn. The inspector reports both boundaries. In the alternate-word search, `D U` has the same full transformation as `U D`.

## Acceptance and risk

Phase 5 passed the required checks.

The research experiments support bounded comparisons within the displayed alphabet, goals, seed selection, and resource limits. The hard-case probe ranks observed samples, and the held-out seeds measure separate outcomes. Per-attempt peak memory and the solver’s expanded-node counts are unavailable. Timings are local browser measurements. Browser coverage used Windows Chromium with emulated touch. Native mobile devices and assistive technology remain untested.

Implementation used `gpt-6.2-sol/high` for effects and seed mapping and `gpt-6.2-sol/medium` for discovery and benchmarking. Independent mathematical and benchmark review used `gpt-6.2-astra/high`. Review findings on default goal selection, visible denominators, and version metadata were addressed in the integrated app.

Phase 6 requires approval. Its gate includes full-flow QA, accessibility and performance checks, a clean install, dependency and license review, asset-path verification, and approval of the actual publication owner, visibility, host, and site.
