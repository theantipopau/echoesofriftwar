/**
 * Record the tales as silent video clips for the website, from the running game.
 *   node scripts/shoot.mjs build/logs/screens scripts/record-tales.mjs     (with STAY=1, and TALE=<id> for just one)
 */
import { readFileSync, writeFileSync } from 'node:fs'

const tales = JSON.parse(readFileSync('src/data/content/tales.json', 'utf8')).filter(({ id }) => !process.env.TALE || id === process.env.TALE)
export default async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  for (const { id, name, shots } of tales) {
    await page.getByRole('button', { name: 'Tales' }).click()
    await page.getByRole('button', { name }).click()
    await page.evaluate(() => {
      const chunks = []
      const recorder = new MediaRecorder(document.getElementById('game').captureStream(30), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 2_600_000 })
      recorder.ondataavailable = ({ data }) => chunks.push(data)
      window.clip = () => new Promise((resolve) => {
        recorder.onstop = () => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(',')[1]); reader.readAsDataURL(new Blob(chunks)) }
        recorder.stop()
      })
      recorder.start(500)
    })
    await page.waitForTimeout(3500)
    await page.screenshot({ path: `site/media/${id}.jpg`, quality: 82, type: 'jpeg', clip: { x: 0, y: 80, width: 1280, height: 560 } })
    await page.waitForTimeout(shots.reduce((sum, { seconds }) => sum + seconds, 0) * 1000 - 4000)
    writeFileSync(`site/media/${id}.webm`, Buffer.from(await page.evaluate(() => window.clip()), 'base64'))
    await page.waitForTimeout(900)
    console.log(id, 'recorded')
  }
}
