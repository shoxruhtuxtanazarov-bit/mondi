// Рисует текстуру капучино для 3D-чашки: public/latte.webp. Запуск: npm run latte
// 1. SVG-маска «где молоко»: лепестки розетты и сердце.
// 2. Размытие и искажение шумом — края расплываются, как в настоящей чашке.
// 3. Смешивание с крема, которая темнеет к краю.
import sharp from 'sharp'

const SIZE = 1400
const lerp = (a, b, t) => a + (b - a) * t
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const smooth = (v, a, b) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const random = (seed) => () => {
  seed = (seed * 16807) % 2147483647
  return (seed - 1) / 2147483646
}
function makeNoise(seed) {
  const rnd = random(seed)
  const N = 64
  const grid = Float32Array.from({ length: N * N }, () => rnd())
  const at = (x, y) => grid[(y & (N - 1)) * N + (x & (N - 1))]
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y)
    let fx = x - xi, fy = y - yi
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    return lerp(lerp(at(xi, yi), at(xi + 1, yi), fx), lerp(at(xi, yi + 1), at(xi + 1, yi + 1), fx), fy)
  }
}

const leaf = (y, w, h, level) =>
  `<path fill="rgb(${level},${level},${level})" d="M500 ${y + h}
   C${500 - w * 0.6} ${y + h * 0.66} ${500 - w * 1.2} ${y + h * 0.05} ${500 - w * 0.84} ${y - h * 0.36}
   C${500 - w * 0.6} ${y - h * 0.66} ${500 - w * 0.14} ${y - h * 0.3} 500 ${y}
   C${500 + w * 0.14} ${y - h * 0.3} ${500 + w * 0.6} ${y - h * 0.66} ${500 + w * 0.84} ${y - h * 0.36}
   C${500 + w * 1.2} ${y + h * 0.05} ${500 + w * 0.6} ${y + h * 0.66} 500 ${y + h}Z"/>`

// Слои молока с тонкой полоской кофе между ними: каждый следующий меньше и выше.
let art = ''
const N = 7
for (let i = 0; i < N; i++) {
  const t = i / (N - 1)
  const y = 622 - t * 320
  const w = (i === 0 ? 300 : 345) * (1 - t * 0.5)
  const h = 250 - t * 118
  if (i > 0) art += leaf(y - 4, w + 19 - t * 4, h + 19, 8)
  art += leaf(y, w, h, 255)
}
art += leaf(250, 142, 160, 8) + leaf(250, 124, 142, 255)
art += '<path fill="#fff" d="M492 290Q494 600 499 884Q506 600 508 290Z"/>'
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 1000 1000"><rect width="1000" height="1000"/>${art}</svg>`
const m = await sharp(Buffer.from(svg)).blur(SIZE * 0.0032).extractChannel(0).raw().toBuffer()

const n1 = makeNoise(11), n2 = makeNoise(29), rnd = random(5)
const dark = [92, 42, 14], mid = [158, 88, 39], light = [192, 120, 64], milk = [250, 238, 218]
const out = Buffer.alloc(SIZE * SIZE * 3)
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const u = x / SIZE, v = y / SIZE
    const r = Math.hypot(u - 0.5, v - 0.5) * 2
    const wx = (n1(u * 5, v * 5) - 0.5) * 0.034 + (n2(u * 24, v * 24) - 0.5) * 0.007
    const wy = (n2(u * 5 + 9, v * 5) - 0.5) * 0.034 + (n1(u * 24, v * 24 + 5) - 0.5) * 0.007
    const sx = clamp(Math.round((u + wx) * SIZE), 0, SIZE - 1)
    const sy = clamp(Math.round((v + wy) * SIZE), 0, SIZE - 1)
    const k = smooth(m[sy * SIZE + sx] / 255 + (n2(u * 90, v * 90) - 0.5) * 0.2, 0.2, 0.86) * (0.95 - n1(u * 12, v * 12) * 0.1)
    // разводы крема закручены по кругу (координаты через sin/cos, чтобы не было шва)
    const a = Math.atan2(v - 0.5, u - 0.5) + r * 1.6
    const swirl = n1(r * 9 + 8 + Math.cos(a) * 1.6, r * 3 + 8 + Math.sin(a) * 1.6) * 0.65 + n2(u * 60, v * 60) * 0.35
    const edge = smooth(r, 0.66, 1)
    const grain = (rnd() - 0.5) * 8
    for (let ch = 0; ch < 3; ch++) {
      const crema = lerp(lerp(mid[ch], light[ch], swirl), dark[ch], edge * 0.85)
      out[(y * SIZE + x) * 3 + ch] = clamp(lerp(crema, milk[ch], k) + grain, 0, 255)
    }
  }
}
const info = await sharp(out, { raw: { width: SIZE, height: SIZE, channels: 3 } }).webp({ quality: 80 }).toFile('public/latte.webp')
console.log(`public/latte.webp — ${(info.size / 1024).toFixed(0)} КБ`)
