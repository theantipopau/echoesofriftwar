# Lore bible | Midkemia and Kelewan

**Current narrative rule:** preserve the Long Acre/Millbrook storyline and in-game names shown in the current build. Audit source files before classifying them as canonical or original. The Crydee opening in this bible is an earlier proposal, not a mandate.

## Continuity to approve

Proposed baseline: early First Riftwar, around the opening frontier disturbances in *Magician*. Use a player-created roadwarden, scout or civilian pressed into service, rather than replacing Pug or Tomas. Do not assign a precise in-universe year or set a novel character's current whereabouts until the writer places the opening relative to the Choosing, wreck, mobilisation and siege. The dispatch story is original and may move over a short timespan, while the books follow a much longer conflict. Keep those clocks separate.

### Authority and provenance

1. **Canon text:** *Magician* (record edition and chapter); *Daughter of the Empire* and its sequels for Tsurani institutions; *Honoured Enemy* for cross-faction wartime texture, not proof its later-in-war events are already happening. Use official summaries/FAQs for orientation and verify precise facts in the relevant text. Treat editions and translations carefully.
2. **Geography:** *Midkemia: The Chronicles of Pug* takes precedence over the archived Elvandar atlas where inconsistent. Match the date because the atlas also covers later eras. The archive explicitly warns of discrepancies. Keep region relationship facts separate from compressed routes.
3. **Published interpretation:** Maitz/Wurts paintings, Marvel adaptations, historical RPG screenshots, Six Studios preproduction. Distinct interpretations, not binding measurements, colours, faces or building layouts. The Crydee castle and council paintings are preproduction art, not merely anonymous fan art as previously described.
4. **Analogue:** Cadw castles, museum costumes, working buildings and insect anatomy answer practical design questions, not Midkemian facts.
5. **Original project:** roadwarden relay, dispatch incident, original NPCs, Culvert Breach, proposed routes, palette, material assignments, iconography, game effects and consequences. Mark them as original and check for accidental contradictions.

Keep a lore record per important entry: stable ID, name, classification, era or spoiler tier, edition/chapter or reference ID, directly supported fact, visual interpretation, open question, and reviewer decision. Example: `loc_crydee` / `canon location` / `opening of Magician` / L01 + M01 / frontier home of Pug / quay-to-keep layout is original / verify orientation before lock. Never copy lengthy book passages. Use spoiler tiers `opening`, `wartime`, `later` and keep later facts out of early UI descriptions.

## Location dossiers

| Place or group | Grounding | Build decision and guardrail |
|---|---|---|
| Crydee and the Far Coast | Frontier setting of *Magician*, associated with Duke Borric's household, the Choosing and unfamiliar wreck materials (L01, L02, C02). | Keep overlooks fishing and freight. Service stairs, gate and market each have a daily function. Harbour estate plan and precise gameplay location of wreck are original. Do not assume the visual kit matches a book blueprint. |
| Forest Outskirts | Original region label. Troll encounter is a book/adaptation anchor, not a requirement to retell Pug and Carline's scene (C01, C03). | Wet wooded spurs, cart road and quiet survey trail. Only one authored troll encounter in first slice; leave empty space for calm sound and sightline changes. |
| Warfront Approach / Culvert Breach | Original prototype geography and dispatch chain. | Supply trenches as muddy drainage/defensive earthworks, not modern warfare visual shorthand. Culvert has an intelligible water function and pre-wartime stonework. The supernatural anomaly should visibly interrupt that function. |
| Outer Roads and Krondor | Outer Roads is the game's authored approach; Krondor is a canon destination. Legacy titles are later-era interpretations (G01-G04). | Tiered arrival: merchant relay, beacon on horizon, walls, then waterfront district. Choose safe streets/POIs separately from later legacy plots. |
| Elvandar and dwarven mines | Elvandar author comparison L06; Dolgan/mine route in published adaptation C04. | Woodland elevation and filtered sightlines versus constructed mine layers. Verify spelling of Mac Mordain/Mordian Cadal in chosen edition before standardising IDs; spelling may differ across references. |
| Yabon and the Northlands | *Honoured Enemy* provides the literary frontier patrol and temporary alliance (L04). | Later branch: thin supply, storm shelter, deliberate crossings, local patrol priorities. Do not copy the book's unit, garrison or exact plot as the player's invented incident. |
| Kelewan / Empire of Tsuranuanni | Empire novels, Wurts artwork and archived maps (L05, M05-M06, A series). | Start with household estate, service court and ceremonial threshold. A place with ordinary people, obligations and hierarchy, not just a hostile planet. Reserve canonical house insignia/colours for passage verification. |

## Cast direction: facts first, original gameplay separately

| Character or group | Lore anchor | Use in this rebuild |
|---|---|---|
| Pug and Kulgan | Apprentice and mentor at Crydee (L01, L02). | If present in correct window, make the workshop and a brief observational beat do the storytelling. No imported later powers, title or look before earned. |
| Tomas | Pug's friend and guard trainee before the ancient inheritance (L01, C04). | Early garrison practice; later Valheru imagery is an earned story state, not default armour or loot. |
| Borric, Arutha, Lyam, Carline | Early court orbit; exact roles, current location and titles depend on chapter (L01, L02). | Limit cameos to the characters the opening actually needs. Give the player quests via an original quartermaster, hunt assistant or liaison; distinguish speech about rank from speaking for the novel. |
| Martin Longbow | Huntmaster and forester at Crydee Keep (L03). | Frontier expertise through signs, routes and warning habits. Optional cameo; most woodland instruction can be delivered by a local forester. |
| Dolgan and Aglaranna | Dolgan linked to the mine detour (C04); verify Aglaranna's chapter and availability before scripting. | Save for regional expansion. Signal dwarven labour and woodland stewardship via ordinary NPCs before revealing named leaders. |
| Mara, Nacoya and Keyoke | Estate and political sphere in the Empire Trilogy (L05, A14-A17). | Early Midkemia learns about Tsurani priorities indirectly. Later Kelewan can support household stories without changing Mara's canon outcomes. |
| Rennic, Tavia, Sella, Ves, Hal, Kess, Aldric and Galt | Documented original prototype cast; verify exact IDs locally. | Preserve quest roles. Give each a key object, a place they work, a before/after location, and a reason to be there. Avoid making every historical character a quest dispenser. |

## Bestiary and faction guardrails

- **Kingdom garrison:** protective but stretched. Change gate access and shortages, not reputation for every citizen globally. Gear may mix steel, textile and wood as interpretation. No uniform clean parade plate.
- **Tsurani:** opposing soldiers with individual obligations and house politics. Distinguish prisoner, officer, civilian and patrol through conduct and duty; never code the whole culture as automatically hostile. For the opening, show the difference in construction through damaged objects. Verify novel references for exact armour substrate, weapons, pigments and identity before using a named house. Feist's colour FAQ does not give a comprehensive palette (L07).
- **Moredhel:** depict a specific hostile warband instead of racial hostility. Distinguish scouts, emissaries and deserters. Feist explicitly describes internal politics and the non-binary nature of the Returning (L08). No later Gorath story transplanted into this era. Read warband visual signals via clothing, stance and equipment, not skin tone.
- **Trolls:** established threat in opening-era material. For this game: territorial sound, distinctive tracks, a heavy foot plant and slow recovery; environment can also tell when one has moved away. Verify textual biology before formal codex claims.
- **Cho-ja:** a people Mara can negotiate with (L05), not wildlife. The visual library supplies anatomy analogues, not a definitive verified Cho-ja visual. Avoid locking limb count, caste structure or hive materials as canon without source passages. Design an envoy and a combatant together to test expressive animation.
- **Valheru / Rift phenomena:** ancient influence and extraordinary events, not routine loot fodder. An optional archaeological clue can foreshadow without disclosing. The Culvert Overseer, Rift Harbinger, Siege Hounds and War Wretches should remain project-authored content unless a verified textual source justifies a specific reclassification. Avoid assuming Rifts canonically corrupt every creature or require a universal cleanse mechanic.

## Writing mechanics for immersion

Use three sources of information per major event: observable scene evidence, an NPC's situated account, and a durable record such as a dispatch. They need not agree, but the game must know which is true. Barks depend on place and state: normal work, war alert, roads reopened, then late consequences. Give avoidable fights readable intent; a retreat, truce or guarded crossing should be designed and tested, not invented in unrelated dialogue. Prefer rumours about named powers over a lore monologue. Keep sacred rituals and household duties visible in interiors, not as decorative pseudo-script.
