/**
 * Живой эффект темы: снег, лепестки, листья, сердца, конфетти, звёзды, блики.
 * Реалистичность даёт глубина: дальние частицы мелкие, тусклые и медленные, ближние — крупные, подробные и быстрые,
 * а самые близкие размыты, как не в фокусе. Сверху — порывы ветра и сдвиг при прокрутке страницы.
 * Каждая форма рисуется один раз в маленькую картинку, кадр — это только drawImage. Вкладка скрыта — ничего не рисуем.
 */
import type { Effect } from '@/lib/season'

type Ctx = CanvasRenderingContext2D
/** Рисует форму радиусом r вокруг точки (0, 0). */
type Draw = (c: Ctx, r: number, dpr: number) => void
type Layer = {
  /** Доля частиц в этом слое. */
  share: number
  /** Радиус, пикселей: от дальних к ближним. */
  size: [number, number]
  /** Скорость вниз, пикселей в секунду. Отрицательная — частица поднимается. */
  speed: [number, number]
  alpha: [number, number]
  /** Размах покачивания в стороны. */
  sway: number
  /** Вращение, радиан в секунду. */
  spin?: number
  /** Насколько частица «трепещет»: 1 — поворачивается ребром, как лепесток. */
  flutter?: number
  /** Насколько её сносит ветром. */
  wind?: number
  shapes: Draw[]
  /** Обратная сторона для конфетти: видна, когда бумажка перевернулась. */
  backs?: Draw[]
}
type Spec = { count: number; motion: 'fall' | 'swing' | 'rise' | 'twinkle'; gust: number; layers: Layer[] }

const TAU = Math.PI * 2
const rand = (a: number, b: number) => a + Math.random() * (b - a)
const mix = (range: [number, number], t: number) => range[0] + (range[1] - range[0]) * t

// ---------- формы ----------

/** Мягкая точка: яркая середина и ореол. Голубоватый ореол виден и на светлой странице. */
const softDot = (core: string, halo: string): Draw => (c, r) => {
  const g = c.createRadialGradient(0, 0, 0, 0, 0, r)
  g.addColorStop(0, core)
  g.addColorStop(0.38, core)
  g.addColorStop(0.7, halo)
  g.addColorStop(1, 'rgba(255, 255, 255, 0)')
  c.fillStyle = g
  c.beginPath()
  c.arc(0, 0, r, 0, TAU)
  c.fill()
}
/** Снежинка-кристалл: шесть лучей с веточками. Три рисунка, как в жизни — двух одинаковых нет. */
const crystal = (kind: 0 | 1 | 2): Draw => (c, r, dpr) => {
  const twigs = kind === 0 ? [[0.42, 0.28], [0.7, 0.2]] : kind === 1 ? [[0.32, 0.2], [0.55, 0.3], [0.8, 0.15]] : [[0.66, 0.28]]
  c.strokeStyle = '#fff'
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.lineWidth = Math.max(0.9, r * (kind === 2 ? 0.12 : 0.095))
  c.shadowColor = 'rgba(56, 122, 184, 0.85)'
  c.shadowBlur = r * 0.3 * dpr
  for (let i = 0; i < 6; i++) {
    c.save()
    c.rotate((i * Math.PI) / 3)
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(0, -r)
    for (const [at, len] of twigs) {
      c.moveTo(0, -r * at)
      c.lineTo(r * len * 0.87, -r * at - r * len * 0.5)
      c.moveTo(0, -r * at)
      c.lineTo(-r * len * 0.87, -r * at - r * len * 0.5)
    }
    if (kind === 2) {
      c.moveTo(0, -r * 0.38)
      c.lineTo(r * 0.329, -r * 0.19)
    }
    c.stroke()
    c.restore()
  }
}
/** Лепесток сакуры: выемка на конце, от розового основания к светлому краю, складка посередине. */
const petal = (from: string, to: string): Draw => (c, r, dpr) => {
  const g = c.createLinearGradient(0, r, 0, -r)
  g.addColorStop(0, from)
  g.addColorStop(1, to)
  c.shadowColor = 'rgba(170, 60, 105, 0.38)'
  c.shadowBlur = r * 0.22 * dpr
  c.fillStyle = g
  c.beginPath()
  c.moveTo(0, r)
  c.bezierCurveTo(r * 0.95, r * 0.35, r * 0.85, -r * 0.75, r * 0.22, -r * 0.95)
  c.quadraticCurveTo(r * 0.08, -r * 0.8, 0, -r * 0.7)
  c.quadraticCurveTo(-r * 0.08, -r * 0.8, -r * 0.22, -r * 0.95)
  c.bezierCurveTo(-r * 0.85, -r * 0.75, -r * 0.95, r * 0.35, 0, r)
  c.fill()
  c.shadowColor = 'transparent'
  c.strokeStyle = 'rgba(255, 255, 255, 0.55)'
  c.lineWidth = Math.max(0.6, r * 0.06)
  c.beginPath()
  c.moveTo(0, r * 0.8)
  c.quadraticCurveTo(r * 0.07, 0, 0, -r * 0.58)
  c.stroke()
}
const veins = (c: Ctx, r: number, lines: number[][]) => {
  c.shadowColor = 'transparent'
  c.strokeStyle = 'rgba(70, 30, 8, 0.42)'
  c.lineWidth = Math.max(0.7, r * 0.06)
  c.lineCap = 'round'
  c.beginPath()
  for (const [x1, y1, x2, y2] of lines) {
    c.moveTo(x1 * r, y1 * r)
    c.lineTo(x2 * r, y2 * r)
  }
  c.stroke()
}
const leafFill = (c: Ctx, r: number, dpr: number, a: string, b: string) => {
  const g = c.createLinearGradient(-r * 0.7, -r, r * 0.7, r)
  g.addColorStop(0, a)
  g.addColorStop(1, b)
  c.shadowColor = 'rgba(80, 35, 10, 0.4)'
  c.shadowBlur = r * 0.2 * dpr
  c.fillStyle = g
}
/** Простой лист с прожилками. */
const leaf = (a: string, b: string): Draw => (c, r, dpr) => {
  leafFill(c, r, dpr, a, b)
  c.beginPath()
  c.moveTo(0, -r)
  c.bezierCurveTo(r * 0.85, -r * 0.45, r * 0.7, r * 0.5, 0, r * 0.76)
  c.bezierCurveTo(-r * 0.7, r * 0.5, -r * 0.85, -r * 0.45, 0, -r)
  c.fill()
  veins(c, r, [[0, -0.8, 0, 1], [0, -0.4, 0.36, -0.62], [0, -0.4, -0.36, -0.62], [0, -0.08, 0.42, -0.3], [0, -0.08, -0.42, -0.3], [0, 0.24, 0.34, 0.04], [0, 0.24, -0.34, 0.04]])
}
const MAPLE = [[0.16, -0.6], [0.42, -0.74], [0.38, -0.36], [0.8, -0.48], [0.64, -0.16], [0.98, -0.02], [0.62, 0.16], [0.7, 0.42], [0.26, 0.32], [0.06, 0.5], [0.05, 0.98]]
/** Кленовый лист. */
const maple = (a: string, b: string): Draw => (c, r, dpr) => {
  leafFill(c, r, dpr, a, b)
  c.beginPath()
  c.moveTo(0, -r)
  for (const [x, y] of MAPLE) c.lineTo(x * r, y * r)
  for (const [x, y] of [...MAPLE].reverse()) c.lineTo(-x * r, y * r)
  c.closePath()
  c.fill()
  veins(c, r, [[0, 0.5, 0, -0.85], [0, 0.3, 0.68, -0.4], [0, 0.3, -0.68, -0.4], [0, 0.3, 0.82, 0], [0, 0.3, -0.82, 0]])
}
/** Сердце с объёмом: свет слева сверху и блик. */
const heart = (light: string, deep: string): Draw => (c, r, dpr) => {
  const g = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.05, 0, 0, r * 1.15)
  g.addColorStop(0, light)
  g.addColorStop(1, deep)
  c.shadowColor = 'rgba(160, 20, 70, 0.32)'
  c.shadowBlur = r * 0.25 * dpr
  c.fillStyle = g
  c.beginPath()
  c.moveTo(0, r * 0.85)
  c.bezierCurveTo(-r * 1.35, -r * 0.05, -r * 0.55, -r * 1.1, 0, -r * 0.32)
  c.bezierCurveTo(r * 0.55, -r * 1.1, r * 1.35, -r * 0.05, 0, r * 0.85)
  c.fill()
  c.shadowColor = 'transparent'
  c.fillStyle = 'rgba(255, 255, 255, 0.5)'
  c.beginPath()
  c.ellipse(-r * 0.36, -r * 0.4, r * 0.17, r * 0.09, -0.6, 0, TAU)
  c.fill()
}
/** Бумажка конфетти: полоска или кружок, со светом сверху. */
const paper = (top: string, bottom: string, round = false): Draw => (c, r, dpr) => {
  const g = c.createLinearGradient(0, -r, 0, r)
  g.addColorStop(0, top)
  g.addColorStop(1, bottom)
  c.shadowColor = 'rgba(0, 30, 60, 0.28)'
  c.shadowBlur = r * 0.2 * dpr
  c.fillStyle = g
  c.beginPath()
  if (round) c.arc(0, 0, r * 0.72, 0, TAU)
  else c.roundRect(-r * 0.5, -r * 0.95, r, r * 1.9, r * 0.12)
  c.fill()
}
/** Искра: мягкое свечение и четырёхконечная звезда с короткими косыми лучами. */
const sparkle = (rgb: string): Draw => (c, r) => {
  const g = c.createRadialGradient(0, 0, 0, 0, 0, r)
  g.addColorStop(0, `rgba(${rgb}, 0.55)`)
  g.addColorStop(0.35, `rgba(${rgb}, 0.2)`)
  g.addColorStop(1, `rgba(${rgb}, 0)`)
  c.fillStyle = g
  c.beginPath()
  c.arc(0, 0, r, 0, TAU)
  c.fill()
  c.fillStyle = '#fffdf0'
  c.beginPath()
  for (let i = 0; i < 16; i++) {
    const long = i % 4 === 0
    const len = i % 2 ? r * 0.09 : long ? r * 0.95 : r * 0.34
    const a = (i * Math.PI) / 8
    c.lineTo(Math.sin(a) * len, -Math.cos(a) * len)
  }
  c.closePath()
  c.fill()
}
/** Блик-боке: полупрозрачный диск с более ярким краем, как размытый огонёк в объективе. */
const bokeh = (rgb: string): Draw => (c, r) => {
  const g = c.createRadialGradient(0, 0, 0, 0, 0, r)
  g.addColorStop(0, `rgba(${rgb}, 0.14)`)
  g.addColorStop(0.78, `rgba(${rgb}, 0.2)`)
  g.addColorStop(0.92, `rgba(${rgb}, 0.42)`)
  g.addColorStop(1, `rgba(${rgb}, 0)`)
  c.fillStyle = g
  c.beginPath()
  c.arc(0, 0, r, 0, TAU)
  c.fill()
}

// ---------- эффекты ----------

const SNOW_DOT = softDot('#ffffff', 'rgba(170, 210, 240, 0.82)')
const CONFETTI: Array<[string, string, string]> = [['#3cc4f0', '#1a9fd0', '#0f6f9a'], ['#4fd27c', '#2fb860', '#1c7f40'], ['#ffe08a', '#ffc94a', '#c9952a'], ['#ff8a8a', '#ff6262', '#c23c3c'], ['#ffffff', '#e8eef4', '#b4c2ce']]
const SPECS: Record<Effect, Spec> = {
  snow: {
    count: 200,
    motion: 'fall',
    gust: 26,
    layers: [
      { share: 0.45, size: [1.3, 2.6], speed: [16, 34], alpha: [0.5, 0.85], sway: 6, wind: 0.5, shapes: [SNOW_DOT] },
      { share: 0.3, size: [2.7, 4.6], speed: [34, 60], alpha: [0.7, 0.95], sway: 12, wind: 0.8, shapes: [SNOW_DOT] },
      { share: 0.2, size: [6.5, 12], speed: [44, 78], alpha: [0.82, 1], sway: 18, spin: 0.5, flutter: 0.3, wind: 1, shapes: [crystal(0), crystal(1), crystal(2)] },
      // Снежинки у самого «объектива»: большие, размытые, пролетают быстро.
      { share: 0.05, size: [13, 24], speed: [90, 140], alpha: [0.22, 0.42], sway: 22, wind: 1.4, shapes: [softDot('rgba(255, 255, 255, 0.9)', 'rgba(190, 220, 244, 0.5)')] },
    ],
  },
  petals: {
    count: 62,
    motion: 'fall',
    gust: 34,
    layers: [
      { share: 0.45, size: [3, 5], speed: [24, 40], alpha: [0.6, 0.85], sway: 22, spin: 0.8, flutter: 0.9, wind: 0.7, shapes: [petal('#ff9dbb', '#ffe6ee'), petal('#ffb3c9', '#fff1f5')] },
      { share: 0.55, size: [6, 11], speed: [36, 64], alpha: [0.85, 1], sway: 34, spin: 1.2, flutter: 0.9, wind: 1, shapes: [petal('#ff8fb1', '#ffe3ec'), petal('#ffa8c4', '#fff0f4'), petal('#f77fa6', '#ffd6e2'), petal('#ffc2d6', '#ffffff')] },
    ],
  },
  leaves: {
    count: 44,
    motion: 'swing',
    gust: 30,
    layers: [
      { share: 0.4, size: [5, 8], speed: [28, 46], alpha: [0.7, 0.9], sway: 40, flutter: 0.45, wind: 0.6, shapes: [leaf('#f2b23d', '#d9822b'), maple('#e8872f', '#c8482a')] },
      { share: 0.6, size: [9, 16], speed: [40, 68], alpha: [0.9, 1], sway: 60, flutter: 0.45, wind: 1, shapes: [leaf('#f6c24a', '#e08a2c'), leaf('#d96a2c', '#9c3f1c'), maple('#f08a30', '#c8432a'), maple('#f2b23d', '#d2552a'), maple('#c9502a', '#8c3318')] },
    ],
  },
  hearts: {
    count: 38,
    motion: 'rise',
    gust: 0,
    layers: [
      { share: 0.45, size: [5, 8], speed: [-34, -18], alpha: [0.5, 0.8], sway: 14, shapes: [heart('#ffc2d1', '#ff7fa3')] },
      { share: 0.55, size: [9, 15], speed: [-52, -30], alpha: [0.7, 0.95], sway: 22, shapes: [heart('#ffb0c6', '#ff4f84'), heart('#ffd3de', '#ff86a8'), heart('#ff9ab5', '#e8346f')] },
    ],
  },
  confetti: {
    count: 84,
    motion: 'fall',
    gust: 18,
    layers: [
      { share: 0.45, size: [3, 5], speed: [44, 80], alpha: [0.75, 0.95], sway: 22, spin: 2, flutter: 1, wind: 0.7, shapes: CONFETTI.map(([a, b]) => paper(a, b)), backs: CONFETTI.map(([, b, d]) => paper(b, d)) },
      { share: 0.55, size: [5, 8], speed: [70, 125], alpha: [0.9, 1], sway: 32, spin: 2.8, flutter: 1, wind: 1, shapes: CONFETTI.flatMap(([a, b]) => [paper(a, b), paper(a, b, true)]), backs: CONFETTI.flatMap(([, b, d]) => [paper(b, d), paper(b, d, true)]) },
    ],
  },
  stars: {
    count: 76,
    motion: 'twinkle',
    gust: 0,
    layers: [
      { share: 0.55, size: [1.6, 3.2], speed: [0, 0], alpha: [0.35, 1], sway: 0, shapes: [softDot('#fff8dc', 'rgba(255, 214, 120, 0.7)')] },
      { share: 0.45, size: [7, 16], speed: [0, 0], alpha: [0.3, 1], sway: 0, shapes: [sparkle('255, 217, 138'), sparkle('255, 240, 190'), sparkle('240, 184, 74')] },
    ],
  },
  glints: {
    count: 34,
    motion: 'rise',
    gust: 0,
    layers: [
      { share: 0.62, size: [10, 30], speed: [-18, -6], alpha: [0.4, 0.85], sway: 12, shapes: [bokeh('255, 214, 120'), bokeh('255, 244, 200'), bokeh('255, 186, 90')] },
      { share: 0.38, size: [1.2, 2.6], speed: [-28, -10], alpha: [0.45, 0.95], sway: 18, shapes: [softDot('#fffbe6', 'rgba(255, 214, 120, 0.75)')] },
    ],
  },
}

/** Запускает эффект на холсте. Возвращает функцию остановки. */
export function runFx(canvas: HTMLCanvasElement, effect: Effect, box?: { zoom: number }) {
  const spec = SPECS[effect]
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}
  const phone = matchMedia('(max-width: 860px)').matches
  const dpr = Math.min(devicePixelRatio || 1, phone ? 1.5 : 2)
  const EDGE = 34
  // В панели эффект идёт в маленьком окне предпросмотра: размер берём у холста, а частицы уменьшаем.
  const zoom = box?.zoom ?? 1
  // Плотность холста. Эффект мягкий, поэтому холст рисуется не в полную чёткость экрана: на большом мониторе
  // с двойной плотностью это в 2–3 раза меньше точек на каждый кадр, а на глаз разницы нет.
  // quality: 0 — как задумано; 1 — холст ещё проще; 2 — к тому же через кадр и меньше частиц (слабый компьютер).
  let quality = 0
  const density = () => Math.min(dpr, quality || innerWidth * innerHeight > 1_400_000 ? 1 : 1.25)
  let k = density() * zoom
  const place = (e: PointerEvent) => {
    if (!box) return { x: e.clientX, y: e.clientY, inside: true }
    const r = canvas.getBoundingClientRect()
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom, inside: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom }
  }
  let w = 0
  let h = 0

  // Каждая форма — картинка с запасом по краям под тень и свечение.
  const tile = (draw: Draw, r: number) => {
    const box = Math.ceil(r * 2.7)
    const el = document.createElement('canvas')
    el.width = el.height = Math.ceil(box * dpr)
    const c = el.getContext('2d')!
    c.translate(el.width / 2, el.height / 2)
    c.scale(dpr, dpr)
    draw(c, r, dpr)
    return { el, box }
  }
  const layers = spec.layers.map((layer) => ({
    ...layer,
    fronts: layer.shapes.map((draw) => tile(draw, layer.size[1])),
    rears: layer.backs?.map((draw) => tile(draw, layer.size[1])),
  }))

  const make = () => {
    // Слой выбираем по долям; внутри слоя размер, скорость и яркость растут вместе — так получается глубина.
    let pick = Math.random()
    let index = 0
    while (index < layers.length - 1 && pick > layers[index].share) pick -= layers[index++].share
    const layer = layers[index]
    const near = Math.random()
    const shape = Math.floor(Math.random() * layer.fronts.length)
    const x = rand(-EDGE, w + EDGE)
    const y = spec.motion === 'twinkle' ? rand(0, h * 0.8) : rand(-EDGE, h + EDGE)
    return {
      layer,
      shape,
      x,
      y,
      // Звезда после толчка возвращается на своё место.
      hx: x,
      hy: y,
      depth: (index + near) / layers.length,
      scale: mix(layer.size, near) / layer.size[1],
      speed: mix(layer.speed, near),
      alpha: mix(layer.alpha, near),
      phase: rand(0, TAU),
      pace: rand(0.5, 1.3),
      angle: rand(0, TAU),
      tilt: rand(-0.5, 0.5),
      spin: (layer.spin ?? 0) * rand(0.4, 1) * (Math.random() < 0.5 ? -1 : 1),
      // Толчок от курсора или пальца: добавка к скорости, которая быстро гаснет.
      vx: 0,
      vy: 0,
      // Всплеск от нажатия живёт недолго; у обычных частиц срока нет.
      life: 0,
      age: 0,
    }
  }
  let parts: ReturnType<typeof make>[] = []
  let bursts: ReturnType<typeof make>[] = []

  // Гость ведёт курсором или пальцем — частицы рядом разлетаются, как от движения руки.
  const REACH = phone ? 96 : 132
  const hand = { x: -9999, y: -9999, vx: 0, vy: 0, at: 0 }
  const move = (e: PointerEvent) => {
    const now = performance.now()
    const dt = Math.max(8, now - hand.at)
    const at = place(e)
    if (dt < 120) {
      hand.vx = hand.vx * 0.6 + (((at.x - hand.x) / dt) * 1000) * 0.4
      hand.vy = hand.vy * 0.6 + (((at.y - hand.y) / dt) * 1000) * 0.4
    } else hand.vx = hand.vy = 0
    hand.x = at.x
    hand.y = at.y
    hand.at = now
  }
  // Нажатие даёт маленький всплеск тех же снежинок или лепестков.
  const tap = (e: PointerEvent) => {
    if ((e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable]')) return
    const at = place(e)
    if (!at.inside) return
    const layer = layers[layers.length > 1 ? layers.length - 2 : 0]
    const n = phone ? 6 : 10
    for (let i = 0; i < n; i++) {
      const p = make()
      const dir = (i / n) * TAU + rand(-0.3, 0.3)
      const force = rand(70, 190)
      p.layer = layer
      p.shape = Math.floor(Math.random() * layer.fronts.length)
      p.scale = rand(0.55, 1)
      p.alpha = 1
      p.x = at.x
      p.y = at.y
      p.vx = Math.cos(dir) * force
      p.vy = Math.sin(dir) * force - 60
      p.life = rand(0.8, 1.3)
      bursts.push(p)
    }
    if (bursts.length > 60) bursts = bursts.slice(-60)
  }

  const resize = () => {
    w = box ? canvas.clientWidth / zoom : innerWidth
    h = box ? canvas.clientHeight / zoom : innerHeight
    k = density() * zoom
    canvas.width = Math.round(w * k)
    canvas.height = Math.round(h * k)
    // Частиц столько, сколько нужно на эту площадь: на телефоне меньше, на большом мониторе больше.
    const want = Math.round(spec.count * (box ? Math.min(1, Math.max(0.16, ((w * h) / (1440 * 900)) * 1.5)) : Math.min(1.4, Math.max(0.42, (w * h) / (1440 * 900)))))
    parts = Array.from({ length: Math.round(want * (quality > 1 ? 0.6 : 1)) }, make)
  }
  resize()

  let frame = 0
  let last = 0
  let drawn = 0
  let scrolled = scrollY
  let seen = 0
  let slow = 0
  let eased = 0
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw)
    // Следим за скоростью. Кадры больше секунды идут медленнее ~40 в секунду — упрощаем эффект,
    // чтобы сайт не тормозил из-за снега. Паузы (вкладка была скрыта) не считаем.
    const gap = now - seen
    seen = now
    if (gap < 250) {
      slow = gap > 24 ? slow + gap : Math.max(0, slow - gap * 0.5)
      if (slow > 1200 && quality < 2 && now - eased > 3000) {
        quality++
        slow = 0
        eased = now
        resize()
      }
    }
    // Рисуем не чаще ~30 раз в секунду на любом устройстве: частицы летят медленно, глаз разницы не видит,
    // а экран перерисовывается вдвое реже — это половина всей нагрузки от эффекта.
    // Считаем по времени, а не «через кадр»: если устройство само режет кадры (режим экономии), вдвое реже не станет.
    if (now - drawn < 28) return
    drawn = now
    const dt = Math.min(0.06, (now - last) / 1000 || 0.016)
    last = now
    const t = now / 1000
    // Ветер: ровный снос и порывы, которые то усиливаются, то стихают.
    const wind = spec.gust * (0.35 + Math.sin(t * 0.17) * 0.6 + Math.sin(t * 0.41 + 2) * 0.3)
    // Страницу прокрутили — ближние частицы сдвигаются сильнее дальних, как настоящие перед глазами.
    let shift = box ? 0 : scrollY - scrolled
    scrolled = scrollY
    if (Math.abs(shift) > 400) shift = 0
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    // Рука остановилась — толкать больше нечем.
    const live = now - hand.at < 140
    const hvx = live ? Math.max(-900, Math.min(900, hand.vx)) : 0
    const hvy = live ? Math.max(-900, Math.min(900, hand.vy)) : 0
    const fade = Math.pow(0.04, dt)
    for (const p of parts) {
      const { layer } = p
      const beat = t * p.pace + p.phase
      let alpha = p.alpha
      let scale = p.scale
      let angle = p.angle
      if (live) {
        const dx = p.x - hand.x
        const dy = p.y - hand.y
        const far = dx * dx + dy * dy
        if (far < REACH * REACH) {
          const d = Math.sqrt(far) || 1
          // Ближние частицы легче и отлетают дальше; чем ближе к руке, тем сильнее толчок.
          const power = (1 - d / REACH) * (0.35 + p.depth * 0.65)
          p.vx += ((dx / d) * 260 + hvx * 0.55) * power * dt * 6
          p.vy += ((dy / d) * 260 + hvy * 0.55) * power * dt * 6
        }
      }
      if (p.vx || p.vy) {
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vx *= fade
        p.vy *= fade
        if (Math.abs(p.vx) + Math.abs(p.vy) < 0.5) p.vx = p.vy = 0
      }
      if (spec.motion === 'twinkle') {
        const glow = 0.5 + 0.5 * Math.sin(beat * 1.7)
        alpha = layer.alpha[0] + (p.alpha - layer.alpha[0]) * glow
        scale *= 0.8 + 0.2 * glow
        angle = p.tilt * 0.3
        p.x += (p.hx - p.x) * Math.min(1, dt * 1.6)
        p.y += (p.hy - p.y) * Math.min(1, dt * 1.6)
      } else {
        p.y -= shift * (0.06 + p.depth * 0.22)
        if (spec.motion === 'swing') {
          // Лист падает маятником: уходит в сторону, замирает и идёт обратно, наклоняясь по ходу.
          p.x += (Math.cos(beat) * layer.sway + wind * (layer.wind ?? 0)) * dt
          p.y += p.speed * (0.65 + 0.35 * Math.abs(Math.sin(beat))) * dt
          angle = p.tilt + Math.sin(beat) * 0.95
        } else {
          p.x += (Math.sin(beat) * layer.sway + wind * (layer.wind ?? 0)) * dt
          p.y += p.speed * dt
          p.angle = angle += p.spin * dt
        }
        if (spec.motion === 'rise') {
          // Появляется снизу и тает к верху экрана.
          alpha *= Math.min(1, Math.max(0, (h - p.y) / (h * 0.14))) * Math.min(1, Math.max(0, p.y / (h * 0.5)))
          scale *= 1 + 0.05 * Math.sin(beat * 3)
        }
        if (p.y > h + EDGE || p.y < -EDGE) {
          p.y = p.y < 0 ? h + EDGE : -EDGE
          p.x = rand(0, w)
        }
        if (p.x > w + EDGE) p.x = -EDGE
        else if (p.x < -EDGE) p.x = w + EDGE
      }
      if (alpha < 0.02) continue
      const turn = layer.flutter ? Math.cos(beat * 2.3) : 1
      const squeeze = layer.flutter ? 1 - layer.flutter * (1 - Math.abs(turn)) : 1
      const sprite = (turn < 0 && layer.rears ? layer.rears : layer.fronts)[p.shape]
      const cos = Math.cos(angle) * scale * k
      const sin = Math.sin(angle) * scale * k
      ctx.globalAlpha = alpha
      ctx.setTransform(cos * squeeze, sin * squeeze, -sin, cos, p.x * k, p.y * k)
      ctx.drawImage(sprite.el, -sprite.box / 2, -sprite.box / 2, sprite.box, sprite.box)
    }
    if (bursts.length) {
      for (const p of bursts) {
        p.age += dt
        p.vy += 260 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vx *= Math.pow(0.3, dt)
        p.angle += 3 * dt
        const left = 1 - p.age / p.life
        if (left <= 0) continue
        const sprite = p.layer.fronts[p.shape]
        const size = p.scale * (0.6 + 0.4 * left) * k
        ctx.globalAlpha = Math.min(1, left * 1.6)
        ctx.setTransform(Math.cos(p.angle) * size, Math.sin(p.angle) * size, -Math.sin(p.angle) * size, Math.cos(p.angle) * size, p.x * k, p.y * k)
        ctx.drawImage(sprite.el, -sprite.box / 2, -sprite.box / 2, sprite.box, sprite.box)
      }
      bursts = bursts.filter((p) => p.age < p.life)
    }
  }
  const start = () => {
    cancelAnimationFrame(frame)
    scrolled = scrollY
    if (!document.hidden) frame = requestAnimationFrame(draw)
  }
  start()
  const watch = box && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
  watch?.observe(canvas)
  addEventListener('resize', resize)
  addEventListener('pointermove', move, { passive: true })
  addEventListener('pointerdown', tap, { passive: true })
  document.addEventListener('visibilitychange', start)
  return () => {
    cancelAnimationFrame(frame)
    removeEventListener('resize', resize)
    watch?.disconnect()
    removeEventListener('pointermove', move)
    removeEventListener('pointerdown', tap)
    document.removeEventListener('visibilitychange', start)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
  }
}
