# CUBEGEN Phase 4 gate

## Delivered

The planner verifies outer-turn words against every legal completion of the current observations. It supports a particular canonical sticker, the solid white face, the aligned white cross, the whole white layer, and full solve goals. Protection can cover the white face, aligned cross, or whole layer. The user chooses whether it must hold at both endpoints or at every turn boundary, including the start.

For each viable pose, the verifier composes destination-to-source permutations and pulls each required sticker back to its source. It intersects those requirements with the complete observed domains and uses BigInt to count the resulting legal states. A certificate requires every resulting count to equal the corresponding nonzero belief count. Physical-frame words map through every viable proper pose. Canonical goals retain their fixed center-color semantics. Counts stay separate by pose.

Each certificate stores the captured revision, full observations, goal, protection, input word, canonical remapping, exact counts, version, method, and result. Observation edits, simulator changes, and goal changes invalidate displayed results. Returning to an old simulator snapshot through undo still requires a fresh check. Empty beliefs, unsupported frames, and interrupted proofs have distinct statuses. The worker uses a four-second deadline and an 800,000-checkpoint work limit.

Bounded search considers up to 48 distinct words from outer turns, a two-turn supplement, and supplied known algorithms of up to 12 turns. Options are scored after verification. When search finds no certificate, the inference panel can supply a sticker or alignment question. Previously skipped questions stay skipped. Counts quoted for an inspected pose remain conditional on that pose. Unverified words can be displayed as opt-in sandbox exploration.

Session preferences rank certified options by simplicity, move count, a grip heuristic, or known algorithm reuse. The preference score includes familiarity and turn avoidance while the proof evidence stays fixed. The tutor records committed reports that can be compared with an expected checkpoint. Auto hint depth uses the three most recent comparable reports, and explicit override remains available. Deviations add center and direction guidance alongside verified recovery. Reset session clears preferences and reports.

## Verification

| Check                   | Observed result                                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------------------------- |
| `npm run check`         | Formatting, zero-warning lint, all 153 tests, strict TypeScript, and production build passed              |
| Independent proof audit | 702 verdicts agreed with sticker replay using static reference move tables                                |
| Physical move mapping   | A hand-written face roll table independently predicted the canonical word and final state in all 24 poses |
| Browser worker          | Desktop and mobile Chromium executed the production worker from loopback                                  |

The permanent adversarial fixture hides DR, DF, and DB. Its independent enumeration has three even permutations and four even flip patterns, producing 12 cubes. Two distinct compatible cubes satisfy B8 = red after D. The full belief rejects that word. Tests also exercised no vacuous proof on empty beliefs, noncommuting move order, the unique reversal for a solved-word target, initial protection requirements, and endpoint versus intermediate protection.

Desktop Chromium 149.0.7827.55 checked ranking without worker reruns or proof changes, observation and simulator invalidation, and pending-result rejection. It checked a real two-pose held-face fixture where external R maps to canonical R and F. A shared goal certified in both poses. A second goal failed in the F-mapped pose and certified only after a front-center answer removed it. It also checked skipped alignment questions, cancel and deadline handling, and recovery on a fresh request.

Mobile Chromium verified touch proof verification without WebGL and checked width at 390 and 320 CSS pixels. Desktop and mobile certificate layouts were inspected. The live tutor deepened detail after a reported deviation, accepted a manual override, and returned to defaults after reset. One desktop search took 271 ms from action through display for the 48-word partial-cube fixture. This was one local measurement.

### Concrete trace

Observe U1 = white, U3 = blue, and U9 = white. The goal is U3 = white. Clockwise U carries U1 to U3. Counterclockwise U carries U9 to U3. For U, the certificate shows 171,634,933,628,928,000 compatible states, zero meeting the goal before, and the entire count meeting it after. Both words passed exact proof. Marking U' as a known algorithm moved it first without changing any certificate or running a worker again.

## Acceptance and risk

Phase 4 passed the required checks. The search is bounded and can leave useful words undiscovered. The proof is exact within the supported sticker-local model and uses a declared held-frame interpretation. Grip scores are session heuristics. Browser evidence covers Windows Chromium and emulated mobile input. Native mobile devices, other engines, and assistive technology remain untested. The existing 3D bundle-size warning remains.

Implementation used `gpt-6.2-sol/high` for the proof kernel and `gpt-6.2-sol/medium` for the ranking and interface tasks. Independent mathematical review used `gpt-6.2-astra/high`. Its integration follow-up ended at a usage limit after identifying conditional-fallback and interrupted-count issues. Both were addressed and rechecked in Chromium.

Phase 5 requires new approval. Its gate includes independent macro effect and preservation checks, equivalent-sequence compression, bounded discovery, deduplication with full equality, and reproducible benchmark evidence.
