# CUBEGEN Phase 1 gate

## Delivered

Phase 1 implements the exact 3×3 engine and the browser sandbox. The Phase 2 solver and tutor require a new approval.

- The engine stores the occupant and orientation of each corner and edge slot in Kociemba order. Serialization uses URFDLB, with each face numbered from the outside. Integer layer rotations produce the six quarter-turn transforms. Their powers supply prime and half turns, and composition applies moves left to right.
- Validation checks length, sticker domain, centers, color counts, identities, uniqueness, chirality, orientation sums, and permutation parity. Diagnostics carry a code, a message, and sticker indices when those can be identified. A standard palette may be reoriented through the API by any proper cube rotation. An explicitly supplied custom palette defines its own reference scheme. The sandbox uses the fixed white/red/green/yellow/orange/blue scheme.
- React Three Fiber draws the exact state. Camera orbit and whole-cube inspection pose are independent of the turn frame. The 3D picker uses canonical sticker identities in every view. The 2D view supports keyboard entry of all colors and unknowns and remains available without WebGL.
- Sticker edits and pasted input stay in a draft until complete validation succeeds. Turns enter history once at the animation boundary. Cancel rolls the active turn back to the last committed snapshot and clears pending turns. Undo and redo first clear pending work. A new commit after undo replaces the redo branch. Reduced motion uses the same exact transitions without interpolation.
- A 32-bit seed generates 25 legal outer moves from solved, and history records the word and seed. Reset cube records an undoable solved snapshot. Reset session clears history, drafts, inputs, and view state. Reload starts a fresh session.

## Verification

Tests ran against the current Windows checkout with Node 25.6.1 and npm 11.20.0. The installed dependency list matched the existing pinned manifest. The Phase 0 baseline passed its 20 notation tests before the changes.

| Check                                         | Evidence                                                                          |
| --------------------------------------------- | --------------------------------------------------------------------------------- |
| `npm run format:check` and `npm run lint`     | Repository formatting and zero lint warnings                                      |
| `npm run test`                                | 62 tests across three files, including five seeded properties with 250 cases each |
| `npm run typecheck` and `npm run build`       | Strict typechecking and production build passed                                   |
| `npm run preview -- --port 4174 --strictPort` | Production app served on loopback for browser verification                        |

### Independent move evidence

The [fixture tables](../tests/fixtures/outer-turns.ts) were transcribed from the published facelet permutations and inverted to destination → source. The fixture author separately checked all 324 entries with a signed-axis sticker calculation. The engine derives its own turns from integer layer geometry. The tests compare each labeled facelet and all 18 turn variants, then compare every move prefix of generated legal traces with a reference replay. A separate published cubie example checks the F corner twists and edge flips. [Facelet conventions](https://kociemba.org/math/faceletlevel.htm) · [Move tables](https://kociemba.org/math/CubeDefs.htm) · [Cubie conventions](https://kociemba.org/math/cubielevel.htm)

On the fixture prestate `F L2 D B'`, `R U` ends with up-face string `DDBLUDLFF` while `U R` ends with `DDRLUFLUL`. The test checks both full 54-sticker outputs. The legality suite checks a flipped edge, twisted corner, edge-only permutation swap, duplicated and missing piece, impossible color pair, mirrored corner, incorrect counts and centers, invalid symbols, and incomplete input. It checks all 24 proper standard center poses and rejects reflected arrangements.

### Concrete trace

On the solved cube, press **U**. The independent U fixture maps B’s top row to R, R’s top row to F, F’s top row to L, and L’s top row to B. The nine U stickers stay white, but F1–F3 become red and the whole white layer indicator becomes unsolved. The browser observed those exact facelets after the animation. It then loaded the same state through the validated draft and compared the rendered cube pixels with the animated result. Applying **U'** restored both indicators and the solved scene.

### Browser verification

Playwright drove desktop Chromium 149.0.7827.55 on Windows with software WebGL and a 1440 × 1040 viewport. Checks exercised turn sequences and their inverses, rapid queuing, cancellation, undo/redo, reset with work pending, history branching, reproducible seeds, camera drag and pose controls, and painting from a 3D sticker pick. The browser observed an intermediate WebGL frame while the committed facelets still matched the preceding snapshot. It independently compared committed facelet strings with the fixture replay and checked the rendered scene after completing and cancelling turns.

The 2D checks used keyboard input on all 54 stickers. A bad center and a single-edge-flip draft displayed diagnostics and left the playable state intact. Applying a legal draft returned focus to **Edit stickers**. Undoing the import replayed the preceding snapshot. Mobile Chromium at 390 and 320 CSS pixels exercised touch painting and checked layout width. The browser also exercised reduced motion, changing the motion preference with turns pending, a forced no-WebGL view, and reload clearing the session. Desktop and mobile screenshots were inspected. All 16 observed requests stayed on the local preview origin. The run had zero HTTP errors and zero uncaught page errors.

## Acceptance and remaining risk

Phase 1 passed all required acceptance checks. The selected architecture uses canonical turn notation while the view reports its inspection pose. The sandbox accepts the canonical palette and keeps slices out of the move alphabet. The independent fixture task used `gpt-6.2-astra/high`. The primary session settings were not changed or independently verified.

Browser evidence is from one Chromium family with software rendering and emulated mobile input. Native mobile browsers, Safari, Firefox, physical GPU behavior, and assistive-technology announcements remain untested. Vite reports a size warning for the lazy-loaded 3D chunk, approximately 941 kB minified and 248 kB gzip. The main application chunk is approximately 242 kB minified and 76 kB gzip. The pinned React Three Fiber version also emits a Three.js clock deprecation warning. Production network performance and hosted CI remain unverified.

Phase 2 acceptance requires a pinned browser solver feasibility check, independent replay of a seeded solution corpus, a cancelable worker that discards stale results and loads tables locally, deterministic tutor controls, and recovery driven by the observed cube state. Approval is required before starting that work.
