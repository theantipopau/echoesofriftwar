/**
 * Plays the Three.js game with real keys and checks what happened:
 *   PART=walk|talk|fight|war|book|delve|roam|evenlight|pad|touch|rain node scripts/shoot.mjs build/logs/screens scripts/playtest.mjs
 * The parts are independent, so run them side by side.
 */
import assert from 'node:assert/strict'

export default async ({ page, shot, go }) => {
  const read = (run, value) => page.evaluate(run, value)
  const where = () => read(() => ({ x: game.player.position.x, y: game.player.position.y, z: game.player.position.z }))
  const hold = async (key, ms) => {
    await page.keyboard.down(key)
    await page.waitForTimeout(ms)
    await page.keyboard.up(key)
  }
  const check = (name, ok, detail = '') => {
    console.log(ok ? 'ok  ' : 'FAIL', name, detail)
    assert.ok(ok, name)
  }

  // Everyone awake must be posed: a body with its arms straight out has lost its animation.
  const posed = () => read(() => game.people.all.filter((p) => p.character && !p.indoors).every((p) => {
    let hand, chest
    p.character.root.traverse((n) => { if (n.name === 'hand_l') hand = n; if (n.name === 'spine_03') chest = n })
    return Math.abs(hand.matrixWorld.elements[13] - chest.matrixWorld.elements[13]) > 0.02 || Math.hypot(hand.matrixWorld.elements[12] - chest.matrixWorld.elements[12], hand.matrixWorld.elements[14] - chest.matrixWorld.elements[14]) < 0.6
  }))

  const part = process.env.PART
  const runs = (name) => !part || part === name

  if (runs('walk')) {
  // Walking: forward is away from the camera, D is to its right.
  await go(-20, 20, -90)
  const start = await where()
  await hold('KeyW', 1000)
  const ahead = await where()
  check('W runs west', start.x - ahead.x > 3.5 && Math.abs(ahead.z - start.z) < 0.6, (start.x - ahead.x).toFixed(2))
  await go(-20, 20, -90)
  await hold('KeyD', 700)
  check('D runs north', (await where()).z < 18, '')
  await go(-20, 20, -90)
  await page.keyboard.press('Space')
  await page.waitForTimeout(700)
  check('Space rolls', start.x - (await where()).x > 2.5, (start.x - (await where()).x).toFixed(2))

  // Walls and water stop you.
  await go(100, 14, 90)
  await go(-48, 16, 180)
  await hold('KeyW', 2000)
  check('a townhouse stops you', (await where()).z > 11, (await where()).z.toFixed(1))
  await go(-78, 60, -90)
  await hold('KeyW', 3500)
  check('deep water stops you', (await where()).y > -1.3, JSON.stringify(await where()))
  await go(100, 0, -90)
  await hold('KeyW', 3400)
  check('you can walk out of the gate', (await where()).x < 86, (await where()).x.toFixed(1))
  await shot('gate', 300)
  await go(20, -104, 180)
  await hold('KeyW', 6500)
  check('the bridge carries you over', (await where()).z < -130, JSON.stringify(await where()))

  }

  if (runs('talk')) {
    // A new game starts under Wilmot's lamp, with what the past gave you.
    check('you start in Millbrook', await read(() => Math.hypot(game.player.position.x - 646, game.player.position.z - 418) < 6 && game.state.getInventory().length > 0))
    const lesson = () => page.locator('.lesson').innerText()
    check('the first lesson is walking', /walk about/i.test(await lesson()))
    await hold('KeyW', 400)
    await page.waitForTimeout(200)
    check('and the next is talking', /wilmot/i.test(await lesson()), await lesson())
    await shot('lesson', 200)
    await read(() => { const { x, z } = game.people.all.find((p) => p.data?.id === 'wilmot_reave').position; game.player.place(x + 1.4, z, -1.57) })
    await page.waitForTimeout(400)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(400)
    for (const key of ['Digit2', 'Digit1']) { await page.keyboard.press(key); await page.waitForTimeout(300) }
    check('Wilmot gives the first quest', await read(() => game.questJournal.getViewState().some((q) => q.id === 'quest_dark_lamps')))
    await page.keyboard.press('Escape')

    // Into a house, to bed, and out again, all with E.
    const door = await read(() => { const [x, z] = game.things.filter((t) => t.prompt() === 'Go inside').map((t) => t.at).sort((a, b) => Math.hypot(a[0] - 640, a[1] - 400) - Math.hypot(b[0] - 640, b[1] - 400))[0]; game.state.takeDamage(20); return { x, z } })
    await go(door.x, door.z, 180)
    await page.waitForTimeout(300)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(500)
    check('a door lets you in', (await read(() => game.house())) !== null)
    await read(() => { const bed = game.things.find((t) => t.prompt() === 'Sleep until morning'); game.player.place(bed.at[0] + 1.2, bed.at[1], 0) })
    await page.waitForTimeout(300)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(300)
    check('a bed heals', await read(() => game.state.getHealth() === game.state.getMaxHealth()))
    await read(() => { const out = game.things.find((t) => t.prompt() === 'Go out'); game.player.place(...out.at, 0) })
    await page.waitForTimeout(300)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(400)
    const back = await read(() => ({ x: game.player.position.x, z: game.player.position.z, house: game.house() }))
    check('and lets you out where you went in', back.house === null && Math.hypot(back.x - door.x, back.z - door.z) < 4, JSON.stringify(back))

  // Talking.
  await go(-43, 20.4, 0)
  await page.waitForTimeout(400)
  await page.keyboard.press('KeyE')
  await page.waitForTimeout(300)
  check('E opens a conversation', await page.locator('.talk').isVisible())
  check('the elder speaks of smoke', /smoke/i.test(await page.locator('.talk').innerText()))
  await shot('talk', 300)
  await page.keyboard.press('Digit1')
  await page.waitForTimeout(300)
  check('the elder gives a quest', await read(() => game.questJournal.getViewState().some((q) => q.id !== 'quest_dark_lamps')))
  if (await page.locator('.talk').isVisible()) await page.keyboard.press('KeyE')

  }

  const brawl = async (tag, rounds) => {
    const before = await read(() => ({ foes: game.foes.all.filter((f) => f.isAlive()).length, health: game.state.getHealth() }))
  let rolls = 0
  for (let i = 0; i < rounds; i++) {
    const near = await read(() => {
      const { player, foes, rig } = game
      const foe = foes.all.filter((f) => f.isAlive()).sort((a, b) => a.position.distanceTo(player.position) - b.position.distanceTo(player.position))[0]
      if (!foe || foe.position.distanceTo(player.position) > 30) return null
      rig.yaw = Math.atan2(foe.position.x - player.position.x, foe.position.z - player.position.z)
      return { gap: foe.position.distanceTo(player.position), winding: foe.state.getWindupProgress() }
    })
    if (!near) break
    if (near.gap > 2.6) await hold('KeyW', 160)
    else {
      if (near.winding > 0.4 && ++rolls % 3 === 0) await page.keyboard.press('Space')
      await hold('KeyW', 30)
      await page.keyboard.press('KeyJ')
      await page.waitForTimeout(130)
    }
    if ([12, 16, 20, 24].includes(i)) await shot(`${tag}_${i}`, 0)
  }
    const after = await read(() => ({ foes: game.foes.all.filter((f) => f.isAlive()).length, health: game.state.getHealth(), xp: game.state.getExperience() }))
    console.log(tag, JSON.stringify({ before, after }))
    return { before, after }
  }

  // Fights vary, and a lucky one costs nothing. Standing still does not vary.
  const hurtBelow = (health) => page.waitForFunction((limit) => game.state.getHealth() < limit, health, { timeout: 15000 }).then(() => true, () => false)

  if (runs('war')) {
    // Moredhel archers and the Tsurani, with a starting hero kept standing so the whole fight is seen.
    await read(() => { game.state.isDead = () => false; game.state.revive() })
    await go(178, 138, 0, 12)
    check('archers wound you if you stand still', await hurtBelow(100))
    await brawl('moredhel', 45)
    await read(() => game.state.revive())
    await go(226, -131, 180, 12)
    await page.waitForTimeout(500)
    check('one strike leader holds the camp', (await read(() => game.foes.all.filter((f) => f.data.id === 'tsurani_strike_leader').length)) === 1)
    check('the Tsurani hit hard if you stand still', await hurtBelow(60))
    await brawl('tsurani', 45)
  }

  if (runs('fight')) {
  await go(70, -174, 180, 11)
  const { before, after } = await brawl('fight', 90)
  check('a player can win a goblin fight and get hurt doing it', after.foes === before.foes - 5 && after.health > 0 && after.health < 95, '')

  // Resting by the fire they left.
  await go(70, -179.6, 180)
  const hurt = await read(() => { game.foes.all.forEach((f) => (f.hunting = false)); return game.state.getHealth() })
  await page.waitForTimeout(1500)
  check('a campfire heals', (await read(() => game.state.getHealth())) > hurt + 5)

  // A blow does not stop the feet.
  await go(-20, 20, -90)
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(500)
  await page.keyboard.press('KeyJ')
  await page.waitForTimeout(60)
  const stride = await read(() => ({ speed: Math.hypot(game.player.velocity.x, game.player.velocity.z), shots: game.player.character.shots.map((one) => one.name) }))
  await page.keyboard.up('KeyW')
  check('you can strike on the run', stride.speed > 1.5 && stride.shots.some((name) => name.startsWith('Attack')), JSON.stringify(stride))

  // Weather is seen and heard.
  await read(() => game.weather.set('storm', 5, true))
  await page.waitForTimeout(1200)
  const sky = await read(() => ({ rain: game.weather.air.rain, heard: game.sound.levels.rain }))
  check('a storm brings rain, and the sound of it', sky.rain > 0.8 && sky.heard > 0.01, JSON.stringify(sky))
  await read(() => game.weather.set('clear', 5, true))

  // A spell, learned and thrown with its own key. The fight may have given a level already.
  await go(-20, 20, -90)
  const dart = await read(() => {
    const { state, player, rig, stage } = game
    const kept = state.getSnapshot(player.position)
    state.addExperience(400)
    state.learn(state.skillData.find((skill) => skill.spell === 'emberdart'))
    const foe = (window.mark = game.foes.spawn('bandit', player.position.x + Math.sin(rig.yaw) * 7, player.position.z + Math.cos(rig.yaw) * 7))
    foe.held = 9
    foe.state.health = 500
    const at = foe.position.clone().project(stage.camera)
    return { kept, focus: state.getFocus(), x: ((at.x + 1) / 2) * innerWidth, y: ((1 - at.y) / 2) * innerHeight }
  })
  await page.mouse.move(dart.x, dart.y)
  await page.waitForTimeout(100)
  await page.keyboard.press('Digit1')
  await shot('spell', 420)
  await page.waitForTimeout(700)
  const burnt = await read(() => ({ health: window.mark.state.getHealth(), burning: window.mark.burning, focus: game.state.getFocus() }))
  check('a spell costs focus, strikes and burns', burnt.health < 500 && burnt.burning > 0 && burnt.focus < dart.focus, JSON.stringify(burnt))
  await read((kept) => { game.foes.dismiss((foe) => foe === window.mark); game.state.restoreFromSnapshot(kept, (id) => game.items.getItem(id)) }, dart.kept)

  // Falling to a foe, and getting up at the castle.
  await read(() => { game.state.takeDamage(game.state.getHealth() - 1); const f = game.foes.spawn('mountain_troll', game.player.position.x + 1.6, game.player.position.z); f.hunting = true })
  await page.waitForFunction(() => game.state.isDead(), null, { timeout: 9000 })
  await shot('fallen', 900)
  await page.waitForFunction(() => !game.state.isDead(), null, { timeout: 9000 })
  const woke = await where()
  check('you wake at the castle', Math.hypot(woke.x - 103, woke.z - 3) < 3)
  await page.keyboard.press('KeyI')
  await shot('pack', 300)
  await page.keyboard.press('KeyI')

  // A save survives a reload.
  await page.reload()
  await page.waitForFunction(() => document.querySelector('#loading.done'), null, { timeout: 60000 })
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.waitForTimeout(500)
  check('experience survives a reload', (await read(() => game.state.getExperience())) === after.xp)
  }

  if (runs('book')) {
    // Journal, skills, lore, a chest and a notice board, in the new country.
    const { lore, chest, board } = await read(() => ({ lore: Object.entries(game.layout.lore)[0], chest: game.layout.chests[0].at, board: game.layout.boards.find((b) => b.at[1] < -300) }))
    await go(lore[1][0], lore[1][1] + 1.5, 180)
    await page.waitForTimeout(300)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(300)
    check('reading opens the journal at what was read', await page.locator('.script').isVisible())
    await shot('lore', 200)
    await page.keyboard.press('Escape')
    await go(chest[0], chest[1] + 1.5, 180)
    await page.waitForTimeout(300)
    const carried = await read(() => game.state.getInventory().length)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(300)
    check('a chest gives what is in it', (await read(() => game.state.getInventory().length)) > carried)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(200)
    const once = await read(() => game.state.getInventory().length)
    await page.keyboard.press('KeyE')
    check('but only once', (await read(() => game.state.getInventory().length)) === once)
    if (await read(() => document.querySelector('.talk').hidden === false)) await page.keyboard.press('Escape')

    await go(board.at[0], board.at[1] + 0.9, 180)
    await page.waitForTimeout(300)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(300)
    check('nobody stands with their arms out', await posed())
    check('a notice board can be read', /Notice board/.test(await page.locator('.talk').innerText()))
    await page.keyboard.press('Digit1')
    await page.waitForTimeout(200)
    await page.keyboard.press('Digit1')
    await page.waitForTimeout(300)
    check('and gives work', await read(() => game.questJournal.getViewState().some((q) => q.id.startsWith('bounty_'))))
    check('which the map can point to', await read(() => game.goal() !== null))
    await page.keyboard.press('Escape')

    await read(() => game.state.addExperience(400))
    const points = await read(() => game.state.getSkillPoints())
    await page.keyboard.press('KeyK')
    await page.getByRole('button', { name: /^Strong Arm/ }).click()
    check('a skill point can be spent', points > 0 && (await read(() => game.state.getSkillPoints())) === points - 1)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)

    // Save by hand, move on, and load it back.
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Save here' }).first().click()
    const saved = await where()
    await shot('saves', 300)
    await page.keyboard.press('Escape')
    await go(-20, 20, -90)
    await page.waitForTimeout(200)
    await page.keyboard.press('Escape')
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Load' }).nth(1).click()])
    await page.waitForFunction(() => window.game && document.querySelector('#loading.done'), null, { timeout: 60000 })
    await page.waitForTimeout(600)
    const woke = await where()
    check('a saved slot loads where it was made', Math.hypot(woke.x - saved.x, woke.z - saved.z) < 2, JSON.stringify([saved, woke]))
    check('with the skill still learned', (await read(() => game.state.getSkillRank('strong_arm'))) === 1)
  }

  if (runs('roam')) {
    // The far country: a talk at the harbour, the river bridge, and the mine.
    check('sound is running', await read(() => game.sound.running))
    await go(-100, 864, -90)
    await page.waitForTimeout(1500)
    await hold('KeyW', 500)
    check('feet and sea are heard', await read(() => game.sound.heard.some((name) => name.startsWith('step_')) && game.sound.levels.sea > 0.01), JSON.stringify(await read(() => game.sound.levels)))

    const stand = await read(() => { const { x, z } = game.people.all.find((p) => p.data?.id === 'marget_vane').position; return { x, z } })
    await go(stand.x + 1.5, stand.z, -90)
    await page.waitForTimeout(300)
    await page.keyboard.press('KeyE')
    let widest = 0
    for (let i = 0; i < 12; i++) {
      await page.waitForTimeout(90)
      widest = Math.max(widest, await read(() => game.people.all.find((p) => p.data?.id === 'marget_vane').character.face.now.jaw))
    }
    check('her mouth moves as she speaks', widest > 0.1, widest.toFixed(2))
    await shot('harbour_talk', 100)
    // Follow whichever answer leads on to the work she has.
    for (let i = 0; i < 8 && (await read(() => game.questJournal.getViewState().length)) === 0; i++) {
      if (!(await page.locator('.talk').isVisible())) break
      await page.keyboard.press(i === 0 ? 'Digit2' : 'Digit1')
      await page.waitForTimeout(250)
    }
    check('she gives the quest', await read(() => game.questJournal.getViewState().some((q) => q.id === 'quest_paper_ships')))
    if (await page.locator('.talk').isVisible()) await page.keyboard.press('Escape')

    await go(669, 922, 176)
    await hold('KeyW', 8500)
    check('the stone bridge carries you over', (await where()).z < 893, JSON.stringify(await where()))

    await read(() => { game.state.isDead = () => false })
    for (const id of ['old_adit', 'sunken_court', 'root_halls']) {
      const mouth = await read((name) => game.layout.dungeons[name].at, id)
      await go(mouth[0], mouth[1] + 2, 180)
      await page.waitForTimeout(400)
      await page.keyboard.press('KeyE')
      await page.waitForTimeout(700)
      check(`you can enter ${id}`, await read(() => game.player.position.x > game.UNDERGROUND_X))
      await shot(id, 400)
      await read(() => game.settle())
    }
  }

  if (runs('delve')) {
    // Down into the dungeon, through what lives there, and out again.
    const id = Object.keys(await read(() => game.layout.dungeons))[0]
    const mouth = await read(() => Object.values(game.layout.dungeons)[0].at)
    await go(mouth[0], mouth[1] + 2, 180)
    await page.waitForTimeout(400)
    await shot('delve_mouth', 200)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(700)
    check(`you can enter ${id}`, await read(() => game.player.position.x > game.UNDERGROUND_X))
    await shot('delve_in', 500)
    check('something lives there', (await read(() => game.foes.all.filter((f) => f.encounter === -2 && f.isAlive()).length)) > 0)
    await read(() => { game.state.isDead = () => false })
    await brawl('delve', 40)
    await page.reload()
    await page.waitForFunction(() => window.game && document.querySelector('#loading.done'), null, { timeout: 60000 })
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.waitForTimeout(500)
    check('a save made below wakes at the way in', await read(() => game.player.position.x < game.UNDERGROUND_X))
  }

  if (runs('evenlight')) {
    // Charlotte's story from the first candle to the lit lantern. The ten keepers' own errands are taken as done; the rest is played.
    const quest = (id) => read((id) => ({ on: game.questJournal.hasActiveQuest(id), done: game.questJournal.hasCompletedQuest(id) }), id)
    const lantern = () => read(() => !game.world.promised.some((place) => place.asset === 'evenlight_fire'))
    const say = async (id, ...picks) => {
      await read((id) => { game.setHour(11); const { x, z } = game.people.all.find((p) => p.data?.id === id).position; game.player.place(x + 1.3, z, -1.57); game.settle() }, id)
      await page.waitForTimeout(400)
      await page.keyboard.press('KeyE')
      for (const pick of picks) await page.locator('.talk button', { hasText: pick }).click({ timeout: 4000 })
      await page.waitForTimeout(300)
      if (await page.locator('.talk').isVisible()) await page.keyboard.press('Escape')
      await page.waitForTimeout(200)
    }
    /** Fight, with the keys, until nothing named `id` is left standing or `limit` of them have fallen. */
    const slay = async (id, limit = 99) => {
      const left = () => read((id) => game.foes.all.filter((f) => f.data.id === id && f.isAlive()).length, id)
      const began = await left()
      for (let i = 0; i < 12 && (await left()) > Math.max(0, began - limit); i++) {
        await read((id) => { const { player, foes } = game; const f = foes.all.filter((f) => f.data.id === id && f.isAlive()).sort((a, b) => a.position.distanceTo(player.position) - b.position.distanceTo(player.position))[0]; player.place(f.position.x + 2, f.position.z, 0); game.settle(); game.rig.snap(player.position) }, id)
        await brawl(id, 28)
      }
      return began - (await left())
    }
    // By now a player is some levels along, and carries what they found on the way.
    await read(() => { game.state.addExperience(9000); game.state.isDead = () => false })

    check('the lantern starts dark', !(await lantern()))
    await say('charlotte_brave', 'What is wrong with the hill', 'I will clear the hill')
    check('Charlotte asks for a quiet hill', (await quest('quest_evenlight')).on)
    check('draughtlings can be beaten', (await slay('draughtling', 4)) >= 4)
    await say('charlotte_brave', 'The draughts are gone')
    check('and she thanks you for it', (await quest('quest_evenlight')).done)

    await say('charlotte_brave', 'What put the lantern out', 'I will go down')
    await go(1040, 670, 180)
    await page.waitForTimeout(400)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(800)
    check('the door under the hill opens', await read(() => game.player.position.x > game.UNDERGROUND_X))
    const boss = read(() => new Promise((done) => { const began = game.state.getHealth(); let least = began; const watch = setInterval(() => { least = Math.min(least, game.state.getHealth()); if (!game.foes.all.some((f) => f.data.id === 'the_draught' && f.isAlive())) { clearInterval(watch); done({ began, least }) } }, 100) }))
    check('the Draught can be beaten', (await slay('the_draught')) === 1, JSON.stringify(await Promise.race([boss, page.waitForTimeout(1000)])))
    await shot('evenlight_boss', 300)
    await read(() => { const out = game.things.find((t) => t.prompt() === 'Climb out'); game.foes.dismiss(() => true); game.player.place(...out.at, 0) })
    await page.waitForTimeout(400)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(700)
    check('and the stair leads out again', await read(() => game.player.position.x < game.UNDERGROUND_X))
    await say('charlotte_brave', 'It has stopped breathing')
    check('the hill stops breathing', (await quest('quest_draught')).done)

    await read(() => { for (const id of ['quest_straight_beans', 'quest_white_teeth', 'quest_blank_corners', 'quest_good_sand', 'quest_ferry_bell', 'quest_tenth_stone', 'quest_eleven_chairs', 'quest_cold_iron', 'quest_two_pies', 'quest_moon_wax']) { game.questJournal.completedQuestIds.add(id) } })
    await say('charlotte_brave', 'Are all the keepers coming', 'I will bring you a flame')
    await say('mabel_moonwick')
    await say('charlotte_brave', 'I have the flame')
    check('eleven flames are lit', (await quest('quest_eleven_flames')).done && (await lantern()))
    await read(() => game.setHour(21))
    await go(1040, 702, 180, 16)
    await shot('evenlight_lit', 900)
    await page.reload()
    await page.waitForFunction(() => window.game && document.querySelector('#loading.done'), null, { timeout: 60000 })
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.waitForTimeout(500)
    check('and still are after a reload', await lantern())
  }

  if (runs('pad')) {
    // A pretend controller. The game reads it as it would a real one.
    await read(() => {
      window.pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }
      navigator.getGamepads = () => [window.pad]
    })
    const axes = (values) => read((v) => void (window.pad.axes = v), values)
    const tap = async (i) => {
      for (const on of [true, false]) {
        await read(([i, on]) => void (window.pad.buttons[i] = { pressed: on, value: Number(on) }), [i, on])
        await page.waitForTimeout(120)
      }
    }
    await go(-20, 20, -90)
    const start = await where()
    await axes([0, -1, 0, 0])
    await page.waitForTimeout(1000)
    await axes([0, 0, 0, 0])
    const full = start.x - (await where()).x
    check('the left stick runs', full > 3.5, full.toFixed(2))
    await go(-20, 20, -90)
    await axes([0, -0.5, 0, 0])
    await page.waitForTimeout(1000)
    await axes([0, 0, 0, 0])
    const half = start.x - (await where()).x
    check('half way walks', half > 0.8 && half < full * 0.7, half.toFixed(2))
    const yaw = await read(() => game.rig.yaw)
    await axes([0, 0, 1, 0])
    await page.waitForTimeout(500)
    await axes([0, 0, 0, 0])
    check('the right stick turns the view right', (await read(() => game.rig.yaw)) < yaw - 0.6)
    await go(-20, 20, -90)
    await tap(1)
    await page.waitForTimeout(600)
    check('B rolls', start.x - (await where()).x > 2.2)
    await read(() => { const { x, z } = game.people.all.find((p) => p.data?.id === 'wilmot_reave').position; game.player.place(x + 1.4, z, -1.57); game.settle() })
    await page.waitForTimeout(700)
    check('the prompt names the button', /^A/.test(await page.locator('.prompt').innerText()), await page.locator('.prompt').innerText())
    await tap(0)
    await page.waitForTimeout(400)
    check('A talks, and an answer is ready to choose', await read(() => document.activeElement.closest('.talk') !== null))
    await shot('pad_talk', 300)
    const first = await page.evaluate(() => document.activeElement.textContent)
    await tap(13)
    check('down goes to the next answer', first !== await page.evaluate(() => document.activeElement.textContent))
    await tap(1)
    await page.waitForTimeout(300)
    check('B leaves', await page.locator('.talk').isHidden())
    await tap(3)
    check('Y opens the pack', await page.locator('.panel[data-page=pack]').isVisible())
    await tap(5)
    check('a bumper turns the page', await page.locator('.panel[data-page=skills]').isVisible())
    for (let i = 0; i < 3; i++) await tap(5)
    await shot('pad_menu', 300)
    check('and the menu lists the buttons', /left trigger/i.test(await page.locator('.keys').innerText()))
    await tap(1)
    check('B closes it, without a roll', await page.locator('.panel').isHidden())
    await page.keyboard.press('KeyM')
    check('a key brings the key names back', (await page.locator('.close kbd').innerText()) === 'Esc')
    await page.keyboard.press('Escape')
  }

  if (runs('touch')) {
    await page.setViewportSize({ width: 844, height: 390 })
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
    const touch = (type, points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id = 1]) => ({ x, y, id })) })
    const slide = async (from, to, ms) => {
      await touch('touchStart', [from])
      await touch('touchMove', [to])
      await page.waitForTimeout(ms)
    }
    const tapOn = async (selector) => {
      const { x, y, width, height } = await page.locator(selector).boundingBox()
      await touch('touchStart', [[x + width / 2, y + height / 2]])
      await page.waitForTimeout(80)
      await touch('touchEnd', [])
      await page.waitForTimeout(250)
    }
    await go(-20, 20, -90)
    const start = await where()
    await slide([150, 250], [150, 196], 1000)
    await shot('touch_walk', 0)
    await touch('touchEnd', [])
    const gone = start.x - (await where()).x
    check('a thumb on the left walks', gone > 3.5, gone.toFixed(2))
    await page.waitForTimeout(500)
    const rest = await where()
    await page.waitForTimeout(400)
    check('and lifting it stops', Math.abs((await where()).x - rest.x) < 0.05)
    await go(-20, 20, -90)
    const yaw = await read(() => game.rig.yaw)
    await slide([560, 160], [700, 160], 150)
    await touch('touchEnd', [])
    check('a thumb on the right turns the view right', (await read(() => game.rig.yaw)) < yaw - 0.5)
    await go(-20, 20, -90)
    await tapOn('.touch .roll')
    await page.waitForTimeout(600)
    check('Roll rolls', start.x - (await where()).x > 2.2)
    await read(() => { const { x, z } = game.people.all.find((p) => p.data?.id === 'wilmot_reave').position; game.player.place(x + 1.4, z, -1.57); game.settle() })
    await page.waitForTimeout(700)
    await tapOn('.prompt')
    check('tapping the prompt talks', await page.locator('.talk').isVisible())
    await shot('touch_talk', 300)
    await tapOn('.talk button:last-child')
    for (let i = 0; i < 6 && await page.locator('.talk').isVisible(); i++) await tapOn('.talk button:last-child')
    check('and answers can be tapped until you part', await page.locator('.talk').isHidden())
    await tapOn('.minimap')
    check('the small map opens the large one', await page.locator('.panel[data-page=map]').isVisible())
    await shot('touch_map', 300)
    await tapOn('.close')
    check('Close closes it', await page.locator('.panel').isHidden())
    await tapOn('.level')
    await shot('touch_pack', 300)
    check('the level ring opens the pack', await page.locator('.panel[data-page=pack]').isVisible())
  }

  if (runs('rain')) {
    // A wet morning in Millbrook: who goes in, who stays, and what the sky does after a reload.
    await read(() => { game.setHour(10); game.weather.set('clear', 24, true); game.player.place(650, 412, -1.57); game.settle(); game.state.takeDamage = () => 0 })
    await page.waitForTimeout(1500)
    const out = () => read(() => game.people.all.filter((p) => !p.data && p.home && p.routine[0].do !== 'Watch' && p.position.distanceTo(game.player.position) < 70 && !p.indoors).length)
    const before = await out()
    await read(() => game.weather.set('storm', 24, true))
    await page.waitForTimeout(2500)
    await shot('rain_town', 0)
    await go(640, 412, 90)
    await page.waitForTimeout(500)
    // The rain's own map of roofs, read back: high over a house, and nothing at all over open ground.
    const roofs = await read(() => {
      const { roofs, shared: { uRoofAt: { value: at } } } = game.stage.downpour
      const height = (x, z) => {
        const out = new Uint16Array(1)
        game.stage.renderer.readRenderTargetPixels(roofs, Math.floor(((x - at.x) / 44 + 0.5) * 256), Math.floor(((at.z - z) / 44 + 0.5) * 256), 1, 1, out)
        const [sign, power, rest] = [out[0] >> 15, (out[0] >> 10) & 31, out[0] & 1023]
        return (sign ? -1 : 1) * 2 ** (power - 15) * (1 + rest / 1024) - game.terrain.height(x, z)
      }
      const inside = ([x, z]) => Math.abs(x - at.x) < 18 && Math.abs(z - at.z) < 18
      const all = game.layout.places.map((p) => p.at)
      const houses = game.layout.places.filter((p) => /cottage|townhouse|longhouse|inn/.test(p.asset) && inside(p.at)).map((p) => height(...p.at))
      const open = []
      for (let x = -16; x <= 16; x += 4) for (let z = -16; z <= 16; z += 4) if (all.every(([px, pz]) => Math.hypot(px - at.x - x, pz - at.z - z) > 14)) open.push(height(at.x + x, at.z + z))
      return { houses, open }
    })
    check('roofs keep the rain off, and open ground does not', roofs.houses.length > 0 && roofs.houses.every((y) => y > 3 && y < 20) && roofs.open.every((y) => y < -500), JSON.stringify(roofs).slice(0, 200))
    for (let i = 0; i < 40 && (await out()) > 0; i++) await page.waitForTimeout(1000)
    check('townsfolk go in out of a storm', before > 2 && (await out()) === 0, `${before} to ${await out()}`)
    check('the watch and those with work to give stay', await read(() => game.people.all.some((p) => p.data && p.character && !p.indoors)))
    await read(() => game.weather.set('clear', 24, true))
    for (let i = 0; i < 25 && (await out()) < before; i++) await page.waitForTimeout(1000)
    check('and come out again after it', (await out()) >= before, String(await out()))
    check('by their own doors, not all at once', await posed())

    await read(() => { game.weather.set('storm', 9, true) })
    await page.waitForTimeout(300)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
    await page.getByRole('button', { name: 'Save here' }).first().click()
    await page.getByRole('button', { name: 'Load' }).last().click()
    await page.waitForFunction(() => !document.querySelector('#hud.away') && window.game && document.querySelector('#loading.done'), null, { timeout: 60000 })
    await page.waitForTimeout(500)
    check('the storm is still there after loading', await read(() => game.weather.kind === 'storm' && game.weather.air.rain > 0.5))
  }
}
