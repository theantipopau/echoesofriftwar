# Echoes of the Riftwar: Copilot Instructions

Read `ECHOES_OF_THE_RIFTWAR_MASTER_DIRECTION.md` when planning product, narrative, visual, asset, audio, UI, world-building, or roadmap work.

## Project rules

- Treat the checked-out code as the source of truth.
- This is a TypeScript project moving from Babylon.js to Three.js. New work goes in the Three.js layer; see `CLAUDE.md` and `ROADMAP.md`.
- Do not extend the Babylon renderer except to fix faults in it.
- Preserve existing working behaviour unless the current task explicitly requires changing it.
- Prefer small, reviewable vertical slices over broad rewrites.
- Before editing, inspect the relevant implementation and identify the files involved.
- Do not claim a feature works without validating it.
- Run the typecheck, tests, and production build after meaningful changes.
- Add tests for changed quest, dialogue, save, progression, or content-validation logic.
- Keep game content data-driven where the current architecture supports it.
- Do not add dependencies without explaining why existing capabilities are insufficient.
- Do not add unlicensed assets, music, sound effects, or voices.
- Do not imitate or clone identifiable real voices.
- Record asset source, licence, and usage rights.
- Maintain subtitle fallback for voiced dialogue.
- Update documentation only to reflect work actually completed.
- Do not weaken tests or silently swallow errors.
- Do not rewrite unrelated systems while implementing a focused task.
- Report files changed, validation performed, known limitations, and the next recommended slice.
`