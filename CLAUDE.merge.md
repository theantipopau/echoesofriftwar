# Echoes of the Riftwar | Project guidance to merge

- Continue the active Three.js implementation. Existing local decisions take precedence over an old public snapshot. `docs/riftwar/ROADMAP.md` supplies proposed gates; `docs/riftwar/BASELINE_AND_DOCS.md` distinguishes evidence from proposals.
- Read the relevant brief before each ticket. Preserve existing saves, IDs, controls and quest outcomes unless the ticket explicitly changes them. Keep scene nodes and renderer types out of durable game state.
- Never call a visual complete from Blender alone. Show normal-camera in-game captures and record machine/browser/build/settings. Test both expected and rejected paths where possible. Do not silently skip checks.
- Treat novels and era-appropriate atlas material as lore authorities, published art and adaptations as interpretation, and original quest content as original. Use the reference IDs and do not copy external pictures, models or distinctive adaptation artwork into the build without clearance.
- Allocate disjoint worktree scopes and independent Blender files. Do not reset, force-push, merge, deploy, overwrite a source scene or discard local work without authorisation. Stop on an ownership conflict.
- Handoff: base and tip SHA, worktree and dirty status, changed files, exact commands/results, evidence paths, known gaps, status of commit/push/merge, next ticket. Report not run honestly.

- For the current art pass, use `docs/riftwar/VISUAL_POLISH.md` and `LOCAL_REFERENCE_WORKFLOW.md` first. The live Long Acre story is the immediate baseline. Require matched before/after screenshots or motion in the real runtime; do not accept a prettier Blender render alone.
