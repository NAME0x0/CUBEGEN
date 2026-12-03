# CUBEGEN Phase 6 release QA

Local release checks passed. CUBEGEN is published in the public `NAME0x0/CUBEGEN` repository, with GitHub Pages and a Vercel Hobby deployment. The first-party source and deployed app use the [MIT license](../LICENSE). [Repository](https://github.com/NAME0x0/CUBEGEN) · [GitHub Pages](https://name0x0.github.io/CUBEGEN/) · [Vercel](https://cubegen-ten.vercel.app/)

## Release changes

- The sandbox keeps its exact turn controls and the 2D editor available while 3D loads, after a failed 3D download, and after WebGL context loss.
- The tutor keeps keyboard focus on playback, checkpoint, and reported-turn controls during animation. Search cancellation or completion returns focus to the solve button when Cancel held focus. A live status describes the committed checkpoint at the chosen hint level.
- Strategy jobs keep a persistent status, place Cancel beside the active submit button, and restore focus when it disappears. Inspecting a discovery result focuses the effect heading. Scrollable result tables have keyboard focus targets, and sticker previews describe position, color, and change status.
- Field borders and sticker focus indicators are easier to distinguish. The paste field references its validation error. History is keyboard-scrollable. The build includes third-party license notices and an explicit icon declaration.

## Verification

| Check                          | Verified result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clean install and local checks | `npm ci --offline --no-audit` installed 211 packages in a fresh temporary checkout copy using the existing npm cache. `npm run check` passed Prettier, zero-warning ESLint, 177 tests, strict TypeScript, and the production build on Windows with Node 25.6.1 and npm 11.20.0.                                                                                                                                                                                                                   |
| Registry audit                 | `npm audit --json --fetch-retries=0 --fetch-timeout=15000` returned zero known vulnerabilities in its 238-entry dependency inventory. The initial sandboxed request failed; a registry-enabled retry completed.                                                                                                                                                                                                                                                                                   |
| Root production preview        | Chromium 149.0.7827.55 exercised the complete workflow below, including all four workers and independent export replay. Normal requests were local static GETs with no HTTP failures or uncaught page errors.                                                                                                                                                                                                                                                                                     |
| Optional project base          | `npm run build -- --base=/CUBEGEN/` and a matching Vite preview served the HTML, JS, CSS, lazy 3D view, all four workers, and all four license files with HTTP 200 under `/CUBEGEN/`. The worker checks solved a one-turn cube, returned the unrestricted inference count, checked all 48 bounded planning candidates, and found `D U` as an alternate spelling of `U D`.                                                                                                                         |
| Accessibility and layouts      | Inspected desktop at 1440 × 1000 and emulated touch at 390 and 320 CSS pixels. Verified keyboard focus through animated tutor playback, search cancel and completion, question targeting, discovery inspection, and lab job cancel and completion. The mobile checks covered reduced motion, no WebGL, keyboard draft entry, a paste error, and no page overflow. axe-core 4.12.1 reported zero violations for the tested WCAG A/AA rules on interactive desktop results and the mobile 2D draft. |
| 3D fault paths                 | Chromium aborted the optional 3D chunk and still committed an exact `R` turn. With that download held open, the app committed `F` before releasing it. Injected context loss during an active `B` turn committed it once.                                                                                                                                                                                                                                                                         |
| Privacy and reset              | Reset cleared the cube, draft, observations, and benchmark results. Reload started from solved. The tested origin had zero web-storage entries, cookies, IndexedDB databases, Cache Storage entries, or service-worker registrations.                                                                                                                                                                                                                                                             |

### Concrete trace

1. Scramble with seed `20261202`. The browser obtained 25 turns from history. The independently sourced facelet maps produced the same scrambled state. The solver returned 22 HTM. Independent replay and tutor playback both reached the solved serialization, including checks after the first and third checkpoints.
2. From solved apply `D`. The reference clockwise table sends L7–L9 to F7–F9. Enter the white-layer preset and the observed front, `FFFFFFLLL`. Inference reports 161,280 legal completions. Answer the suggested `R6` question with red, its color in the reference state. The count drops to the predicted 36,864.
3. Verify `D'` with goal orange at L9 and the aligned white layer protected at every boundary. The reference permutation sends F9 back to L9 and leaves the white layer fixed. The certificate reports zero states with the goal before the turn, all 36,864 afterward, and all 36,864 protected at both boundaries. Applying the turn solves the concrete sandbox and invalidates the old certificate.
4. Generate `[R, U]` as `R U R' U'` and compare the displayed after-state against the reference maps. Export a matched benchmark for seeds `20261202` and `20261203`. Both conventional routes use 22 HTM and both macro-first routes use 26 HTM. Independent replay of every exported route reaches solved. All four routes exceed the 18-HTM target.

Reference move evidence comes from the checked-in destination-to-source tables and the published definitions they cite. [Independent fixture](../tests/fixtures/outer-turns.ts) · [Kociemba facelet moves](https://kociemba.org/math/CubeDefs.htm)

### Dependencies and notices

Vite generated `dist/licenses/third-party.md` for the ten npm packages found in the production bundle. The installed React Three Fiber tarball omits the license text, so the static license directory supplies the exact `v9.8.2` upstream MIT text. Its Git blob hash matched `493cfb3c8335c31bea327e0e27a8cb22004111d7`. The React notice covers the Meta React Reconciler code embedded in Fiber. A separate MIT notice covers the vendored Cube.js code in the solver and strategy workers. [Vite license output](https://vite.dev/config/build-options.html#build-license) · [React Three Fiber LICENSE](https://github.com/pmndrs/react-three-fiber/blob/v9.8.2/LICENSE) · [Vendored Cube.js notice](../public/licenses/cubejs.txt)

GitHub Actions passed on Ubuntu using Node 24, `npm ci`, and `npm run check`. [Quality checks](https://github.com/NAME0x0/CUBEGEN/actions/runs/47062728214) · [Workflow](../.github/workflows/ci.yml)

### Performance

Three page loads per build used fresh Chromium contexts, loopback Vite preview, no throttling, and software WebGL. The baseline medians were 572 ms to first contentful paint and 712 ms from navigation to the canvas appearing. Delaying the lazy request by two animation frames raised those medians to 708 and 1,481 ms, so the final build requests 3D as soon as the shell mounts. The final medians were 624 and 751 ms. The final first-contentful-paint runs ranged from 612 to 1,072 ms.

In the final full workflow, a normal animated `U` turn reached the queue in 9 ms and committed in 224 ms. The initial inference and answer took 437 ms together. The two-case benchmark reported 2.89 s for its cold solver-table initialization. These are individual browser observations.

Implementation and integration were handled by the primary agent. The dependency inventory, alternate-base verification, and Strategy Lab accessibility work used `gpt-6.2-sol/medium`. An independent integration review used `gpt-6.2-astra/high` and identified the additional tutor focus cases verified above.

## Hosted verification

The initial public commit was `063e7b6`. GitHub Pages ran the Vite build at `/CUBEGEN/` and serves it over HTTPS. Vercel built at `/` using `npm ci`, Node 24, and the Vite preset. The Vercel project is linked to `NAME0x0/CUBEGEN`. Both sites serve the first-party MIT notice. [Initial commit](https://github.com/NAME0x0/CUBEGEN/commit/063e7b6) · [Pages deployment](https://github.com/NAME0x0/CUBEGEN/actions/runs/47062728141) · [Initial Vercel deployment](https://vercel.com/name0x0s-projects/cubegen/6eGfHMZCLmAreJUVWnimdUjvi5YG)

Chromium repeated the traced solve, inference, certificate, and benchmark export on both production URLs. All four workers loaded from each site's expected path. The desktop flow had no request failures or uncaught errors, and emulated mobile verified the keyboard and touch paths with WebGL disabled.

Vercel reported that `cubegen.vercel.app` is in use and inaccessible from this Hobby workspace. It assigned and verified `cubegen-ten.vercel.app`.

## Remaining risk

The largest build chunk remains the lazy 3D view, about 941 kB minified and 248 kB gzip. Vite emits its size warning. Local software-WebGL timings vary and leave real-device performance unresolved. Native mobile, screen-reader output, and other browser engines remain untested. The npm audit covers known registry advisories at the time of execution.
