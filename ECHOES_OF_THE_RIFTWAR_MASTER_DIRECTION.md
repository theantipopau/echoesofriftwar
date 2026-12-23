# Echoes of the Riftwar: Master Creative and Production Direction

**Document purpose:** Turn the current systems-led Babylon.js prototype into a distinctive, playable, story-rich vertical slice with a coherent visual identity, authored environments, stronger combat feedback, scalable content production, and responsibly implemented voice performance.

**Repository reviewed:** `theantipopau/echoesofriftwar`, current `main` branch as publicly visible on GitHub.

**Recommended product target:** A polished 30 to 45 minute vertical slice set across Crydee, the Forest Outskirts, the Warfront Approach, and the Culvert Breach. It should demonstrate the emotional and mechanical promise of the full game without attempting to build the entire campaign first.

---

## 1. Executive Direction

Echoes of the Riftwar does not primarily need more systems. It already describes a useful foundation: Babylon.js rendering, multiple connected regions, real-time combat, quest prerequisites, conditional dialogue, inventory and equipment, world-state changes, mini-dungeons, and JSON-driven content. The immediate problem is that the experience is still presented as a prototype. The next stage should convert existing systems into an authored game experience.

The most important shift is:

> Stop proving that the systems can work. Start proving that one memorable chapter can work.

Build one complete opening chapter that has:

- a clear player fantasy
- a compelling inciting incident
- a readable beginning, escalation, climax, and consequence
- one strong visual identity
- characters with distinct motives and voices
- responsive combat and interaction feedback
- visible changes to the world after player decisions
- a reliable save and resume path
- a stable performance budget
- an asset pipeline that can be reused for later regions

The goal is not maximum content. The goal is maximum confidence that every future region can be built using the same creative and technical pipeline.

---

## 2. Honest Assessment of the Current Project

### 2.1 What is already valuable

The current project has several foundations worth preserving:

- A Babylon.js and TypeScript base.
- A data-driven content pipeline for quests, NPCs, enemies, items, regions, and dungeons.
- Multiple named areas with progression between them.
- Conditional dialogue and world-state tags.
- Quest objective types and prerequisite chaining.
- Inventory, equipment, combat, enemy patrol, and aggro systems.
- A reusable mini-dungeon concept.
- Separation between content definitions and runtime systems.

These are not minor achievements. They are the structure needed to create content efficiently once the presentation layer and narrative standards are established.

### 2.2 What is strategically weak

The project currently risks becoming a collection of functional systems rather than a cohesive game. The greatest likely weaknesses are:

- placeholder or primitive visual assets
- insufficient environmental storytelling
- limited visual hierarchy and scene composition
- a generic player character and enemy presentation
- dialogue that exists mainly to move quest state forward
- limited animation and combat feedback
- minimal soundscape and music identity
- little cinematic framing or authored pacing
- HTML-style interface elements that may not match the world
- no clearly defined asset specification or art bible
- no voice production pipeline
- no vertical-slice acceptance criteria
- historical documents that describe different engine states and may conflict with current code

### 2.3 The core opportunity

The strongest concept is already present: a connected frontier that changes in response to quests, recovered intelligence, Rift activity, and player choices. This should become the game's defining promise.

A useful creative pillar is:

> The frontier remembers what the player does.

Every major quest should affect at least two of the following:

1. Physical space
2. NPC position or availability
3. Dialogue
4. Enemy presence
5. Ambient audio
6. Lighting or weather
7. Access to a route or resource
8. Reputation or relationship state
9. Future quest options
10. Epilogue or chapter summary

---

## 3. Product Vision

### 3.1 One-sentence pitch

An isometric action RPG in which a fractured frontier changes visibly and narratively as the player investigates Rift incursions, chooses whom to trust, and carries the consequences toward Krondor.

### 3.2 Player fantasy

The player should feel like:

- a capable but vulnerable traveller entering a region under pressure
- an investigator who notices clues others dismiss
- a defender whose intervention can save or condemn communities
- a growing combatant whose equipment and abilities visibly improve
- a participant in a war larger than any one quest
- a person remembered differently by different factions

### 3.3 Design pillars

#### Pillar 1: Reactive frontier

Locations, routes, NPCs, enemy pressure, sound, and lighting respond to quest and story state.

#### Pillar 2: Compact authored adventures

Each region contains a small number of purposeful spaces rather than large empty terrain. Every path should offer story, danger, discovery, or atmosphere.

#### Pillar 3: Readable, weighty combat

Combat should be easy to understand, responsive, and visually clear. Hits must feel impactful even before the system becomes mechanically deep.

#### Pillar 4: Character-led storytelling

The war is understood through people. Every major NPC needs a goal, fear, contradiction, relationship, and change over time.

#### Pillar 5: Stylised illustrated world

The visual target should be achievable by a small developer. Prefer a coherent stylised look over attempted realism.

---

## 4. Recommended Vertical Slice

### 4.1 Scope

Create one complete chapter titled provisionally:

**Chapter One: Ash on the Eastern Road**

Use the regions already named in the repository:

- Crydee
- Forest Outskirts
- Warfront Approach
- Culvert Breach
- Outer Roads to Krondor as the closing reveal or short playable epilogue

### 4.2 Chapter structure

#### Opening: Crydee under strain

The player arrives during an uneasy routine. Refugees are being counted, supplies are missing, and soldiers disagree about whether the danger is banditry, infiltration, or the Rift. The player meets three recurring characters whose goals conflict.

The opening should teach:

- movement
- camera control
- interaction
- dialogue choices
- inventory
- basic combat
- quest tracking

Do not communicate all of this through message boxes. Teach each mechanic through a practical problem.

#### Rising action: Forest Outskirts

The forest should shift from familiar to unnatural. Evidence suggests that the missing dispatches are part of a larger plan. The player chooses whether to prioritise a stranded civilian group, pursue the courier trail, or secure supplies.

The order of these actions should change:

- who survives
- available supplies
- which NPC reaches the warfront
- a later route through the Culvert
- one combat encounter

#### Escalation: Warfront Approach

The player sees the scale of the conflict. Trenches, damaged carts, abandoned campfires, field markers, and distant magical disturbance tell the story before exposition does.

The player learns that the stolen dispatches reveal a weakness in the frontier defence. A commanding officer wants them recovered immediately. Another character argues that the Culvert was sealed for a reason.

#### Climax: Culvert Breach

The Culvert should be a short, authored mini-dungeon with:

- a visual motif introduced earlier
- environmental clues
- one traversal or interaction challenge
- two distinct combat spaces
- a midpoint reveal
- a boss with readable phases
- a meaningful choice involving the dispatches or a trapped person

#### Consequence: Return and eastern road

Returning to Crydee or the warfront should make the player's effect obvious. Change NPC locations, dialogue, lighting, ambient loops, fortification state, and available routes.

End with a short playable movement onto the Outer Roads to Krondor, a distant vista, a voice line or text exchange, and a chapter title card.

### 4.3 Vertical-slice acceptance criteria

The slice is complete only when:

- A new player can finish without developer intervention.
- The primary quest path is clear without constant objective markers.
- At least one decision produces an obvious immediate consequence.
- At least one earlier action changes the Culvert experience.
- At least one consequence is visible after returning.
- Combat communicates attacks, damage, danger, and defeat clearly.
- The environments do not look like primitives placed on empty ground.
- Major dialogue has final-quality writing and edited voice performance.
- All menus needed for the slice are visually coherent.
- Save and load preserve the important world state.
- Performance remains stable on the defined target hardware.
- Copyright and licences for every shipped asset are documented.

---

## 5. Storytelling Improvement Plan

### 5.1 Build a narrative bible before expanding quests

Create `docs/NARRATIVE_BIBLE.md` containing:

- central premise
- tone and thematic statement
- player role and known history
- rules of the Rift
- political and military situation
- geography
- technology and magic boundaries
- factions
- timeline
- pronunciation guide
- character biographies
- relationship map
- chapter summaries
- secrets known by the writer but not the player
- prohibited contradictions

The most important section is **Rules of the Rift**. Mystery is strongest when the author knows the rules. Define:

- what the Rift is
- what it can and cannot do
- how it affects matter, memory, animals, weather, and people
- what signs precede an incursion
- whether its effects can be reversed
- what different factions incorrectly believe
- what using Rift power costs

### 5.2 Character template

Every major NPC should have:

```md
Name:
Role:
Public goal:
Private need:
Fear:
Contradiction:
Relationship to the war:
Relationship to the Rift:
Opinion of the player at first meeting:
What changes that opinion:
Speech rhythm:
Vocabulary:
Physical behaviour:
Signature image or prop:
Secret:
Quest function:
Arc across the vertical slice:
Possible later payoff:
```

Avoid NPCs who exist only to distribute quests. A quartermaster can be ashamed of an earlier logistical failure. A scout can resent command but conceal a personal reason for returning to the Culvert. An injured courier can remember fragments that become less trustworthy as Rift exposure grows.

### 5.3 Scene design rather than information delivery

Each dialogue scene should contain:

- an immediate objective
- conflict, uncertainty, or asymmetry
- a change by the end of the scene
- a reason the scene happens now
- an optional player question or stance
- one memorable concrete detail

Replace lore dumps with pressure. Instead of asking an NPC to explain the war, have the player interrupt an argument over whether to abandon a position. Necessary context emerges through disagreement.

### 5.4 Environmental storytelling grammar

Give each region a repeated visual storytelling language.

#### Crydee

- repaired structures using mismatched material
- ration notices
- marked refugee belongings
- shuttered workshops
- defensive preparations interrupting ordinary life
- local symbols overwritten by military signs

#### Forest Outskirts

- abandoned work sites
- disturbed wildlife patterns
- courier markers
- trees or stones affected by Rift geometry
- evidence of different groups passing through
- increasingly unnatural sound gaps

#### Warfront Approach

- layered fortifications
- supply movement
- triage areas
- damaged standards
- conflicting orders posted or discarded
- distant threats visible before reachable

#### Culvert Breach

- old construction with an original purpose
- later military sealing work
- recent signs of forced entry
- Rift growth that follows a visual rule
- belongings that identify previous occupants
- the boss arena foreshadowed through damage and residue

### 5.5 Codex and lore fragments

Do not begin with a giant encyclopaedia. Use a small journal that records:

- people met
- discoveries
- player conclusions
- unresolved questions
- regional changes

Write entries in the player's voice or as collected evidence. Keep them short. Unlock revised entries when new evidence changes the interpretation.

### 5.6 Dialogue data improvements

Extend dialogue content definitions only after checking current schemas. Useful future fields include:

```ts
speakerId
lineId
text
voiceAssetId
emotion
intensity
gestureId
cameraCue
portraitExpression
conditions
effects
interruptible
repeatPolicy
subtitleTiming
localisationNotes
pronunciationNotes
```

Do not add fields simply because they are listed here. Audit the current runtime and introduce the smallest schema that supports the slice.

### 5.7 Choice design

Prefer choices between values, obligations, or incomplete information. Avoid obvious “good” and “evil” buttons.

A useful choice should alter at least one later scene, even if it does not create a separate campaign branch. Rejoin branches after producing a meaningful consequence.

### 5.8 Narrative quality gates

Before a quest is approved:

- Can the player explain why it matters?
- Does the quest reveal character or world information?
- Does the location change before, during, or after it?
- Is there a memorable action beyond walking and fighting?
- Does the objective make sense within the fiction?
- Can dialogue be shortened without losing intent?
- Is the reward connected to the story?
- Is the consequence represented in gameplay or presentation?

---

## 6. Visual Identity and Art Direction

### 6.1 Recommended style

Adopt a **stylised isometric storybook realism** direction:

- simplified low-to-mid-poly geometry
- hand-painted or painterly PBR-lite materials
- strong silhouettes
- restrained texture detail
- deliberate colour scripting
- soft atmospheric depth
- illustrated UI ornament
- readable characters at gameplay camera distance

This is more achievable than photorealism and more distinctive than untextured primitives.

### 6.2 Visual pillars

1. **War-worn humanity:** patched cloth, repaired timber, dented metal, reused materials.
2. **Natural frontier:** damp earth, moss, roots, weathered stone, wind-shaped trees.
3. **Rift intrusion:** impossible angles, controlled emissive light, colour separation, subtle distortion.
4. **Readable gameplay:** interactables, enemies, hazards, and exits remain visually clear.
5. **Authored composition:** paths, props, lighting, and landmarks direct the eye.

### 6.3 Colour script

#### Crydee

- warm timber brown
- muted ochre
- desaturated green
- smoke grey
- small warm window lights

#### Forest Outskirts

- cool green and blue-grey
- darker soil
- reduced warm accents
- isolated cyan-violet Rift hints

#### Warfront Approach

- ash grey
- churned brown
- faded military cloth
- warning orange from fires
- distant cold Rift light

#### Culvert Breach

- near-black stone
- wet green-grey
- oxidised metal
- controlled teal-violet emissive Rift material
- warm player light for contrast

The Rift colour should be scarce early. Its saturation should increase with narrative proximity.

### 6.4 Scene composition rules

Each playable area needs:

- one primary landmark
- one supporting landmark
- a readable main route
- one optional curiosity path
- a foreground, middle ground, and background composition
- occluders that do not constantly hide the player
- visual contrast around interactables
- controlled sight lines into future spaces

Avoid flat, evenly distributed props. Cluster objects according to human activity and natural processes.

### 6.5 Lighting

Create region-specific lighting presets rather than arbitrary per-scene values:

- sun direction and colour
- ambient intensity
- shadow quality
- fog density and colour
- image processing or tone mapping
- exposure
- emissive multiplier
- interior light rules

Include quality tiers. Shadows and post-processing should degrade gracefully on lower-end hardware.

### 6.6 Materials

Create a reusable material library:

- timber, clean and weathered
- stone, dry and wet
- soil, path, mud, and scorched variants
- iron, bronze, and aged metal
- cloth faction variants
- skin and hair families
- water
- vegetation atlas
- Rift surface, residue, crystal, and distortion variants

Use shared materials and atlases where sensible. Avoid a unique 4K material for every object.

---

## 7. Asset Creation Pipeline

### 7.1 Asset register

Create `docs/ASSET_REGISTER.csv` or JSON with:

- asset ID
- name
- category
- region
- purpose
- priority
- status
- source
- creator
- licence
- prompt or brief
- model version if AI-assisted
- editable source path
- exported runtime path
- polygon budget
- texture budget
- LOD status
- collision status
- animation status
- audio status
- review notes

No asset should enter the shipping build without provenance and licence information.

### 7.2 Directory convention

```text
assets-source/
  concept/
  blender/
  textures/
  audio/
  voices/
  music/
  ui/

public/assets/
  characters/
  creatures/
  environments/
  props/
  materials/
  vfx/
  ui/
  audio/
    ambience/
    sfx/
    music/
    voices/
```

Use stable IDs and lowercase filenames. Do not make content JSON depend on fragile display names.

### 7.3 3D asset workflow

1. Write an asset brief with gameplay purpose, scale, silhouette, material family, damage variants, and camera-distance requirements.
2. Create a concept sheet or annotated reference board.
3. Block out the model in Blender at correct real-world scale.
4. Test the blockout in Babylon.js before detailing.
5. Build final geometry with sensible topology.
6. UV unwrap using shared trim sheets or atlases where appropriate.
7. Create stylised PBR textures.
8. Build collision separately from visual geometry.
9. Create LODs for large or frequently repeated assets.
10. Export glTF or GLB with validated orientation, scale, pivots, material names, and animation clips.
11. Test lighting, shadows, collision, interaction points, and performance in-engine.
12. Add the asset to the register and capture a thumbnail.

### 7.4 Character workflow

For recurring characters, define:

- silhouette
- faction and social role
- colour grouping
- face and hair design
- outfit layers
- signature prop
- damage or state variants
- portrait requirements
- animation requirements
- voice profile

Create a modular character kit before producing many unique characters. Reuse body, garment, hair, and equipment modules while introducing unique silhouette elements for important NPCs.

### 7.5 Animation set

Minimum player set:

- idle with subtle variation
- walk
- run
- turn or directional blending as supported
- light attack
- heavy or ability attack if included
- hit reaction
- death or defeat
- interact
- pickup
- use item
- cast or Rift interaction

Minimum humanoid NPC set:

- idle variants
- walk
- talk gestures
- alert
- cower, injured, work, or guard poses where relevant

Minimum enemy set:

- idle
- patrol
- alert or aggro tell
- movement
- attack wind-up
- attack
- hit reaction
- stagger if supported
- death

### 7.6 AI-assisted concept art

Generative imagery can help explore:

- region mood boards
- prop shape language
- costume families
- colour palettes
- UI frame ideas
- creature silhouettes
- loading-screen compositions

Do not treat the first generated image as a production asset. Use it as concept input, then normalise proportion, perspective, costume continuity, symbols, and palette in an editable workflow.

Store alongside each concept:

- date
- tool and model
- original prompt
- seed if available
- edits made
- intended use
- confirmation that commercial use is permitted under the applicable terms

### 7.7 Example concept prompt framework

```text
Create a production concept sheet for [asset name], used in a stylised isometric dark-fantasy action RPG. Show front, side, rear, silhouette, material callouts, colour palette, scale reference, and two damage or state variants. The world is a war-worn medieval frontier disrupted by controlled teal-violet Rift phenomena. Use practical construction, repaired materials, strong readable shapes, restrained detail, and no text. Avoid photorealism, excessive ornament, modern objects, and generic high-fantasy glow.
```

### 7.8 UI asset workflow

Create a UI kit before redesigning individual panels:

- nine-slice panel frames
- buttons and states
- tabs
- inventory slots
- item rarity treatment
- health, stamina, mana, or Rift bars as applicable
- dialogue frame
- portraits
- quest markers
- map markers
- icons
- tooltips
- focus indicators
- modal scrim

Export assets at multiple density buckets if HTML/CSS rendering requires them, or use scalable vector and nine-slice approaches where safe.

---

## 8. User Interface and Experience

### 8.1 UI principles

- World first, interface second.
- Information appears when relevant.
- Important state is readable at a glance.
- Every interaction has hover, pressed, disabled, and focus feedback.
- Keyboard and mouse remain fully supported.
- UI styling belongs to the same world as the environments.
- The interface remains readable at 16:9, 16:10, ultrawide, and smaller laptop resolutions.

### 8.2 HUD recommendation

Keep the ordinary HUD restrained:

- health and core resource near one corner
- current objective only when changed or requested
- contextual interaction prompt near the focus point or lower centre
- small ability or item shortcuts
- temporary status effects
- no permanently open quest tracker unless selected by the player

### 8.3 Dialogue presentation

For the vertical slice:

- show speaker name
- show subtitle text
- include a portrait or well-composed in-world camera framing
- provide line skip and history
- preserve text after voice finishes until player advances, unless cinematic pacing requires otherwise
- clearly indicate choices
- avoid tiny text and overly wide text blocks
- include speaker colour only as a secondary cue, never the only cue

### 8.4 Accessibility

Include from the start:

- subtitle toggle and size
- voice volume and dialogue volume control
- music, ambience, and SFX sliders
- colour-independent interaction cues
- camera sensitivity
- screen shake strength or disable option
- reduced flashing option
- hold or toggle alternatives where useful
- remappable controls if feasible
- readable focus states
- pause during important text or dialogue where appropriate

---

## 9. Voice and Audio Strategy

### 9.1 Use AI voices responsibly

AI voice can be useful for prototyping and potentially for production, but only when rights, consent, disclosure, consistency, and replacement workflows are controlled.

Do not clone a real actor, celebrity, colleague, friend, or other identifiable person without explicit permission and appropriate rights. Do not attempt to imitate performers from an existing adaptation. Use licensed synthetic voices, commissioned actors, or voice models for which commercial usage is expressly permitted.

Maintain a voice register with:

- character ID
- provider
- model or voice ID
- licence and permitted use
- consent documentation if based on a person
- generation settings
- pronunciation dictionary version
- processing chain
- date generated
- line IDs
- replacement status

### 9.2 Recommended staged approach

#### Stage A: Scratch voices

Generate temporary performances for pacing, subtitle timing, scene review, and writing revision. Mark them clearly as scratch assets.

#### Stage B: Voice proof

Select two major characters and one minor character. Produce a limited polished sample to test emotional range, pronunciation, audio quality, and pipeline reliability.

#### Stage C: Vertical-slice production

Record or generate only the final approved slice. Do not voice the entire planned game before scripts survive playtesting.

#### Stage D: Replacement-ready architecture

Every line must have a stable line ID so an AI scratch line can later be replaced by a human reading without editing quest logic.

### 9.3 Voice casting bible

For each character define:

```md
Character ID:
Apparent age range:
Accent or regional influence:
Pitch:
Pace:
Texture:
Energy:
Emotional restraint:
Education or social background:
Signature speech habits:
Words to avoid:
Pronunciation notes:
Reference mood, without imitating a named performer:
Permitted voice source:
```

### 9.4 Line production data

Use a manifest such as:

```json
{
  "lineId": "crydee_elara_0012",
  "characterId": "elara",
  "sceneId": "crydee_gate_after_raid",
  "text": "The road was quiet. That is what frightened me.",
  "emotion": "contained fear",
  "intensity": 0.45,
  "pace": "measured",
  "pronunciations": ["Crydee"],
  "take": 2,
  "asset": "voices/en/elara/crydee_elara_0012.ogg"
}
```

### 9.5 Audio processing

Normalise the pipeline across all voices:

- remove excessive silence
- remove clicks and obvious synthesis failures
- apply light corrective EQ only where needed
- use gentle compression consistently
- match perceived loudness
- export a browser-friendly runtime format
- retain lossless masters
- test playback across headphones and speakers

Do not over-process voices until everyone sounds equally artificial.

### 9.6 Runtime voice features

Implement:

- stable `lineId` lookup
- graceful fallback to subtitles if audio is missing
- separate voice volume
- preload for imminent conversation lines
- cancellation or fade when dialogue is skipped
- no overlapping lines unless intentionally staged
- subtitle timing independent from frame rate
- localisation-ready folder and manifest structure

### 9.7 Soundscape

Create layered regional ambience:

- base environmental bed
- wind layer
- wildlife layer
- human activity layer
- distant conflict layer
- Rift layer controlled by world state
- interior reverb or filtering where applicable

The world-state system should influence ambience. A secured area should not sound identical to an active breach.

### 9.8 Combat sound priorities

Prioritise:

1. player attack anticipation
2. impact confirmation
3. enemy attack tell
4. player damage warning
5. enemy death
6. loot or reward
7. ability activation
8. low-health state

Avoid playing every sound at equal loudness. Establish audio priorities and concurrency limits.

### 9.9 Music

Use a small adaptive score rather than many unrelated tracks:

- exploration base
- tension layer
- combat percussion or pulse
- Rift motif
- character or settlement motif
- chapter resolution cue

Transitions matter more than track count. Crossfade or layer based on combat, location, danger, and narrative state.

---

## 10. Combat and Game Feel

### 10.1 Immediate priorities

Before adding many skills, improve:

- input responsiveness
- attack wind-up readability
- hit stop or brief impact emphasis
- enemy hit flash or material response
- directional knockback where appropriate
- sound synchronisation
- damage indicators used sparingly
- camera shake with accessibility control
- enemy telegraphs
- death feedback
- loot feedback

### 10.2 Encounter design

Build encounters as compositions, not enemy counts. Vary:

- space shape
- entry direction
- ranged pressure
- cover or obstruction
- hazards
- reinforcement trigger
- retreat or pursuit pressure
- narrative purpose

Every enemy family should test a different player behaviour.

### 10.3 Boss for the Culvert

The Rift overseer should have:

- a recognisable silhouette
- a pre-combat reveal
- three to four highly readable attacks
- a behaviour change rather than merely more health
- interaction with the arena
- a vulnerability taught earlier in the dungeon
- a death or defeat event that changes the environment

Do not use an enormous health pool to simulate difficulty.

---

## 11. World Building and Level Design

### 11.1 Greybox before final art

Rebuild or revise each slice region as a deliberate greybox:

- expected player route
- optional route
- landmark visibility
- combat arenas
- dialogue staging spaces
- transitions
- camera occlusion
- traversal time
- return-path changes

Approve the greybox before detailed art production.

### 11.2 Density standard

At ordinary movement speed, the player should regularly encounter a meaningful beat such as:

- visual discovery
- dialogue
- decision
- combat
- interactable clue
- resource
- route choice
- environmental change

Do not interpret this as a rigid timer. Its purpose is to identify long empty paths.

### 11.3 Return paths

The reactive-world premise becomes powerful when players revisit spaces. Reuse routes with changed:

- NPC populations
- enemy control
- barricades
- weather
- lighting
- debris
- dialogue
- ambient sound
- access points

This creates consequence without requiring a completely new level.

---

## 12. Technical Architecture Recommendations

### 12.1 Audit first

The repository contains historical documents referring to different implementation states. Before large changes, identify:

- which documents match the current Babylon.js code
- which files remain from the previous Phaser architecture
- which managers are actively used
- which content schemas are authoritative
- whether duplicate entry points exist
- whether `public/index.html` and root `index.html` serve different purposes
- whether all documented regions are genuinely playable

Mark obsolete documents as archival instead of leaving contradictory guidance at the repository root.

### 12.2 Asset loading

Create a central asset catalogue or manifest supporting:

- stable IDs
- paths
- asset type
- preload group
- optional versus required assets
- estimated memory cost
- disposal policy
- fallback assets

Load only what the current and likely next region need. Avoid reload loops during transitions.

### 12.3 Scene lifecycle

Ensure every region or dungeon has defined:

- load
- initialise
- enter
- pause
- resume
- exit
- dispose

Track observers, event handlers, particles, sounds, meshes, materials, and timers so repeated transitions do not leak resources.

### 12.4 Save data

Version saved games:

```json
{
  "saveVersion": 1,
  "player": {},
  "inventory": {},
  "equipment": {},
  "quests": {},
  "worldState": {},
  "relationships": {},
  "currentRegion": "crydee",
  "checkpoint": "crydee_gate"
}
```

Add migration functions as schemas change. Never assume prototype saves will remain compatible automatically.

### 12.5 Performance budgets

Set measurable budgets for:

- initial download size
- first interactive time
- active triangles
- draw calls
- material count
- shadow casters
- texture memory
- particle count
- active audio voices
- JavaScript frame time
- garbage collection spikes

Measure before and after each major art pass.

### 12.6 Quality settings

Provide presets controlling:

- render scale
- shadow resolution
- shadow distance
- anti-aliasing
- post-processing
- particle density
- vegetation density
- texture quality if variants exist
- audio voice limits

### 12.7 Debug tools

Add a development-only panel showing:

- FPS and frame time
- active meshes
- draw calls
- triangles
- loaded asset groups
- current region
- player coordinates
- world-state tags
- active quest objectives
- current dialogue node
- enemy AI state

Add commands to teleport, complete objectives, toggle world states, and reset the slice. Keep them out of production or behind an explicit debug flag.

---

## 13. Content Tooling

### 13.1 Schema validation

Validate all JSON content at build or startup. Errors should report:

- filename
- content ID
- field
- expected type
- invalid reference

Check cross-file references such as NPCs, quests, items, regions, dialogue nodes, and world-state tags.

### 13.2 Content linting

Add checks for:

- duplicate IDs
- missing dialogue targets
- unreachable dialogue nodes
- impossible quest prerequisites
- missing item rewards
- regions without valid transitions
- references to absent voice lines
- missing localisation keys
- inconsistent asset IDs

### 13.3 Conversation preview

Create a simple development tool or page that can:

- select an NPC
- set quest and world-state conditions
- display reachable dialogue
- preview choices and effects
- play associated voice files
- identify missing lines

This will make narrative iteration much faster than launching the full game for every change.

---

## 14. Testing Strategy

### 14.1 Automated tests

Prioritise tests for:

- quest prerequisite resolution
- objective progression
- dialogue condition selection
- dialogue effects
- item rewards
- region unlocks
- world-state persistence
- save migration
- content-reference validation

### 14.2 Deterministic playthroughs

Define scripted QA paths:

1. Mainline route
2. Civilian-first choice
3. Dispatch-first choice
4. Death and reload
5. Save after region transition
6. Return to previous region
7. Missing optional objective
8. All major dialogue skipped
9. Keyboard-only interface path
10. Reduced-effects accessibility path

### 14.3 Visual regression

Capture fixed-camera screenshots of:

- Crydee opening
- forest landmark
- warfront vista
- Culvert entrance
- boss arena
- inventory
- dialogue
- quest journal
- resolution screen

Compare after changes to lighting, materials, UI, or engine configuration.

---

## 15. Production Roadmap

### Phase 0: Repository truth and baseline

- run the current build
- document actual playable content
- identify current engine paths and obsolete files
- capture baseline video and screenshots
- measure performance
- record known defects
- establish coding and asset conventions

**Exit condition:** The team can state exactly what works, what is placeholder, and which documents are authoritative.

### Phase 1: Creative pre-production

- create narrative bible
- create art bible
- create audio bible
- finalise vertical-slice beat sheet
- finalise character briefs
- define asset register and budgets
- greybox the full slice

**Exit condition:** Every slice scene has a dramatic purpose, gameplay purpose, and asset list.

### Phase 2: Presentation foundation

- lighting presets
- material library
- UI token system
- asset catalogue
- camera polish
- player and interaction readability
- audio manager improvements
- save versioning
- quality settings

**Exit condition:** Placeholder content already looks coherent because foundational presentation is consistent.

### Phase 3: First playable chapter

- implement complete quest path
- implement decisions and consequences
- revise dialogue
- stage conversations
- refine encounters
- implement Culvert boss
- implement return-state changes

**Exit condition:** The slice is playable from beginning to end with temporary assets.

### Phase 4: Art and audio production

- final environment kit
- key props
- player and major NPC characters
- enemy family
- animation set
- VFX
- UI assets
- soundscape
- music
- approved voices

**Exit condition:** No obvious primitive placeholder remains in the critical path.

### Phase 5: Polish and accessibility

- combat feel
- transitions
- subtitle and audio options
- feedback states
- performance optimisation
- visual regression
- gameplay balancing
- onboarding refinement

**Exit condition:** External players can understand and complete the slice comfortably.

### Phase 6: Release preparation

- licence audit
- credits
- privacy and analytics review if applicable
- deployment validation
- browser compatibility
- save migration test
- issue triage
- trailer and screenshots

**Exit condition:** Stable public vertical-slice release.

---

## 16. Priority Backlog

### P0: Required before substantial expansion

- authoritative current-state audit
- vertical-slice scope lock
- narrative bible
- art bible
- asset register and licensing workflow
- stable save/load
- content schema validation
- greybox revision
- combat feedback pass
- coherent UI foundation
- audio manager and voice line IDs
- baseline performance profiling

### P1: Required for vertical-slice quality

- final Crydee environment kit
- forest and warfront visual kits
- Culvert kit and boss
- major character models or polished stylised stand-ins
- dialogue rewrite and staging
- regional ambience
- adaptive music states
- voice proof and final major dialogue
- choice consequences
- accessibility settings
- visual and quest regression testing

### P2: Valuable after the slice works

- advanced ability tree
- crafting
- broader loot variety
- additional dungeons
- expanded faction reputation
- codex expansion
- more elaborate cinematics
- localisation
- gamepad support if not already reliable
- additional quality tiers

### Explicitly defer

- huge open-world expansion
- dozens of classes
- multiplayer
- procedural generation as a substitute for authored content
- full campaign voice production
- photorealistic asset targets
- large quantities of loot before item identity is designed
- complex crafting before the core loop proves it needs crafting

---

## 17. Definition of Done for New Content

A region is done when:

- gameplay route and optional route are readable
- entry and exit states work
- world-state variants work
- collision and navigation are reliable
- performance meets budget
- lighting and ambience match the art bible
- required assets have provenance
- quests and dialogue have passed content validation
- save/load works inside the region
- accessibility options apply correctly
- there are no critical placeholders on the primary path

A quest is done when:

- motivation is clear
- objectives are valid and testable
- prerequisites cannot deadlock
- dialogue supports all relevant states
- rewards are delivered once
- world-state effects persist
- cancellation, failure, or unexpected order is handled where applicable
- journal text updates correctly
- the quest reveals character, world, or theme
- QA paths are documented

A voiced scene is done when:

- script is final
- line IDs are stable
- pronunciation is approved
- voice usage rights are recorded
- subtitles match intended meaning
- audio loudness is consistent
- skipping and replay behaviour work
- missing audio falls back safely
- the scene has been reviewed in context

---

## 18. Recommended VS Code Agent Prompt

```text
You are working inside my Echoes of the Riftwar repository. Treat the checked-out code and current main branch as the source of truth.

Read these documents first:
- README.md
- ROADMAP.md
- CONTENT_REFERENCE.md
- BABYLON_MIGRATION.md
- MIGRATION_COMPLETE.md
- COMPLETION_SUMMARY.md
- CODEBASE_ANALYSIS.md
- QUEST_TESTING_GUIDE.md
- ECHOES_OF_THE_RIFTWAR_MASTER_DIRECTION.md

The project is currently a barebones Babylon.js and TypeScript RPG prototype. Do not respond by adding random features or generating a new roadmap. Your task is to audit the current implementation and begin converting it into a polished vertical slice.

PRIMARY PRODUCT OBJECTIVE

Build toward a 30 to 45 minute vertical slice across Crydee, Forest Outskirts, Warfront Approach, Culvert Breach, and a short Outer Roads to Krondor conclusion. Preserve existing working quest, world-state, inventory, equipment, combat, dialogue, and region systems.

FIRST, ESTABLISH REPOSITORY TRUTH

1. Run the current install, typecheck, build, and tests.
2. Identify all runtime entry points.
3. Confirm whether the active game uses Babylon.js throughout.
4. Identify obsolete Phaser-era files and documents without deleting them yet.
5. Map the active architecture for boot, world loading, regions, entities, combat, content, quests, dialogue, UI, audio, save data, and asset loading.
6. Compare documented features with what is actually playable.
7. Capture all compile errors, runtime errors, missing assets, broken transitions, placeholder visuals, and incomplete systems.
8. Review the existing JSON schemas and cross-file references.

Do not claim a feature works unless you verify it through code and, where practical, runtime behaviour.

THEN IMPLEMENT THE SMALLEST COHERENT FOUNDATION SLICE

The first implementation slice should include:

A. Development baseline
- resolve critical build or startup defects
- add or improve schema validation for content files
- add clear diagnostics for missing IDs and invalid references
- add a development-only diagnostics overlay or logging path for region, quest, world state, FPS, draw calls, and active assets

B. Presentation foundation
- create central visual design tokens for UI colours, spacing, typography, borders, overlays, and interaction states
- create region lighting and atmosphere presets
- create a reusable material and asset-ID strategy
- ensure the interface scales at common 16:9, 16:10, laptop, and ultrawide sizes
- do not redesign every panel yet

C. Vertical-slice narrative foundation
- add or revise a concise chapter structure using the existing regions
- identify three recurring major NPCs and give each a goal, fear, contradiction, speech pattern, and arc
- ensure each primary quest changes at least two visible or audible world elements
- preserve content-driven JSON patterns where practical
- avoid long lore dumps

D. Audio and voice architecture
- introduce stable voice line IDs and a manifest-driven lookup if no equivalent exists
- support subtitle fallback when audio is missing
- support voice playback cancellation and skip behaviour
- add separate volume control for voice, music, ambience, and effects where architecture permits
- do not add unlicensed voices or imitate real performers
- use placeholder files or clearly marked scratch assets only where necessary

E. Save integrity
- inspect the current persistence path
- introduce or confirm a save schema version
- preserve quests, inventory, equipment, region, checkpoint, and world-state tags
- add safe handling for missing or older save fields

GUARDRAILS

- Do not rewrite the project from scratch.
- Do not migrate engines again.
- Do not add multiplayer.
- Do not expand into a huge open world.
- Do not generate large amounts of content before the slice pipeline is proven.
- Do not add major dependencies without justification.
- Do not silently swallow errors.
- Do not break existing controls, quests, content schemas, or deployment.
- Do not use AI-generated assets without an asset record and confirmed usage rights.
- Do not clone or imitate real voices.
- Do not treat historical documents as accurate when current code contradicts them.
- Keep changes focused and reviewable.

VALIDATION

At minimum:
- run typecheck and production build
- run existing tests
- add tests for any changed quest, dialogue, save, or content-validation logic
- verify Crydee startup
- verify at least one NPC conversation
- verify one combat encounter
- verify inventory and equipment persistence
- verify one region transition
- verify save and reload
- verify missing voice audio still displays subtitles
- inspect at 1280x720, 1920x1080, 2560x1440, and one ultrawide resolution

DOCUMENTATION

Create CURRENT_STATUS.md as the authoritative factual state of the current branch.

Update ROADMAP.md so it points to the vertical-slice priorities rather than broad feature expansion.

Update CHANGELOG.md or create it if absent. Record only completed changes.

Create ART_BIBLE.md, NARRATIVE_BIBLE.md, AUDIO_BIBLE.md, and ASSET_PIPELINE.md as concise working documents based on the master direction. Do not fill them with generic advice. Tie every section to the existing game and current code.

WORKING METHOD

Before editing, report:
1. verified architecture
2. contradictions between documentation and code
3. current build and runtime status
4. proposed files to change
5. the exact first implementation slice

Then proceed with the implementation without waiting for confirmation unless an operation is destructive.

At completion report:
1. files changed
2. verified fixes
3. tests and builds run
4. screenshots or manual checks completed
5. remaining limitations
6. the next single recommended slice
```

---

## 19. Final Recommendation

The project should not attempt to become “bigger” yet. It should become **specific**.

Use Crydee through the Culvert as the proving ground. Build final-quality narrative, environment composition, combat response, UI presentation, soundscape, and voice workflow for that route. Once the route feels like a real game chapter, expanding toward Krondor becomes a repeatable production problem rather than a continuing prototype experiment.

The most important near-term deliverables are:

1. One authoritative current-state document
2. One narrative bible
3. One art bible
4. One audio and voice bible
5. One asset register
6. One polished player character presentation
7. One coherent environment kit per slice biome
8. Three richly written recurring NPCs
9. One memorable mini-dungeon and boss
10. One complete consequence loop that visibly changes the world

If those ten items are delivered well, Echoes of the Riftwar will no longer feel barebones. It will feel like the opening chapter of a game with a clear future.
