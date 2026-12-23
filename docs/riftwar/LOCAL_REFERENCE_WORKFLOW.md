# Reference images | local Windows workflow

Author-provided location: `E:\RPG Game\Echoes of the Riftwar\docs\ref_images`. Default portable location is `<repo>/docs/ref_images`. This delivery cannot see that E: drive; Claude Code should inventory it locally before naming files. A Git worktree does not automatically copy untracked images. Prefer pointing the worker at the existing directory by environment override rather than copying the archive into each worktree. If Claude is in WSL the directory may be `/mnt/e/RPG Game/Echoes of the Riftwar/docs/ref_images`, but verify that mount exists before use. Do not create an empty lookalike folder and call that success.

## Inventory (optional included script, Node.js 18+)

From the active repo in PowerShell, with this pack's `tools/riftwar/` copied into the checkout:

```powershell
$env:RIFTWAR_REF_DIR = 'E:\RPG Game\Echoes of the Riftwar\docs\ref_images'
node .\tools\riftwar\reference-inventory.mjs --root "$env:RIFTWAR_REF_DIR"
```

Without flags the script uses `RIFTWAR_REF_DIR`, then `docs/ref_images` relative to execution directory. It emits JSON to stdout, never imports images and never reads metadata from or opens image files. It lists likely image files, size, relative path and viewer eligibility hints. If saving output for a session, redirect or use `Out-File -Encoding utf8` to a local untracked scratch location. Remove the environment override when returning to another project. In Git Bash a Windows absolute path quoted as a literal can work with Windows Node; in WSL/Linux use the mounted path. Never put an absolute E: drive dependency into `src`, `public`, Vite, CI or asset manifests shipped with the game.

## Turn a folder into actionable references

1. List only. Pick 3-5 images per ticket by visually opening supported files in Claude Code or the approved image viewer. Do not assume names imply their contents. Mark unsupported formats or inaccessible files, then use accessible substitutes. Don't load the entire folder into context. Don't upload restricted art to external model services or generative asset endpoints unless cleared.
2. Make a short working board. Assign precisely one job to each visual: silhouette, material breakup, construction, pose, lighting or composition. Link an existing library ID only if you know the file matches that source. Local path alone is not license evidence. If unknown, set `reference-only, source unverified`; do not treat it as a production texture.
3. Use a reference-to-decision card for every asset/shot: observed feature, what to borrow as a principle, what not to copy, exact build choice and acceptance camera. Record creator/source/reuse in a local brief. If the reference image has also appeared in the public catalogue, retain its original source link.
4. Compare current and candidate at matching camera and lighting. A better-looking render in Blender cannot substitute for the actual Three.js screenshot. Stop one proof for Matt to review before making variants.

### Example card (placeholders, not names found on disk)

| Field | Example |
|---|---|
| Ticket | LP-01 Long Acre dialogue outfit proof |
| Local image | `<relative filename from inventory>` |
| Published library cross-check | K03 if this is the matching brigandine object; otherwise unverified |
| Use for | Rivet rhythm and fabric tension, not overall silhouette |
| Art decision | Keep simple mantle, taper forearm, add a raised hem seam at interaction distance |
| Do not copy | Exact pattern, pixels or distinctive decoration; no reference art in `public/` |
| Verify | Same dialogue camera, neutral swatch, walk/contact clip, equipment preset smoke |

The script is tooling only. It is not a Blender connector, runtime integration or image loader. Where any rights or generated image permissions are unclear, provide the verbal feature brief instead and keep the image local.
