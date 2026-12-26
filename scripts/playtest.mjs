/**
 * Plays the Three.js game with real keys and checks what happened:
 *   PART=walk|talk|fight|war|book|delve|roam|evenlight|host|fronts|south|rift|keep|pad|touch|rain|sound|ride|wits|assize node scripts/shoot.mjs build/logs/screens scripts/playtest.mjs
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
    // A new game starts at the river picket, with what the past gave you.
    check('you start at the river picket', await read(() => Math.hypot(game.player.position.x - 708, game.player.position.z - 480) < 6 && game.state.getInventory().length > 0))
    const lesson = () => page.locator('.lesson').innerText()
    check('the first lesson is walking', /walk about/i.test(await lesson()))
    await hold('KeyW', 400)
    await page.waitForTimeout(200)
    check('and the next is talking', /oakhurst/i.test(await lesson()), await lesson())
    await shot('lesson', 200)
    await read(() => { const { x, z } = game.people.all.find((p) => p.data?.id === 'maren_oakhurst').position; game.player.place(x + 1.4, z, -1.57) })
    await page.waitForTimeout(400)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(400)
    for (const key of ['Digit1', 'Digit1']) { await page.keyboard.press(key); await page.waitForTimeout(300) }
    check('the captain gives the first quest', await read(() => game.questJournal.getViewState().some((q) => q.id === 'quest_river_short')))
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
  check('the elder gives a quest', await read(() => game.questJournal.getViewState().some((q) => q.id !== 'quest_river_short')))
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
  // The pack says what a thing would change, and then it is so.
  const promised = await read(() => { const { state, items } = game; state.addToInventory(items.getItem('mail_shirt')); return state.getDerivedStats().defense })
  await page.keyboard.press('KeyI')
  await page.waitForTimeout(200) // two presses within one slow frame count as one
  await page.keyboard.press('KeyI')
  await page.locator('.goods .item', { hasText: 'Mail Shirt' }).hover()
  const change = Number(await page.locator('.about .up, .about .down').first().innerText().then((text) => text.replace('\u2212', '-')))
  await page.locator('.goods .item', { hasText: 'Mail Shirt' }).click()
  check('the pack foretells what armour changes', change !== 0 && (await read(() => game.state.getDerivedStats().defense)) === promised + change, `${promised} ${change}`)
  await read(() => { game.state.unequipToInventory('chest'); game.state.consumeItem('mail_shirt') })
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

  const quest = (id) => read((id) => ({ on: game.questJournal.hasActiveQuest(id), done: game.questJournal.hasCompletedQuest(id) }), id)
  const say = async (id, ...picks) => {
    await read((id) => { game.setHour(11); const { x, z } = game.people.all.find((p) => p.data?.id === id).position; game.player.place(x + 1.3, z, -1.57); game.settle() }, id)
    await page.waitForTimeout(400)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(200)
    const [name, talk] = await read((id) => [game.people.all.find((p) => p.data?.id === id).data.name, document.querySelector('.talk')?.innerText ?? ''], id)
    if (!talk.toLowerCase().includes(name.toLowerCase())) check(`${name} answers, and nobody else`, false, talk.slice(0, 60))
    for (const pick of picks) await page.locator('.talk button', { hasText: pick }).click({ timeout: 15000 })
    await page.waitForTimeout(300)
    if (await page.locator('.talk').isVisible()) await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
  }
  /** Fight, with the keys, until nothing named `id` is left standing or `limit` of them have fallen. */
  const slay = async (id, limit = 99) => {
    const left = () => read((id) => game.foes.all.filter((f) => f.data.id === id && f.isAlive()).length, id)
    const began = await left()
    for (let i = 0; i < 12 && (await left()) > Math.max(0, began - limit); i++) {
      await read((id) => { const { player, foes } = game; const f = foes.all.filter((f) => f.data.id === id && f.isAlive()).sort((a, b) => a.position.distanceTo(player.position) - b.position.distanceTo(player.position))[0]; if (!f) return; player.place(f.position.x + 2, f.position.z, 0); game.settle(); game.rig.snap(player.position) }, id)
      await brawl(id, 28)
    }
    return began - (await left())
  }

  if (runs('assize')) {
    // The man who put the water down: hear him, then walk him home, or let the law try him.
    const here = (name) => read((name) => game.people.all.filter((p) => p.name === name).map((p) => [Math.round(p.position.x), Boolean(p.data)]), name)
    await read(() => { game.state.addExperience(2500); game.state.isDead = () => false; game.rivalry.update = () => {} })
    check('nobody is in the pen before the Seam is dealt with', (await here('Dem Oru')).length === 0 && (await here('Aldith Thorley')).length === 0)
    await read(() => { const { questJournal: j, events } = game; j.restoreFromSnapshot({ ...j.getSnapshot(), completedQuestIds: ['quest_river_short', 'quest_short_muster', 'quest_what_they_carry', 'quest_drinking_camp', 'quest_standing_seam'] }); events.emit('QuestCompleted', { questId: 'quest_standing_seam', title: 'The Standing Seam' }) })
    await page.waitForTimeout(500)
    check('then he is, and the clerk has come', (await here('Dem Oru')).length === 1 && (await here('Aldith Thorley')).length === 1)
    await go(712, 474, 215, 9)
    await shot('assize_picket', 1500)
    await say('aldith_thorley', 'Who is he', 'what is the charge', 'Let me ask')
    await say('dem_oru', 'What happened', 'kept walking', 'And now', 'Are you afraid', 'Get some rest')
    await go(706, 482, -90, 5)
    await shot('assize_pen', 1200)
    await say('nessa_whin', 'Did you thank', 'I will tell')
    await go(684, 477.5, 180, 6)
    await shot('assize_yoke', 1200)
    await say('aldith_thorley', 'I have spoken')
    check('she has heard all three', (await quest('quest_put_it_down')).done)
    // A copy of this moment, so that both answers can be given.
    const asked = await read(() => JSON.stringify(game.questJournal.getSnapshot()))

    await say('aldith_thorley', 'Exchange him', 'He will not run')
    await say('dem_oru', 'Walk with me', 'Take the shade')
    await page.waitForTimeout(1500)
    check('Dem walks with you, and the pen is empty', (await read(() => game.ally()?.id === 'dem_oru')) && (await here('Dem Oru')).length === 0)
    await go(866, 548, 90, 10)
    await read(() => { window.__hits = 0; for (const f of game.foes.all.filter((f) => f.data.id === 'penny_pike')) { const was = f.takeHit.bind(f); f.takeHit = (n, from, ...rest) => { if (from.distanceTo(game.ally().position) < 0.1) window.__hits++; return was(n, from, ...rest) } } })
    await shot('assize_ambush', 1200)
    check('three of the Penny Company want him, and can be beaten', (await slay('penny_pike', 3)) >= 3)
    check('he never lifts a hand', (await read(() => window.__hits)) === 0)
    await say('sael_othen', 'Drink with her', 'short year')
    await page.waitForTimeout(600)
    check('he is handed over', await read(() => !game.ally()) && (await here('Dem Oru')).length === 0)
    await say('aldith_thorley', 'They are walking home')
    await page.waitForTimeout(500)
    check('two spearmen are home, and he is at the stone', (await quest('quest_two_for_one')).done && (await here('Hew Parrish')).length === 1 && (await here('Col Whitlow')).length === 1 && (await here('Dem Oru'))[0]?.[0] > 890, JSON.stringify(await here('Dem Oru')))
    await go(899, 531, 45, 6)
    await shot('assize_cups', 1500)
    await page.reload()
    await page.waitForFunction(() => window.game && document.querySelector('#loading.done'), null, { timeout: 60000 })
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.waitForTimeout(800)
    check('and it is all still so in a saved game', (await here('Hew Parrish')).length === 1 && (await here('Dem Oru')).length === 1 && (await here('Aldith Thorley')).length === 1)

    // The other answer.
    await read((asked) => { game.state.isDead = () => false; game.rivalry.update = () => {}; game.regionProgression.clearWorldStateTag('dem_gone'); game.questJournal.restoreFromSnapshot(JSON.parse(asked)); game.events.emit('QuestCompleted', { questId: 'quest_put_it_down', title: 'The Man Who Put It Down' }) }, asked)
    await page.waitForTimeout(500)
    await say('aldith_thorley', 'Try him properly', 'I will ask her')
    await say('dem_oru', 'Keep them on the table', 'So do I')
    await say('nessa_whin', 'what you saw', 'all it needs')
    await say('aldith_thorley', 'she will swear')
    await page.waitForTimeout(500)
    const [dem, hew] = [await here('Dem Oru'), await here('Hew Parrish')]
    check('the law lets him live, he works on the weir, and the two do not come home', (await quest('quest_millbrook_assize')).done && dem.length === 1 && dem[0][0] < 680 && hew.length === 0, JSON.stringify([dem, hew]))
    await go(669, 481, 215, 7)
    await shot('assize_weir', 1500)
  }

  if (runs('wits')) {
    // How foes fight, and how everybody else takes it.
    await read(() => { game.state.isDead = () => false })
    const foe = (id, x, z, hardy = 900) => read(([id, x, z, hardy]) => { const f = game.foes.spawn(id, x, z); f.state.health = hardy; f.hunting = true; window.__foe = f }, [id, x, z, hardy])
    const clear = () => read(() => game.foes.dismiss(() => true))
    await go(560, 398, 0)
    await clear()

    await foe('trench_raider', 560, 400)
    let seen = await read(async () => {
      const f = window.__foe
      const seen = { guarded: false, held: false, broken: false }
      for (let i = 0; i < 900 && !seen.broken; i++) {
        if (i % 5 === 0) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyJ' }))
        if (i % 5 === 2) window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyJ' }))
        const before = f.state.health
        await new Promise(requestAnimationFrame)
        if (f.guarding) seen.guarded = true
        if (f.open > 0) seen.broken = true
        seen.held ||= f.guarding && f.state.health === before
      }
      return seen
    })
    check('pressed hard, a fighter covers up, and a heavy blow beats that down', seen.guarded && seen.broken, JSON.stringify(seen))
    await clear()

    await go(560, 398, 0)
    await foe('mountain_troll', 560, 400.4)
    const turned = await read(async () => {
      const f = window.__foe
      for (let i = 0; i < 1500; i++) {
        const left = f.state.windup
        if (left > 0 && left < 0.13) {
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyJ' }))
          await new Promise(requestAnimationFrame)
          window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyJ' }))
        }
        await new Promise(requestAnimationFrame)
        if (f.open > 0) return true
      }
      return false
    })
    check('a blow met with a blow is turned, even a troll\'s', turned)
    await clear()

    await go(560, 398, 0)
    await read(() => { for (let i = 0; i < 4; i++) { const f = game.foes.spawn('bandit', 559 + i * 0.7, 402); f.state.health = 900; f.hunting = true } })
    await page.waitForTimeout(6500)
    const round = await read(() => { const p = game.player.position; const a = game.foes.all.filter((f) => f.isAlive()).map((f) => Math.atan2(f.position.x - p.x, f.position.z - p.z)).sort((a, b) => a - b); return Math.max(...a.map((v, i) => (i ? v - a[i - 1] : v + 6.283 - a[a.length - 1]))) })
    check('four of them do not queue up in front of you', round < 3.7, round.toFixed(2))
    await clear()

    await go(70, -186, 180, 11)
    const camp = await read(async () => {
      const band = game.foes.all.filter((f) => f.encounter >= 0 && f.position.distanceTo(game.player.position) < 40)
      band.slice(0, -1).forEach((f) => f.takeHit(9999, game.player.position, true))
      const last = band.at(-1)
      last.hunting = true
      const from = last.position.distanceTo(game.player.position)
      let fled = false
      for (let i = 0; i < 240; i++) { await new Promise(requestAnimationFrame); fled ||= last.flight > 0 }
      return { band: band.length, fled, further: last.position.distanceTo(game.player.position) - from }
    })
    check('the last goblin standing runs for it', camp.fled && camp.further > 1, JSON.stringify(camp))

    await read(() => game.setHour(11))
    await go(641, 396, 0, 13)
    await page.waitForTimeout(1500)
    const calm = await read(() => game.people.all.filter((p) => p.character && !p.indoors).length)
    await foe('bandit', 646, 390)
    await page.waitForTimeout(1200)
    const fright = await read(() => { const all = game.people.all.filter((p) => p.character && p.shaken > 0); return { shaken: all.length, cowering: all.filter((p) => p.doing === 'Cower').length, running: all.filter((p) => p.path.length && p.speed > 2.4).length, faces: all.filter((p) => p.character.face?.mood === 'afraid').length } })
    await shot('wits_fright', 0)
    check('a fight in the market sends people running', fright.shaken > 4 && fright.running > 1 && fright.faces > 3, JSON.stringify(fright))
    await clear()
    for (let i = 0; i < 40 && (await read(() => game.people.all.some((p) => p.shaken > 0))); i++) await page.waitForTimeout(500)
    let back = 0
    for (let i = 0; i < 30 && back < calm * 0.8; i++) { await page.waitForTimeout(500); back = await read(() => game.people.all.filter((p) => p.character && !p.indoors).length) }
    check('and they come back when it is over', back >= calm * 0.8, `${back} of ${calm}`)

    // Beside somebody, since who is near the middle of the market is a matter of chance.
    const struck = await read(async () => {
      const near = game.people.all.filter((p) => p.character?.face && !p.data && !p.indoors && p.talkingTo !== 'player').sort((a, b) => a.position.distanceTo(game.player.position) - b.position.distanceTo(game.player.position))[0]
      game.people.rested.spell = 0
      game.people.stir('spell', near.position, 14)
      for (let i = 0; i < 240; i++) {
        await new Promise(requestAnimationFrame)
        if (near.character?.face?.passing?.mood === 'awed') return true
      }
      return false
    })
    check('magic turns heads', struck)
    const faces = await read(() => { const c = game.stage.camera.position; const all = game.people.all.filter((p) => p.character?.face).map((p) => [p.character.face.near, p.position.distanceTo(c)]); return all.every(([near, gap]) => (gap > 14 ? !near : gap < 10 ? near : true)) })
    check('only faces near enough to read are moved', faces)
  }

  if (runs('ride')) {
    // A horse of your own, from the empty saddle to a gallop.
    const steed = () => read(() => ({ x: game.steed.position.x, z: game.steed.position.z, ridden: game.steed.ridden, loyal: game.steed.loyal }))
    const pace = () => read(() => Math.hypot(game.player.velocity.x, game.player.velocity.z))
    const gap = () => read(() => game.steed.position.distanceTo(game.player.position))
    await read(() => { game.state.isDead = () => false })
    const wild = await steed()
    await go(wild.x + 1.4, wild.z, -90)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(300)
    check('a horse that is not yours will not be ridden', !(await steed()).ridden)
    if (await page.locator('.talk').isVisible()) await page.keyboard.press('Escape')
    await say('nell_garrow', 'Whose is she', 'I will follow the prints')
    check('Nell asks who lost a horse', (await quest('quest_empty_saddle')).on)
    await go(806, 595, 0)
    await page.waitForTimeout(800)
    await say('nell_garrow', 'I found where', "A courier's coat", 'Her name is Bracken', 'Come along')
    check('and the horse is yours', (await quest('quest_empty_saddle')).done && (await steed()).loyal)

    await go(560, 398, -90)
    await read(() => { game.foes.all.forEach((f) => (f.hunting = false)); game.steed.place([560, 400], -Math.PI / 2) })
    await page.waitForTimeout(300)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(700)
    check('E puts you in the saddle', (await steed()).ridden)
    await page.keyboard.down('KeyW')
    await page.waitForTimeout(1500)
    const trot = await pace()
    await page.keyboard.down('ShiftLeft')
    await page.waitForTimeout(1500)
    const gallop = await pace()
    await shot('ride_gallop', 0)
    check('she trots, and Shift gallops', trot > 6 && trot < 8 && gallop > 11, `${trot.toFixed(1)} ${gallop.toFixed(1)}`)
    check('hooves are heard', await read(() => game.sound.heard.includes('hoof')))
    await page.keyboard.up('ShiftLeft')
    await page.keyboard.up('KeyW')
    await page.waitForTimeout(1300)
    check('and stops when you let go', (await pace()) < 0.2)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(500)
    check('E gets you down beside her', !(await steed()).ridden && (await gap()) > 0.7 && (await gap()) < 2)
    await read(() => { const { x, z } = game.player.position; game.player.place(x + 22, z, 0); game.settle() })
    await page.keyboard.press('KeyH')
    for (let i = 0; i < 16 && (await gap()) > 5; i++) await page.waitForTimeout(500)
    check('she comes when you whistle', (await gap()) <= 5, (await gap()).toFixed(1))
    await go(640, 404, 0)
    await page.keyboard.press('KeyH')
    for (let i = 0; i < 30 && (await gap()) > 6; i++) await page.waitForTimeout(500)
    check('even from far off', (await gap()) <= 6, (await gap()).toFixed(1))

    await read(() => { const { x, z } = game.player.position; game.steed.place([x + 1.5, z], 0) })
    await page.waitForTimeout(200)
    await read(() => game.player.mount(game.steed))
    await page.waitForTimeout(600)
    await page.keyboard.press('KeyJ')
    await page.waitForTimeout(150)
    check('a blow puts you on your feet', !(await steed()).ridden)
    await page.waitForTimeout(900)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
    await page.getByRole('button', { name: 'Save here' }).first().click()
    await page.getByRole('button', { name: 'Load' }).last().click()
    await page.waitForFunction(() => !document.querySelector('#hud.away') && window.game && document.querySelector('#loading.done'), null, { timeout: 60000 })
    await page.waitForTimeout(500)
    check('she is still yours after loading, and beside you', (await steed()).loyal && (await gap()) < 6, (await gap()).toFixed(1))
  }

  if (runs('host')) {
    // The war from the first morning to the War Road, played.
    await read(() => { game.state.isDead = () => false })
    const captain = 'maren_oakhurst'
    await say(captain, 'What are we guarding', 'I will see them off')
    check('the captain sends you to the river', (await quest('quest_river_short')).on)
    check('the strangers can be driven off the bank', (await slay('host_spear', 3)) >= 3)
    // What the war has done to the land, and what the quests put right.
    const land = () => read(() => ({
      river: +(game.terrain.brim(712, 467.3) - game.terrain.waterLevel(712, 467.3)).toFixed(2), seam: game.world.rifts.find(({ at }) => at.x === 950).open.value,
      road: game.people.all.filter((p) => p.name === 'Osbert').length, wenna: game.people.all.filter((p) => p.name === 'Wenna Tarrow').length,
      house: ['burnt_house', 'raised_house', 'cottage'].filter((name) => game.world.passing.some(({ place, clear }) => clear && place.asset === name && place.at[0] === 762)).join(),
    }))
    const before = await land()
    check('the war has lowered the river, burnt a farm and put a family on the road', before.river > 0.9 && before.seam === 1 && before.road === 1 && before.wenna === 1 && before.house === 'burnt_house', JSON.stringify(before))
    await say(captain, 'They are off the bank')
    check('and she hears of it', (await quest('quest_river_short')).done)
    await say(captain, 'What do you need', 'I will ask them')
    for (const id of ['jory_slate', 'constance_ivery', 'agnes_wheatley']) await say(id)
    await say(captain, 'They have given what they can')
    check('Millbrook answers the muster', (await quest('quest_short_muster')).done)
    await say(captain, 'What is it', 'I will follow the road')
    check('the water-bearers can be stopped', (await slay('host_carrier', 2)) >= 2)
    await say('ommer_tey', 'Where do you come from')
    await say(captain, 'I believe her')
    check('the digger is found and spoken for', (await quest('quest_what_they_carry')).done)
    await say(captain, 'What do we do about it', 'I will find the ladle')
    await go(985, 600, 180)
    await page.waitForTimeout(400)
    check('the Ladler can be beaten', (await slay('the_ladler')) === 1)
    // Somebody who is greeting you just then must still make way for who they become.
    await read(() => Object.assign(game.people.all.find((p) => p.name === 'Wenna Tarrow'), { talkingTo: 'player', talkLeft: 4 }))
    await say(captain, 'The Ladler is dead')
    check('the camp is broken', (await quest('quest_drinking_camp')).done)
    await say(captain, 'the tear on the hill', 'I will climb it')
    await go(953, 499, 0)
    await page.waitForTimeout(400)
    check('the Keeper can be beaten', (await slay('well_keeper')) === 1)
    await say('ommer_tey', 'What will the Seam do now')
    await say(captain, 'I have asked')
    check('the Seam is answered for', (await quest('quest_standing_seam')).done)
    await page.waitForFunction(() => game.world.rifts.find(({ at }) => at.x === 950).open.value <= 0.4, null, { timeout: 40000 }).catch(() => {})
    await page.waitForTimeout(4000)
    const after = await land()
    check('the river rises, the Seam draws in, the house goes up and the family goes home', after.river < 0.5 && after.seam <= 0.4 && after.road === 0 && after.wenna === 1 && after.house === 'raised_house', JSON.stringify(after))
    await say(captain, 'What now', 'I will carry the word north')
    await go(740, -36, 0)
    await page.waitForTimeout(400)
    await say('camp_marshal_iona')
    check('and the War Road is told', (await quest('quest_up_the_war_road')).done)
    await page.reload()
    await page.waitForFunction(() => window.game && document.querySelector('#loading.done'), null, { timeout: 60000 })
    check('the title looks out on a low river', (await land()).river > 0.9)
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.waitForTimeout(800)
    const again = await land()
    check('a saved game opens on the land as it was left', JSON.stringify(again) === JSON.stringify(after), JSON.stringify(again))
  }

  if (runs('rift')) {
    // The thin sky: the lost patrol, the market, the Seam, somebody at your side, and a rival who keeps coming back.
    await read(() => { game.state.addExperience(9000); game.state.isDead = () => false; game.rivalry.update = () => {} })
    const tags = (tag) => read((tag) => game.regionProgression.hasWorldStateTag(tag), tag)
    const finish = (...ids) => read((ids) => game.questJournal.restoreFromSnapshot({ ...game.questJournal.getSnapshot(), completedQuestIds: [...game.questJournal.getSnapshot().completedQuestIds, ...ids] }), ids)
    await finish('quest_seven_wells', 'quest_level_stone')
    await say('bettrys_penhale', 'Who is leaving them', 'I will go and ask')
    await go(684, 118, 180, 15)
    await shot('rift_camp', 1500)
    await say('oshe_karrun', 'I will tell my serjeant')
    await shot('rift_oshe', 300)
    await say('bettrys_penhale', 'They are lost')
    check('the quiet camp is found', (await quest('quest_quiet_camp')).done)
    await say('idri_vael', 'What do the bowls', 'I will take the bowl')
    await go(950, 502, 180)
    await page.waitForTimeout(500)
    await say('ommer_tey', 'somebody else had made it thin')
    await say('idri_vael', 'It leans')
    check('the thin sky is explained', (await quest('quest_thin_sky')).done)
    await say('oshe_karrun', 'Neighbours', 'She will not laugh')
    await say('bettrys_penhale', 'She will be glad')
    await say('oshe_karrun', 'She wrote it down')
    check('there is a truce', (await quest('quest_shared_fire')).done)
    await say('oshe_karrun', 'Walk with me', 'Come on')
    await page.waitForTimeout(500)
    check('Oshe walks with you, and is no longer in camp', await read(() => game.ally()?.id === 'oshe_karrun' && !game.people.all.some((p) => p.data?.id === 'oshe_karrun')))
    await go(700, 82, 0, 7)
    await hold('KeyW', 1500)
    await shot('rift_ally', 900)
    check('and keeps up', await read(() => game.ally().position.distanceTo(game.player.position) < 6))

    await say('bettrys_penhale', 'You look worse', 'I will shut it')
    await go(994, 266, 180, 16)
    await shot('rift_market', 1200)
    // Stand still, and let her do some of it.
    const health = () => read(() => game.foes.all.filter((f) => f.encounter >= 0 && f.position.distanceTo(game.player.position) < 40).reduce((sum, f) => sum + f.state.getHealth(), 0))
    await go(994, 246, 180, 9)
    const before = await health()
    await page.waitForTimeout(5000)
    await shot('rift_beside', 10)
    check('she fights beside you', (await health()) < before, `${before} to ${await health()}`)
    check('the Quartermaster can be beaten', (await slay('the_quartermaster')) === 1)
    await say('bettrys_penhale', 'Corley Vant has')
    check('the market is shut', (await quest('quest_sold_twice')).done)

    await say('idri_vael', 'Is it over', 'I will clear')
    await go(952, 503, 180, 12)
    await shot('rift_borrower', 1500)
    check('the Borrower can be beaten', (await slay('the_borrower')) === 1)
    await say('idri_vael', 'Shut the door')
    check('the Seam is shut', (await quest('quest_last_seam')).done)

    // Part with her, and she is back in her own camp.
    await go(700, 82, 0)
    await page.waitForTimeout(1500)
    check('you can part', /Part with Oshe/.test(await page.locator('.prompt').innerText()), await page.locator('.prompt').innerText())
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(400)
    check('and she goes home', await read(() => !game.ally() && game.people.all.some((p) => p.data?.id === 'oshe_karrun')))

    // A rival: met, beaten, spared, met again in better clothes, spared again, and then a friend.
    await read(() => { delete game.rivalry.update })
    const meet = () => read(() => { game.foes.dismiss(() => true); const f = game.rivalry.meet(game.player.position, 6, 'sefa_quillan'); return f && { health: f.data.stats.maxHealth, said: game.callsNow() } })
    const field = async () => { await go(640, 560, 180); await page.waitForTimeout(300) }
    const face = () => read(() => { const { foe } = game.rivalry; game.player.place(foe.position.x + 2, foe.position.z, -1.57); game.settle(); game.rig.distance = game.rig.wanted = 7; game.rig.snap(game.player.position) })
    const wearDown = () => read(() => { const { foe } = game.rivalry; for (let i = 0; i < 60 && !foe.yielded; i++) foe.takeHit(12, game.player.position, false) })
    const spare = async () => {
      await face()
      await page.waitForTimeout(400)
      const prompt = await page.locator('.prompt').innerText()
      await page.keyboard.press('KeyE')
      await page.waitForTimeout(200)
      return prompt
    }
    await field()
    const first = await meet()
    check('a rival finds you', /paid to find you/.test(first?.said.at(-1)), JSON.stringify(first))
    await face()
    await shot('rift_rival', 700)
    await wearDown()
    await page.waitForTimeout(400)
    check('she gives in, and stops', await read(() => game.rivalry.foe.yielded && game.rivalry.foe.isAlive()))
    check('and can be spared', /Let Sefa Quillan go/.test(await spare()))
    check('which is remembered', await read(() => game.rivalry.grudges.sefa_quillan.last === 'spared'))
    await field()
    const second = await meet()
    check('she comes back stronger, and says something else', second.health > first.health && second.said.at(-1) !== first.said.at(-1), JSON.stringify(second))
    await face()
    await shot('rift_rival_again', 700)
    await wearDown()
    await page.waitForTimeout(1200)
    await spare()
    await read(() => { game.foes.dismiss(() => true); const { player, foes, state } = game; foes.spawn('turncoat', player.position.x + 3, player.position.z); foes.all.at(-1).hunting = true; state.takeDamage(state.getMaxHealth() * 0.8) })
    await page.waitForTimeout(600)
    check('twice spared, she comes when you are hard pressed', await read(() => game.ally()?.id === 'sefa_quillan'))
    await shot('rift_friend', 700)
    await read(() => game.foes.dismiss(() => true))
    await meet()
    await read(() => { for (let i = 0; i < 200 && game.rivalry.foe?.isAlive(); i++) { game.rivalry.foe.safe = 0; game.rivalry.foe.takeHit(20, game.player.position, false) } })
    await page.waitForTimeout(300)
    check('and she can be killed, for good', await read(() => game.rivalry.grudges.sefa_quillan.last === 'slain'))
    // Another, who robs you, is burned, learns from it, and is found at home by asking about him.
    const rob = await read(() => {
      const { rivalry, player, state, foes } = game
      foes.dismiss(() => true)
      rivalry.meet(player.position, 6, 'osk_rudkin')
      const before = state.getInventory().length
      rivalry.end('won')
      const { taken } = rivalry.grudges.osk_rudkin
      rivalry.meet(player.position, 6, 'osk_rudkin')
      const { foe } = rivalry
      const plain = rivalry.through(foe, 100, 'frost'), feared = rivalry.through(foe, 100, 'fire')
      const less = state.getInventory().length
      rivalry.end('lost')
      foes.dismiss(() => true)
      return { taken, before, less, after: state.getInventory().length, plain, feared, grudge: rivalry.grudges.osk_rudkin }
    })
    check('a rival who wins takes something, and it can be won back', rob.taken && rob.less === rob.before - 1 && rob.after === rob.before && !rob.grudge.taken, JSON.stringify(rob))
    check('he dreads fire, and it marks him', rob.feared > rob.plain && rob.grudge.scars[0] === 'fire')
    const scarred = await read(() => {
      const { rivalry } = game
      // Every mark in turn, to look at: on four who are otherwise the same as they were.
      const lost = (by) => ({ bouts: 1, lost: 1, spared: 0, last: 'lost', wary: by, scars: [by] })
      Object.assign(rivalry.grudges, { sefa_quillan: { ...lost('storm') }, una_marrable: { ...lost('blade') }, corrin_addick: { ...lost('frost') }, wenna_thrupp: { ...lost('roots') } })
      return rivalry.known().map(({ id, scars }) => [id, ...scars])
    })
    check('marks are kept', scarred.length === 5, JSON.stringify(scarred))
    const gossip = await read(() => { for (let i = 0; i < 99; i++) { const g = game.rivalry.gossip(); if (g.id === 'osk_rudkin') { game.regionProgression.setWorldStateTag('heard_osk_rudkin'); return g.tale } } })
    check('somebody has seen him', /Ashdown/.test(gossip), gossip)
    await page.keyboard.press('KeyL')
    await page.getByRole('button', { name: /Rivals, 5/ }).click()
    for (const name of ['Osk Rudkin', 'Sefa Quillan', 'Una Marrable', 'Corrin Addick', 'Wenna Thrupp']) {
      await page.getByRole('button', { name }).click()
      await shot(`rift_journal_${name.split(' ')[0].toLowerCase()}`, 300)
    }
    await page.keyboard.press('Escape')
    const haunts = await read(async () => {
      const { default: data } = await import('/src/data/content/rivals.json?import')
      return data.rivals.map(({ id, haunt: [x, z] }) => ({ id, dry: game.terrain.height(x, z) > game.terrain.waterLevel(x, z) + 0.2, slope: +game.terrain.slope(x, z).toFixed(2) }))
    })
    check('every resting place is dry, level ground', haunts.every(({ dry, slope }) => dry && slope < 0.5), JSON.stringify(haunts))
    await read(() => game.foes.dismiss(() => true))
    await go(610, 590, 180)
    await page.waitForTimeout(1500)
    const caught = await read(() => ({ who: game.rivalry.foe?.data.id, said: game.callsNow().at(-1), tag: game.regionProgression.hasWorldStateTag('heard_osk_rudkin') }))
    check('and there he is, at his supper', caught.who === 'osk_rudkin' && /eating/.test(caught.said) && !caught.tag, JSON.stringify(caught))
    await face()
    await read(() => { const { rig, rivalry: { foe }, player } = game; game.weather.set('clear', 24, true); rig.yaw = Math.atan2(foe.position.x - player.position.x, foe.position.z - player.position.z); rig.distance = rig.wanted = 4.5; rig.snap(player.position) })
    await shot('rift_rival_burned', 300)
    check('there is no truce with a broken word', !(await tags('patrol_hostile')))
  }

  if (runs('south')) {
    // The south country, from a bare ship to the first tide. Then a notice that goes up again, and a harder war.
    await read(() => { game.state.addExperience(9000); game.state.isDead = () => false })
    const done = async (words, id) => check(words, (await quest(id)).done)
    const visit = async (x, z) => { await go(x, z, 0); await page.waitForTimeout(500) }
    await visit(14, 1770)
    await say('averil_stroud', 'What is stopping you', 'I will clear the beach')
    await visit(-64, 1712)
    check('the wreckers can be driven off', (await slay('wrecker', 3)) >= 3)
    await visit(-84, 1766)
    await say('averil_stroud', 'The beach is clear')
    await done('the keel is laid', 'quest_dry_keel')

    await say('averil_stroud', 'Why do you want crooked wood', 'I will ask politely')
    await say('gethin_marl')
    await visit(655, 1978)
    check('the timber-reivers can be beaten', (await slay('timber_reiver', 4)) >= 4)
    await say('averil_stroud', 'Gethin will send the ribs')
    await done('the ship has her ribs', 'quest_crooked_wood')

    await say('hob_tarnley', 'The ship needs water', 'I will turn him out')
    await visit(1868, 1884)
    check('Hask can be beaten', (await slay('weir_captain')) >= 1)
    await visit(1893, 2078)
    await say('hob_tarnley', 'The gate is yours')
    await done('the tarns are holding', 'quest_four_gates')

    await say('averil_stroud', 'Is she ready', 'I will move him')
    await visit(70, 1974)
    check('the false reeve can be beaten', (await slay('false_reeve')) >= 1)
    await say('edda_stannard')
    await say('averil_stroud', 'The chain is up')
    await done('and she goes out on the tide', 'quest_first_tide')

    const board = async () => { await visit(8, 1768.2); await page.keyboard.press('KeyE'); await page.waitForTimeout(250) }
    await board()
    await page.locator('.talk button').first().click()
    await page.locator('.talk button', { hasText: 'Take it down' }).click({ timeout: 4000 })
    check('a notice can be taken', (await quest('bounty_wreckers')).on)
    await read(() => { for (let i = 0; i < 3; i++) game.questJournal.onEnemyKilled('wrecker', game.state) })
    await done('and done', 'bounty_wreckers')
    await board()
    await page.locator('.talk button').first().click()
    await page.locator('.talk button', { hasText: 'Take it down' }).click({ timeout: 4000 })
    check('and is put up again for whoever wants more', await read(() => game.questJournal.needsKill('wrecker')))
    if (await page.locator('.talk').isVisible()) await page.keyboard.press('Escape')

    const strength = () => read(() => { const { x, z } = game.player.position; const foe = game.foes.spawn('wrecker', x + 30, z); const { maxHealth } = foe.state.data.stats; foe.state.takeDamage(9999); return maxHealth })
    const fair = await strength()
    await page.keyboard.press('Escape')
    await page.locator('.hardship input').nth(3).check({ timeout: 4000 })
    await shot('south_war', 300)
    await page.keyboard.press('Escape')
    const last = await strength()
    check('the war can be made harder', last > fair * 3, `${fair} to ${last}`)
  }

  if (runs('keep')) {
    // Wexcombe Keep: an old order, a fight that changes halfway, and what may be found by looking.
    await read(() => { game.state.addExperience(9000); game.state.isDead = () => false })
    await go(1112, 160, 180, 14)
    await shot('keep_gate', 900)
    await say('nan_averley', 'Why are you camped here', 'I will relieve him')
    check('the errand is taken', (await quest('quest_late_relief')).on)
    await go(1106, 190, 0)
    await page.waitForTimeout(500)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(700)
    check('the stair goes down', await read(() => game.player.position.x > game.UNDERGROUND_X))
    await shot('keep_below', 500)
    const shades = () => read(() => game.foes.all.filter((f) => f.data.id === 'watch_shade' && f.isAlive()).length)
    const before = await shades()
    const rally = await read(() => {
      const boss = game.foes.all.find((f) => f.data.id === 'captain_averley')
      const { x, z } = boss.position
      game.player.place(x - 3, z, 1.57)
      game.settle()
      boss.takeHit(Math.ceil(boss.state.getHealth() * 0.55), game.player.position, false)
      return boss.isAlive()
    })
    await page.waitForTimeout(300)
    check('the captain calls his watch at half his health', rally && (await shades()) === before + 2, `${before} to ${await shades()}`)
    await shot('keep_captain', 300)
    // Stand still for the slam, to see that it warns, and lands.
    const boss = (what) => read((what) => { const f = game.foes.all.find((f) => f.data.id === 'captain_averley'); return what === 'near' ? (game.player.place(f.position.x - 2, f.position.z, 1.57), game.settle()) : f.state.isSlam() && f.state.getWindupProgress() }, what)
    await read(() => game.state.heal(9999))
    await boss('near')
    let warned = 0
    for (let i = 0; i < 160 && warned < 0.6; i++) { warned = (await boss()) || 0; await page.waitForTimeout(40) }
    await page.screenshot({ path: 'build/logs/screens/keep_slam.png' })
    const whole = await read(() => game.state.getHealth())
    await page.waitForTimeout(900)
    await page.screenshot({ path: 'build/logs/screens/keep_slammed.png' })
    check('he strikes the ground, after a fair warning', warned >= 0.6 && (await read(() => game.state.getHealth())) < whole, `${whole} health before`)
    check('and can be beaten', (await slay('captain_averley')) >= 1)
    await page.waitForTimeout(400)
    const glitter = () => read(() => [...game.state.getInventory(), ...game.things.map((t) => t.item).filter(Boolean)].map((i) => i.id))
    console.log('     carried', JSON.stringify(await glitter()))
    await read(() => { const [x, z] = game.layout.dungeons.wexcombe_keep.back; game.surface(); game.player.place(x, z, 0); game.settle() })
    await say('nan_averley', 'Captain Averley is relieved')
    check('and Nan is told', (await quest('quest_late_relief')).done)

    // A chest that somebody hid.
    const house = await read(() => game.hidden()[0])
    await go(house.at[0], house.at[1], 0)
    await page.waitForTimeout(400)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(700)
    check('a house with a secret can be entered', (await read(() => game.house())) !== null)
    await read(() => { const chest = game.things.find((t) => t.prompt() === 'Open the chest under the blanket'); game.player.place(chest.at[0], chest.at[1] + 1.1, 3.14); game.settle() })
    await shot('keep_chest', 400)
    const had = await read(() => game.state.getInventory().length)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(300)
    const found = await read(() => game.state.getInventory().at(-1))
    check('and holds something rare', (await read(() => game.state.getInventory().length)) === had + 1 && found.id.split('~').length === 3, `${found.name}, ${found.rarity}`)
    await page.keyboard.press('KeyI')
    await shot('keep_pack', 500)
    check('with its picture', await read(() => [...document.querySelectorAll('img.icon')].every((i) => !i.complete || i.naturalWidth > 0)))
    await page.keyboard.press('Escape')
    await page.reload()
    await page.waitForFunction(() => window.game && document.querySelector('#loading.done'), null, { timeout: 60000 })
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.waitForTimeout(500)
    check('it is still there after loading, and so is the empty chest', await read((id) => game.state.getInventory().some((i) => i.id === id), found.id))
  }

  if (runs('fronts')) {
    // The Seven Wells, from the War Road to the truce. The first six war quests are taken as done; the rest is played.
    await read(() => { game.state.addExperience(9000); game.state.isDead = () => false; for (const id of ['quest_river_short', 'quest_short_muster', 'quest_what_they_carry', 'quest_drinking_camp', 'quest_standing_seam', 'quest_up_the_war_road']) { game.questJournal.completedQuestIds.add(id) } })
    const done = async (words, id) => check(words, (await quest(id)).done)
    const boss = async (id, x, z) => { await go(x, z, 180); await page.waitForTimeout(400); check(`${id} can be beaten`, (await slay(id)) === 1) }
    await say('camp_marshal_iona', 'Who would know how many', 'I will ask Ommer')
    await say('ommer_tey', 'I have written it down')
    await say('camp_marshal_iona', 'Seven wells')
    await done('the wells are counted', 'quest_seven_wells')

    await say('ivo_lindle', 'Where is the water going', 'I will shut his sluice')
    await boss('sluice_master', 711, -396)
    await say('ivo_lindle', 'The sluice is shut')
    await done('Glasswater is holding', 'quest_sunk_shore')

    await say('nerys_coll', 'What do they need', 'I will see it done')
    await say('isha_vell')
    await go(-42, 860, 0)
    await page.waitForTimeout(500)
    await say('nerys_coll', 'The barrels are on their way')
    await done('the Salt Rest has water', 'quest_sweet_water')

    await say('wystan_hallam', 'What is below the road', 'I will stop him')
    check('the ice-cutters can be beaten', (await slay('host_rimewalker', 3)) >= 3)
    await boss('ice_tapper', 236, -822)
    await say('wystan_hallam', 'The cutting has stopped')
    await done('the pass is safe', 'quest_blue_hole')

    await say('camp_marshal_iona', 'Where is the last one', 'I will find her')
    await say('judith_marlowe')
    await done('Captain Marlowe is not alone', 'quest_tally_of_wells')
    await say('judith_marlowe', 'How do we take the Great Well', 'I will speak to him')
    await say('orro_tey')
    await boss('rope_master', 1748, 802)
    await say('judith_marlowe', 'The Rope-Master is dead')
    await done('the drum stops', 'quest_great_well')
    await say('judith_marlowe', 'What happens now', 'I will ask them all')
    await say('orro_tey')
    await say('ommer_tey')
    await go(909, 477, 0)
    await page.waitForTimeout(500)
    await say('maren_oakhurst', 'They will come')
    await done('and there is a truce', 'quest_level_stone')
  }

  if (runs('evenlight')) {
    // Charlotte's story from the first candle to the lit lantern. The ten keepers' own errands are taken as done; the rest is played.
    const lantern = () => read(() => game.world.passing.some(({ place, clear }) => clear && place.asset === 'evenlight_fire'))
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

  if (runs('sound')) {
    // What each ground, blow and sky sounds like. A test machine may have no voices, so two are lent to it.
    await read(() => {
      const lines = (window.lines = [])
      const lent = [{ name: 'Test Hazel', lang: 'en-GB', localService: true }, { name: 'Test George', lang: 'en-GB', localService: true }]
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text } }
      game.voice.synth = { getVoices: () => lent, speak: (line) => { lines.push([line.voice.name, line.text]); setTimeout(() => line.onend?.(), 400) }, cancel: () => {} }
      game.state.takeDamage = () => 0
      game.setHour(11)
      game.weather.set('clear', 24, true)
    })
    await page.waitForTimeout(4000)
    const ready = await read(() => [game.sound.buffers.size, game.sound.ordered.size])
    check('the workshop has made what was ordered', ready[0] > 60 && ready[0] >= ready[1] - 6, ready.join(' of '))
    const treads = {}
    for (const [name, x, z] of [['ford', 712, 467.3], ['road', 717, 470], ['wood', 560, 330], ['salt', 132, 716], ['ice', 221, -835]]) {
      await go(x, z, 0)
      await read(() => { game.sound.heard.length = 0 })
      await page.keyboard.down('KeyW')
      await page.waitForTimeout(1800)
      await page.keyboard.up('KeyW')
      treads[name] = await read(() => [...new Set(game.sound.heard.filter((sound) => sound.startsWith('step_')))])
    }
    check('different ground sounds different', new Set(Object.values(treads).flat()).size >= 3, JSON.stringify(treads))
    check('a kit moves with its wearer', await read(() => game.sound.heard.includes('gear')))

    for (const [kind, part] of [['hail', 'hail'], ['dust', 'grit'], ['storm', 'rain']]) {
      await go(740, 452, 60)
      await read((kind) => game.weather.set(kind, 24, true), kind)
      await page.waitForTimeout(2600)
      const heard = await read((part) => game.sound.levels[part], part)
      check(`${kind} is heard`, heard > 0.05, String(heard))
      if (kind === 'storm') await read(() => game.stage.strike(500))
      await shot(`sky_${kind}`, 0)
    }
    await read(() => game.weather.set('clear', 24, true))

    await go(752, 478, 0)
    await read(() => { game.sound.heard.length = 0 })
    await page.waitForTimeout(2500)
    const fight = await read(() => [game.sound.heard.includes('cue_roused'), game.sound.worst])
    check('the band comes in when they come at you', fight[0] && fight[1] > 0, JSON.stringify(fight))
    await slay('host_spear')
    await page.waitForTimeout(1500)
    check('and stops when it is over', await read(() => game.sound.worst === 0))

    await read(() => { const { x, z } = game.people.all.find((p) => p.data?.id === 'maren_oakhurst').position; game.player.place(x + 1.3, z, -1.57); game.settle() })
    await page.waitForTimeout(400)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(150)
    const spoken = await read(() => [window.lines.length, /voice\/\w+\.ogg$/.test(game.voice.playing?.src ?? '') && !game.voice.playing.paused, game.voice.speaking, game.sound.ducked])
    check('the captain speaks aloud, and the world stands back for her', spoken[0] === 0 && spoken[1] && spoken[2] && spoken[3] < 1, JSON.stringify(spoken))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
    check('and stops when you walk away', await read(() => !game.voice.speaking && game.sound.ducked === 1))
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
