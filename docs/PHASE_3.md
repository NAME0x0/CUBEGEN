# CUBEGEN Phase 3 gate

## Delivered

The inference panel counts legal completions of fixed-center 3×3 observations. Canonical stickers, presets, and held face observations are combined as intersecting color masks. Conflicting clues retain their sources. The white face and whole white layer are separate presets. The panel shows their affected stickers before analysis.

Corner and edge subset tables count compatible piece and orientation assignments with BigInt. Each table tracks used pieces, orientation residue, and inversion parity. Joining the even/even and odd/odd totals with zero orientation residues gives the exact count. Exact weights through reachable prefixes and suffixes give all 324 sticker/color answer counts. A sticker is certain only when one color accounts for the full nonzero count.

The app enumerates sets up to 200 states and offers up to 24 distinct examples for larger sets. The examples use seed 20261202, rejection sampling over pseudorandom ranks, and exact unranking without replacement. Every returned example is independently checked for legality and clue compatibility. The preview mounts one cube at a time. Inferred colors and example states remain separate from observations and the playable cube.

Question ranking computes entropy from exact answer partitions under a stated uniform prior for the selected pose, then subtracts a configurable rotation penalty. The user can restrict accessible faces and skip a sticker or a center question. The recommended sticker is marked in the net and has a keyboard focus action. Answer choices show exact remaining counts and rounded percentages.

Optional held-front input supports all 24 proper frames, including four rolls for each front center. A separately observed top center limits those frames to the compatible alignment. The panel asks for missing centers when multiple alignments remain. It keeps exact counts by pose and offers conditional inspection of individual hypotheses.

Contradictions show available rule violations or conflicting clue sources. The worker checks up to 12 single-clue relaxations and offers up to three suggestions with exact feasible completion counts. Each job is capped at three seconds and 2,000,000 checkpoint calls. Cancel, deadline, work limit, and unsupported input return an unknown completion count. Input changes discard stale results. Reset session clears the inference board and preferences.

## Verification

| Check                              | Observed result                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------ |
| `npm run check`                    | Formatting, zero-warning lint, all 133 tests, strict TypeScript, and production build passed     |
| Independent exhaustive fixtures    | Counts and full candidate sets match manual sticker-permutation and orientation enumeration      |
| Independent face-position fixtures | All 216 held grid positions match the reference neighbor and roll tables across 24 proper frames |
| Worker output                      | Production emits a standalone inference worker of approximately 16.9 kB                          |

| Canonical observations                  |    Exact legal completions |
| --------------------------------------- | -------------------------: |
| None beyond the six fixed centers       | 43,252,003,274,489,856,000 |
| White face only                         |            963,158,999,040 |
| Whole white layer                       |              1,672,151,040 |
| Whole white layer and solid yellow face |                     55,296 |

Tests also cover fully known legal and illegal cubes, zero-support constraints, complete enumeration and over-cap rejection, exact partition sums, sample reproducibility and uniqueness, stale worker messages, and rotation scoring.

### Browser evidence

Chromium 149.0.7827.55 exercised the built app on Windows. The desktop run reproduced all four anchor counts, displayed distinct sample previews, and used the keyboard to focus the exact sticker named by a question. A two-completion sticker draft narrowed to one after an answer. The run reported a macro contradiction and a rechecked correction, examined separate counts for 24 overlapping held poses, narrowed the pose with center answers, and verified that the raw front cell mapped to the intended canonical sticker.

The mobile run used touch input without WebGL at 390 × 844 and checked the board for horizontal overflow at 320 pixels. Desktop and mobile layouts were inspected, including the highlighted sticker and exact-count wrapping. Normal browser requests stayed on loopback. Cancelling and timing out a controlled pending worker reported an unknown count. Reset session cleared a pending job, and a new real worker completed analysis on retry.

One unrestricted desktop run took 93 ms in the worker and 538 ms from the browser interaction through visible output, including worker startup and rendering. The optional `/CUBEGEN/` build loaded both worker assets at the base path and passed an unrestricted inference and a one-turn solve.

### Concrete trace

Start with all stickers as in the solved cube except six unknown side stickers at R1, F3, F1, L3, R2, and F2. The known white stickers fix the two corner and two edge orientations. The only permissible alternative to solved is to swap both the URF and UFL corners and the UR and UF edges. Swapping just one pair fails parity.

The count is two. R1 is red in the solved completion and green in the coupled swap, with one completion per answer. Reporting red narrows the count to one and makes F3 certainly green. F3 remains an inference. The source observations and playable cube are unchanged except for the explicit R1 report to the inference board.

## Acceptance and risk

Phase 3 passed the required checks.

The implementation supports canonical sticker-local clues and one held-front grid. Unsupported clue shapes are reported explicitly. The mathematical prior is a model over compatible states of a selected pose. The samples use a seeded pseudorandom generator for reproducible previews.

Two scoped subagents configured as `gpt-6.2-astra/high` implemented the exact counter and pose domain mapping. One `gpt-6.2-sol/medium` subagent implemented the observation panel. Their work was integrated and checked in the current checkout.

Browser evidence covers Chromium on Windows, with software rendering and emulated touch. Native mobile devices, other browser engines, and assistive technology remain untested. Work beyond the inference deadline remains unknown. The existing 3D bundle size warning remains.

Phase 4 requires fresh approval. Its gate requires exact proofs over nonempty complete beliefs, adversarial counterexamples to sample-based actions, a question fallback, and session preferences that change ranking without weakening verification.
