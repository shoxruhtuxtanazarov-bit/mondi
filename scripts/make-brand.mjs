// Готовит из логотипа кафе чёткие крупные версии, иконки сайта и картинку для соцсетей.
// Запуск: npm run brand (нужен только если поменялся public/logo.png)
import { readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const TEAL = { r: 0, g: 147, b: 181 }
const menu = JSON.parse(await readFile('data/menu-snapshot.json', 'utf8'))
const images = JSON.parse(await readFile('data/images.json', 'utf8'))
const photo = (cat, i = 0) => {
  const c = menu.find((x) => x.id === cat)
  const r = [...c.records].sort((a, b) => a.sort - b.sort || a.id - b.id)[i]
  return 'public' + images[r.image].src
}

// Логотип крошечный (290×84): увеличиваем прозрачность и заново делаем края резкими.
async function logoAlpha(width) {
  const { data, info } = await sharp('public/logo.png').extractChannel('alpha').resize({ width, kernel: 'cubic' }).blur(1.6).linear(5, -510).raw().toBuffer({ resolveWithObject: true })
  return { data, w: info.width, h: info.height }
}
async function tinted(alpha, color) {
  return sharp({ create: { width: alpha.w, height: alpha.h, channels: 3, background: color } })
    .joinChannel(alpha.data, { raw: { width: alpha.w, height: alpha.h, channels: 1 } })
    .png({ compressionLevel: 9, palette: false })
    .toBuffer()
}

const big = await logoAlpha(1160)
const trimmed = await sharp(await tinted(big, TEAL)).trim().png().toBuffer()
await writeFile('public/logo-teal.png', trimmed)
const white = await sharp(await tinted(big, { r: 255, g: 255, b: 255 })).trim().png().toBuffer()

// Иконка: буква «M» из логотипа на фирменном фоне.
const m = await sharp(white).extract({ left: 0, top: 0, width: 308, height: (await sharp(white).metadata()).height }).trim().png().toBuffer()
async function icon(size, radius, file) {
  const bg = Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="#0093b5"/></svg>`)
  const letter = await sharp(m).resize({ width: Math.round(size * 0.66), height: Math.round(size * 0.6), fit: 'inside' }).toBuffer()
  await sharp(bg).composite([{ input: letter }]).png().toFile(file)
}
await icon(192, 44, 'app/icon.png')
await icon(180, 0, 'app/apple-icon.png')
await icon(512, 0, 'public/icon-512.png')

// Картинка для ссылок в Telegram, Instagram и т. д.: логотип и три тарелки.
async function plate(file, d) {
  const mask = Buffer.from(`<svg width="${d}" height="${d}"><circle cx="${d / 2}" cy="${d / 2}" r="${d / 2}"/></svg>`)
  return sharp(file).resize(d, d).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
}
const bg = Buffer.from(`<svg width="1200" height="630"><defs><radialGradient id="g" cx=".3" cy=".3" r="1"><stop offset="0" stop-color="#12a9cc"/><stop offset="1" stop-color="#00647d"/></radialGradient></defs><rect width="1200" height="630" fill="url(#g)"/></svg>`)
await sharp(bg)
  .composite([
    { input: await sharp(white).resize({ width: 520 }).toBuffer(), left: 70, top: 225 },
    { input: await plate(photo(26), 420), left: 660, top: 30 },
    { input: await plate(photo(11), 330), left: 850, top: 290 },
    { input: await plate(photo(15), 220), left: 610, top: 400 },
  ].map((x) => x))
  .jpeg({ quality: 84 })
  .toFile('public/og.jpg')
