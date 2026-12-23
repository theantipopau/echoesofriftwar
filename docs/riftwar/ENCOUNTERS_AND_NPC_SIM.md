# Encounters, schedules and progression authoring

This is an implementation brief for after the existing quest chain passes parity. It does not replace the current player controller or damage model. Work in the smallest agreed ticket.

## Actors people can recognise at the gameplay camera

| Actor | Recognition cue | Initial behaviours | First review |
|---|---|---|---|
| Crydee watch | Brim, wool mantle, visible duty token | Change of watch, short warning, rejoin post | Can player identify nearest guard without an icon? |
| Quay worker | Apron, load held low, rope on rail | Carry, set down, unload, stop safely for dialogue | Does the loop finish without hand sliding, blocked exits or duplicated props? |
| Tsurani patrol | Compact panel silhouette, direction signal | Search, regroup, intercept, disengage; parley only in approved encounter | Same silhouette reads against wood, mud and smoke without faction colour. |
| Moredhel scout | Narrow travel layers, scouting tool | Observe, warn allies, retreat, possibly talk by encounter rules | Same species can occupy non-hostile roles; identification uses kit and behaviour. |
| Troll | Asymmetric profile and deliberate foot placement | Warn off intruder, commit, recover, return to territory | First attack is readable at default zoom on lowest graphics preset. |
| Culvert Overseer | Original design, distinct upper silhouette against water | One clearly timed attack, one positional pressure effect, recovery | Telegraph is visible with audio off and reduced motion on. |

## Combat tuning method

First instrument the existing command and attack life cycle. For one authored test attack, define start, active window, recovery, allowed movement and cancellation rules relative to a monotonic simulation time. Initial tuning only: slow troll wind-up 0.65-0.95 s, hit window 0.12-0.20 s, recovery 0.7-1.1 s. Keep at most one damage event per eligible target per swing unless explicitly multi-hit. Transition on committed state and event timing, not particle impact. Confirm range and facing once per simulation step using the existing collision queries, not mesh render bounds. Lock frame-rate independence and compare test replays at 30/60 FPS before tuning reaction windows. Check obstruction, death during wind-up, dodge across active window, knockback at a seam and no retained hitboxes after unload.

For the original Culvert Overseer, favour a readable two-beat encounter over multi-phase spectacle: force the player to leave a threatened lane, then reward a safe recovery window. Mist and water should not obscure that lane. Avoid artificial stat inflation. If stealth and parley are added, do not make all branches shorter and better than combat; trade time, information, safety or rewards while preserving core progress. Document these trade-offs rather than hiding a uniquely optimal route.

## Scheduling model

Author named task anchors with a workable path and a neutral fallback. Each routine is an ordered set of eligible tasks (`post`, `work`, `travel`, `shelter`, `recover`), driven by time band and durable quest state. Priority order: safety/encounter > required quest interaction > normal work > idle. Simulate full nav and animation only for nearby actors; for unloaded zones retain state and resolve an appropriate anchor on load, out of sight when possible. All quest-critical NPCs must remain discoverable after failing a route or reloading during a transition. Reusing anchor IDs is fine only across mutually exclusive variants. For first pass, author three tasks per key NPC and two alternative post-dispatch work assignments. Don't add city-wide economic simulation.

## Encounter/story intake card

For every new encounter write: stable ID and associated region/anchor; era and source status; faction goal independent of the player; what the player can observe before triggering it; eligible approaches; states and exact exit actions; repeatability; fallback if quest NPC is unavailable; before/after effects; asset and audio IDs; budget and base SHA; positive and negative tests. Keep difficulty and drop tables data-driven. For an optional encounter, document how a player learns the trade-off through the scene rather than from a wiki.

## QA playtest

Observe a fresh player through the quay, fork and final room without coaching. Record route confusion, whether they can name the threat before attack, whether the patrol and garrison look distinct, and what world change they noticed on return. Capture one clean run and one interrupted run; both must remain completable. Use failures to correct path and animation cues before increasing content volume.
