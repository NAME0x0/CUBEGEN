# Changelog

## Unreleased

- Added guided physical-cube entry with face orientation, automatic exact sticker checks, and a direct handoff to the solver when the entry identifies one legal cube.
- Reorganized the interface into Practice, Solve, Analyze, and Strategy. Solve keeps the live cube beside step controls, shows the turn being applied, and leaves playback paused until the user starts it.
- Added the exact 3×3 engine and a sandbox with animated outer turns, seeded scrambles, history, and separate sticker drafts. The 2D editor and controls work while the 3D view loads and if it fails.
- Added a local worker solver with exact replay, step-by-step visual guidance, and recovery from reported physical turns.
- Added exact counts for partial sticker clues, pose hypotheses, questions with answer counts, and session-only planning preferences.
- Added planning certificates for supported goals and preservation constraints across every compatible cube state.
- Added macro inspection, bounded effect discovery, and matched-corpus benchmarks with replayable JSON export.
- Added keyboard focus and status updates for tutor and strategy jobs, plus bundled dependency notices for the production build.

[Phase reports](README.md#current-gate)
