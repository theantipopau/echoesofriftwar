# Claude Code work orders

## Current visual passes | choose one only, after the audit

### LP-01 | Dialogue outfit/materials, no rig rewrite

```text
Work only in the approved art worktree. Read docs/riftwar/VISUAL_POLISH.md and LOCAL_REFERENCE_WORKFLOW.md. Resolve docs/ref_images or E:\RPG Game\Echoes of the Riftwar\docs\ref_images with a quoted path. Visually open 3 to 5 actual local references. Log filename, one useful feature, the original decision it informs, and reuse status; do not import the source image as a texture.

In Long Acre, make one dialogue outfit read better. Keep the existing rig, appearance IDs and dialogue. Capture the current scene with locked camera, time and settings. Compare three flat-grey silhouette options at gameplay and dialogue zoom; stop for selection before doing a full art pass if no direction has been approved. Then improve one tunic and mantle, plus headwear/hair fit only if it fits the ticket. Turn reference principles into original form: broad shape, layered joins, purposeful seams, wool roughness and directional hair masses. No extra detail visible only from Blender zoom.

Use Blender MCP only against the confirmed sandbox scene. Deliver source or reproducible bpy script, validated GLB and provenance. Verify required morphs, presets, socket fit, creator and dialogue render; show matching A/B shots, neutral material swatch, and a short walk/turn/stop clip (do not retime it here). Report p95 frame time and draws over the same scene where measurable. If Blender or browser proof is blocked, label that explicitly. Do not edit gameplay logic, lighting globally, the rest of the roster, lockfiles or unrelated asset kits. Stop after one proof. No push, merge or deploy.
```

### LP-02 | Cottage and inn lighting comparison

```text
In the approved visual worktree, inspect one bright cottage and one dark inn on the existing renderer. Pick three local references for practical light, timber value and room layout. Record matching before shots. Compare normal, no bloom and isolated light/emissive views if a safe local debug path already exists. Identify whether exposure, emission, bloom or light placement is driving the appearance before proposing a change.

Fix only the cottage's lighting hierarchy. Retain warmth, recover nearby floor and beam detail and keep the exit legible. Capture the inn afterward as a negative control. Keep global exposure, quests, door collision, time of day and camera settings unchanged unless specifically authorised. Measure comparable runtime cost and show all settings. Stop after one matched fixture and report. No push, merge or deploy.
```

### LP-03 | Animation proof on one existing rig

```text
Audit the live controller speed, in-place/root-motion convention, bind pose, named clips, event timings and socket mapping. Use only cleared motion sources or original keyframes. Capture current idle, walk, turn and stop with scripted input. Improve one movement transition or one approved strike, not both. Before adding secondary motion, show contact poses, actual in-engine foot drift, socket alignment and clip loop endpoints. Preserve the controller and gameplay hit timings. Test at 30 and 60 FPS if available and report what was not run. Deliver a reproducible Blender export and matched in-engine clips with frame pacing evidence. Do not add dependencies or rewrite a state machine. Stop after one motion proof. No push, merge or deploy.
```

## Earlier regional prompts (only if selected by the live roadmap)

Use the separate `PASTE_INTO_CLAUDE.txt` for the initial read-only handoff. After the audit, select only one prompt per agent. These prompts are ASCII and contain explicit stop conditions. For separate checkouts, see [Claude Code worktree guide](https://code.claude.com/docs/en/worktrees). Base both agents on a verified commit that contains the current integration work. Worktrees isolate Git files, not a shared Blender process or asset store; allocate separate processes or serialise MCP writes.

## Systems agent: preserve the dispatch contract

```text
Continue the active Three.js branch using the audited integration base. Read CORE_AND_WORLD.md and VERTICAL_SLICE.md under docs/riftwar. Work in the approved systems worktree. Record base HEAD and dirty status; stop if existing changes overlap.

Implement one dispatch parity test or repair one audited regression, whichever the agreed ticket specifies. Preserve stable quest, item and actor IDs and the actual acquisition contract. Cover the expected turn-in, missing-item denial, duplicate submission, route lock before and unlock after, and reload or revisit when relevant. If a necessary test script is absent, report it instead of claiming it passed; do not install tooling unless approved.

Do not edit models, art documents, renderer architecture, new quests, lockfiles or major schemas unless the ticket explicitly includes them. Run local targeted and existing integration checks. Stop after one bounded ticket. Report base and tip, changed files, exact commands/results, evidence, local/committed state and the next blocking edge. Do not push, merge or deploy.
```

## Visuals agent: first true Crydee module

```text
Continue the current Three.js rebuild in the approved art worktree. Read docs/riftwar/ART_BIBLE.md, BLENDER_PIPELINE.md and REFERENCE_LIBRARY.md. Study P01, H01, H02 and S01 as reference only. Do not re-create any copyrighted composition or download reference-only files. Inspect the connected Blender MCP and verify the target sandbox scene; do not install or replace the connector.

Deliver one original 4 m Crydee wall and quay transition proof, not the whole town. Use existing axis and pivot conventions. Produce an editable source file or reproducible bpy script, separate simple collider, GLB, marked attachment/snap points, provenance and counts. If no integration stub exists, coordinate the agreed asset manifest path with Systems; do not touch quest logic. Show one normal-camera and one side-lit in-engine capture. Verify dimensions, seam, collision, snap, material and absence of browser asset errors. If MCP is unavailable, stop after the script and label unexecuted outputs. No push, merge, deploy, or overwriting someone else's Blender scene.
```

## Visuals agent: rig or VFX proof (after first asset passes)

```text
Choose only the approved ticket: one patrol pose/locomotion proof OR one Rift effect proof. For a patrol, import one cleared rig, export idle/walk/hit and one hand socket, then verify stride, material and skin in Three.js. For Rift VFX, build charge, active and fade for one existing event. Use an original silhouette and readable timing; provide reduced-motion and low-tier variants. Do not alter damage, quest rules or AI. Capture the view at normal camera with raw settings and trace your source and changed paths. Stop at that proof and report rejected or untested cases. No push or deploy.
```

## Integration agent: prove before merging

```text
Review only the proposed revisions from Systems and Visuals. Verify ancestry, clean scope, declared evidence and asset license status. Keep the two agent commits separate until the combined check passes. Run production build and the existing checks. Smoke the browser under the actual base path. Test an expected and a rejected dispatch flow, one saved revisit, and normal-camera before/after screenshots. Record failures, not-run tests and whether commits remain local. Do not merge, deploy or push unless Matt explicitly authorises it. Stop with a go/no-go report and one smallest fix.
```
