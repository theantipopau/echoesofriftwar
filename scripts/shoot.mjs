/**
 * Play the Three.js game in a real browser and take pictures.
 *   node scripts/shoot.mjs <out-dir> [scenario.mjs]
 * Needs the dev server running, and Chrome installed. A scenario exports
 * default async ({ page, shot, go }) => {}.
 */
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const [out = 'build/logs/screens', scenario] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', ...(process.env.CHROME_ARGS?.split(' ') ?? [])] })
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
const problems = []
page.on('console', (message) => ['error', 'warning'].includes(message.type()) && problems.push(message.text().slice(0, 700)))
page.on('pageerror', (error) => problems.push(String(error.stack ?? error).slice(0, 700)))
try {
  const began = Date.now()
  await page.goto(`${process.env.GAME_URL ?? 'http://localhost:5173'}/three.html?debug${process.env.QUERY ?? ''}`)
  await page.waitForFunction(() => document.querySelector('#loading.done') || /Could not/.test(document.getElementById('load-note').textContent), null, { timeout: 60000 })
  console.log('loaded in', Date.now() - began, 'ms')
  await page.waitForTimeout(1200)
  if (!process.env.STAY) {
    await page.getByRole('button', { name: 'New game' }).click()
    await page.getByRole('button', { name: 'Begin' }).click()
    await page.getByRole('button', { name: 'Skip' }).click()
    await page.waitForTimeout(600)
  }
  const shot = async (name, settle = 900) => {
    await page.waitForTimeout(settle)
    await page.screenshot({ path: `${out}/${name}.png` })
    console.log(name, await page.locator('.debug').textContent())
  }
  /** Stand somewhere, camera looking along `yaw` (degrees), zoomed to `distance`. */
  const go = (x, z, yaw = -90, distance = 13.5) => page.evaluate(([x, z, yaw, distance]) => {
    const { player, rig } = window.game
    player.place(x, z, (yaw * Math.PI) / 180)
    window.game.settle()
    rig.yaw = (yaw * Math.PI) / 180
    rig.wanted = rig.distance = rig.clear = distance
    rig.snap(player.position)
  }, [x, z, yaw, distance])
  if (scenario) await (await import(pathToFileURL(resolve(scenario)).href)).default({ page, shot, go })
  else await shot('start')
} catch (error) {
  problems.push(`the script stopped: ${error.message}`)
  process.exitCode = 1
} finally {
  console.log('PROBLEMS', problems.length, [...new Set(problems)].slice(0, 8).join('\n---\n'))
  await browser.close()
}
