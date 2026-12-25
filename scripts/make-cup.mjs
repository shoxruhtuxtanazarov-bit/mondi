// Готовит кадры 3D-чашки для первого экрана: public/cup/. Запуск: npm run cup
// Нужен установленный Google Chrome (путь можно задать переменной CHROME).
//
// Раньше чашка рисовалась на устройстве гостя через WebGL, и слабые телефоны не успевали.
// Теперь сцена (scripts/cup/scene.js) рисуется один раз здесь, а сайт показывает готовые кадры.
import { createReadStream } from 'node:fs'
import { mkdir, rm, stat } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'
import sharp from 'sharp'

const FRAMES = 26 // столько же в components/home/Cup.tsx
const SIZES = { l: 1040, s: 700 }
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const OUT = path.join(ROOT, 'public/cup')
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const PAGE = `<!doctype html><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script><script type="module" src="/scripts/cup/scene.js"></script>`
const TYPES = { '.js': 'text/javascript', '.png': 'image/png', '.webp': 'image/webp' }
const server = http.createServer(async (req, res) => {
  if (req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(PAGE)
  const file = path.join(ROOT, path.normalize(req.url.split('?')[0]))
  if (!(await stat(file).catch(() => null))?.isFile()) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' })
  createReadStream(file).pipe(res)
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage()
  page.on('pageerror', (err) => console.error(err))
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction('window.ready', { timeout: 60_000 })
  const shot = async (call, ...args) => Buffer.from((await page.evaluate((name, a) => window[name](...a), call, args)).split(',')[1], 'base64')

  await rm(OUT, { recursive: true, force: true })
  for (const key of Object.keys(SIZES)) await mkdir(path.join(OUT, key), { recursive: true })

  const jobs = []
  const save = (png, size, file, options) => jobs.push(sharp(png).resize(size, size).webp({ effort: 6, ...options }).toFile(path.join(OUT, file)))
  for (let i = 0; i < FRAMES; i++) {
    const png = await shot('cup', i / (FRAMES - 1), SIZES.l)
    for (const [key, size] of Object.entries(SIZES)) save(png, size, `${key}/${i}.webp`, { quality: i === 0 || i === FRAMES - 1 ? 86 : 76, alphaQuality: 80 })
  }
  save(await shot('coffee', 1400), 1400, 'coffee.webp', { quality: 80 })
  const turns = [[1.5, 0.1, 0.5], [1.05, 0.35, -0.5], [2.05, -0.3, 1.1], [-1.2, 0.3, 0.4]]
  for (const [i, turn] of turns.entries()) save(await shot('bean', turn, 220), 220, `bean-${i}.webp`, { quality: 82 })
  for (const i of [0, 1]) jobs.push(sharp(await shot('steam', 3 + i * 2.1, 260, 360)).resize(260, 360).blur(2).webp({ quality: 60 }).toFile(path.join(OUT, `steam-${i}.webp`)))
  const done = await Promise.all(jobs)
  console.log(`Готово: ${done.length} файлов, ${Math.round(done.reduce((n, f) => n + f.size, 0) / 1024)} КБ`)
} finally {
  await browser.close()
  server.close()
}
