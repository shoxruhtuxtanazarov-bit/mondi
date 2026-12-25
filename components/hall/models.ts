/**
 * Мебель и отделка зала: из чего собран каждый предмет. Здесь нет ни камеры, ни анимации — только формы, цвета и рисованные текстуры.
 * Метр сцены — метр зала. У предмета X — его длина, Z — глубина, Y — вверх; «лицо» предмета смотрит в +Z.
 */
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry, Color, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PlaneGeometry, EqualStencilFunc, RepeatWrapping, RingGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TubeGeometry, Vector3,
  type Material, type Texture,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { chairs, colorOf, isRound, styleOf, type Floor, type PlanItem } from '@/lib/plan'

export const M = 0.01
export const WALL_H = 1.2
export const WALL_T = 0.14

/** seated — за столом сидят гости, soon — на ближайшее время есть бронь (план зала в панели). */
export type TableLook = 'free' | 'busy' | 'selected' | 'pale' | 'seated' | 'soon'
export type Handle = 'size' | 'rotate'

/* ---------- рисованные текстуры ---------- */

function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

/** Одинаковый «случай» при каждом запуске: рисунок не меняется от перерисовки. */
function dice(seed: number) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) / 2147483647)
}

/** Светлее (amount > 0) или темнее (amount < 0). */
export function tint(hex: string, amount: number) {
  const c = new Color(hex)
  c.lerp(new Color(amount > 0 ? '#ffffff' : '#000000'), Math.abs(amount))
  return `#${c.getHexString()}`
}

/** Сколько метров пола занимает один повтор рисунка. */
export const FLOOR_SIZE: Record<Floor, number> = { wood: 1.2, parquet: 1.2, tile: 1.2, checker: 1.2, stone: 2, concrete: 3, carpet: 1, grass: 1.6 }
export const FLOOR_ROUGH: Record<Floor, number> = { wood: 0.55, parquet: 0.45, tile: 0.3, checker: 0.25, stone: 0.85, concrete: 0.8, carpet: 1, grass: 1 }

export function floorTexture(kind: Floor) {
  const rnd = dice(7)
  const speckle = (c: CanvasRenderingContext2D, n: number, light: string, dark: string, max: number) => {
    for (let i = 0; i < n; i++) {
      c.fillStyle = (rnd() > 0.5 ? light : dark).replace('A', (rnd() * 0.16).toFixed(3))
      const size = 1 + rnd() * max
      c.fillRect(rnd() * 512, rnd() * 512, size, size)
    }
  }
  const texture = paint(512, 512, (c) => {
    if (kind === 'wood') {
      const tones = ['#c99a66', '#c08f5b', '#d0a372', '#b98652', '#c69563']
      for (let row = 0; row < 6; row++) {
        const shift = row % 2 ? 256 : 0
        for (let i = -1; i < 2; i++) {
          c.fillStyle = tones[Math.floor(rnd() * tones.length)]
          c.fillRect(shift + i * 512, (row * 512) / 6, 512, 512 / 6)
          c.fillStyle = 'rgba(70,40,15,.35)'
          c.fillRect(shift + i * 512, (row * 512) / 6, 2, 512 / 6)
        }
        c.fillStyle = 'rgba(70,40,15,.3)'
        c.fillRect(0, (row * 512) / 6, 512, 2)
      }
      for (let i = 0; i < 260; i++) {
        c.fillStyle = `rgba(80,45,15,${0.03 + rnd() * 0.05})`
        c.fillRect(rnd() * 512, rnd() * 512, 30 + rnd() * 90, 1)
      }
    } else if (kind === 'parquet') {
      // «Ёлочка»: дощечки под прямым углом друг к другу.
      const tones = ['#c2905a', '#c89861', '#bd8a54', '#cc9d67', '#c49460']
      c.fillStyle = '#9a6c40'
      c.fillRect(0, 0, 512, 512)
      const step = 64
      for (let y = -1; y < 9; y++) {
        for (let x = -1; x < 9; x++) {
          const across = (x + y) % 2 === 0
          c.fillStyle = tones[Math.floor(rnd() * tones.length)]
          if (across) c.fillRect(x * step + 1, y * step + 1, step * 2 - 2, step - 2)
          else c.fillRect(x * step + 1, y * step + 1, step - 2, step * 2 - 2)
        }
      }
    } else if (kind === 'tile' || kind === 'checker') {
      for (let x = 0; x < 2; x++) {
        for (let y = 0; y < 2; y++) {
          const v = 232 + Math.floor(rnd() * 10)
          c.fillStyle = kind === 'checker' && (x + y) % 2 ? '#39464b' : `rgb(${v},${v - 6},${v - 16})`
          c.fillRect(x * 256, y * 256, 256, 256)
        }
      }
      c.fillStyle = kind === 'checker' ? '#8f979a' : '#c9c0b2'
      for (const p of [0, 256]) {
        c.fillRect(p - 2, 0, 4, 512)
        c.fillRect(0, p - 2, 512, 4)
      }
      c.fillRect(510, 0, 2, 512)
      c.fillRect(0, 510, 512, 2)
    } else if (kind === 'grass') {
      c.fillStyle = '#6fa84f'
      c.fillRect(0, 0, 512, 512)
      for (let i = 0; i < 9000; i++) {
        c.fillStyle = rnd() > 0.5 ? `rgba(190,230,120,${rnd() * 0.3})` : `rgba(25,80,30,${rnd() * 0.3})`
        c.fillRect(rnd() * 512, rnd() * 512, 1.5, 3 + rnd() * 5)
      }
    } else {
      c.fillStyle = kind === 'stone' ? '#b9bfc0' : kind === 'concrete' ? '#a9adad' : '#3f8d9f'
      c.fillRect(0, 0, 512, 512)
      if (kind === 'carpet') speckle(c, 5200, 'rgba(255,255,255,A)', 'rgba(0,40,55,A)', 2)
      else speckle(c, kind === 'stone' ? 5200 : 2600, 'rgba(255,255,255,A)', 'rgba(40,50,55,A)', kind === 'stone' ? 3 : 6)
    }
  })
  texture.wrapS = texture.wrapT = RepeatWrapping
  return texture
}

function rugTexture(style: string, color: string) {
  const dark = tint(color, -0.28)
  const cream = '#f3d9a8'
  return paint(256, 256, (c) => {
    c.fillStyle = color
    c.fillRect(0, 0, 256, 256)
    if (style === 'stripes') {
      for (let i = 0; i < 8; i++) {
        c.fillStyle = i % 2 ? cream : dark
        c.fillRect(0, 16 + i * 30, 256, i % 2 ? 6 : 14)
      }
      return
    }
    c.strokeStyle = cream
    c.lineWidth = 6
    if (style === 'round') {
      c.beginPath()
      c.arc(128, 128, 112, 0, 7)
      c.stroke()
      c.lineWidth = 2
      c.beginPath()
      c.arc(128, 128, 96, 0, 7)
      c.stroke()
      c.fillStyle = dark
      c.beginPath()
      c.arc(128, 128, 60, 0, 7)
      c.fill()
      return
    }
    c.strokeRect(14, 14, 228, 228)
    if (style === 'plain') return
    c.lineWidth = 2
    c.strokeRect(28, 28, 200, 200)
    c.fillStyle = dark
    c.fillRect(40, 40, 176, 176)
    c.fillStyle = cream
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        c.save()
        c.translate(62 + i * 44, 62 + j * 44)
        c.rotate(Math.PI / 4)
        c.fillRect(-7, -7, 14, 14)
        c.restore()
      }
    }
  })
}

function marbleTexture() {
  const rnd = dice(11)
  return paint(256, 256, (c) => {
    c.fillStyle = '#f2efe9'
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 14; i++) {
      c.strokeStyle = `rgba(110,115,125,${0.12 + rnd() * 0.25})`
      c.lineWidth = 0.6 + rnd() * 1.6
      c.beginPath()
      let x = rnd() * 256
      let y = rnd() * 256
      c.moveTo(x, y)
      for (let k = 0; k < 6; k++) {
        x += (rnd() - 0.3) * 70
        y += (rnd() - 0.5) * 60
        c.lineTo(x, y)
      }
      c.stroke()
    }
  })
}

function brickTexture() {
  const rnd = dice(5)
  const texture = paint(256, 256, (c) => {
    c.fillStyle = '#d8cbbb'
    c.fillRect(0, 0, 256, 256)
    for (let row = 0; row < 8; row++) {
      for (let i = -1; i < 4; i++) {
        const v = rnd()
        c.fillStyle = `rgb(${170 + v * 30},${84 + v * 26},${62 + v * 20})`
        c.fillRect(i * 64 + (row % 2 ? 32 : 0) + 2, row * 32 + 2, 60, 28)
      }
    }
  })
  texture.wrapS = texture.wrapT = RepeatWrapping
  return texture
}

function screenTexture() {
  return paint(128, 72, (c) => {
    const sky = c.createLinearGradient(0, 0, 128, 72)
    sky.addColorStop(0, '#0aa7cb')
    sky.addColorStop(0.55, '#3f6fb5')
    sky.addColorStop(1, '#ef7d1a')
    c.fillStyle = sky
    c.fillRect(0, 0, 128, 72)
    c.fillStyle = 'rgba(255,255,255,.85)'
    c.beginPath()
    c.arc(92, 24, 10, 0, 7)
    c.fill()
    c.fillStyle = 'rgba(6,48,61,.75)'
    c.beginPath()
    c.moveTo(0, 72)
    c.lineTo(34, 34)
    c.lineTo(60, 58)
    c.lineTo(84, 40)
    c.lineTo(128, 72)
    c.fill()
  })
}

/** Мягкое круглое пятно: свет лампы на полу и тень под залом. */
function spotTexture(inner: string, outer: string) {
  return paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 2, 64, 64, 64)
    g.addColorStop(0, inner)
    g.addColorStop(1, outer)
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
}

const BADGE: Record<TableLook, [string, string]> = { free: ['#007a97', '#ffffff'], busy: ['#8b9aa0', '#ffffff'], selected: ['#ef7d1a', '#ffffff'], pale: ['#d5e1e5', '#607f8a'], seated: ['#c0392b', '#ffffff'], soon: ['#e0a100', '#3a2a00'] }

/** Значок с номером стола: всегда повёрнут к зрителю. Возвращает и отношение сторон. */
function badgeTexture(text: string, look: TableLook): [Texture, number] {
  const long = text.length > 3
  const w = long ? Math.min(512, 60 + text.length * 34) : 128
  const texture = paint(w, 128, (c) => {
    const [bg, fg] = BADGE[look]
    c.fillStyle = '#ffffff'
    c.beginPath()
    c.roundRect(4, 4, w - 8, 120, 60)
    c.fill()
    c.fillStyle = bg
    c.beginPath()
    c.roundRect(12, 12, w - 24, 104, 52)
    c.fill()
    c.fillStyle = fg
    c.font = `700 ${text.length > 2 ? 54 : 64}px system-ui, -apple-system, "Segoe UI", sans-serif`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(text, w / 2, 68)
  })
  return [texture, w / 128]
}

function zoneTexture(text: string): [Texture, number] {
  const w = Math.min(1024, 48 + text.length * 30)
  const texture = paint(w, 96, (c) => {
    c.fillStyle = 'rgba(6,48,61,.78)'
    c.beginPath()
    c.roundRect(2, 8, w - 4, 80, 40)
    c.fill()
    c.fillStyle = '#ffffff'
    c.font = '600 44px system-ui, -apple-system, "Segoe UI", sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(text, w / 2, 50)
  })
  return [texture, w / 96]
}

function handleTexture(kind: Handle) {
  return paint(96, 96, (c) => {
    c.fillStyle = '#ffffff'
    c.beginPath()
    c.arc(48, 48, 44, 0, 7)
    c.fill()
    c.fillStyle = kind === 'size' ? '#007a97' : '#ef7d1a'
    c.beginPath()
    c.arc(48, 48, 36, 0, 7)
    c.fill()
    c.strokeStyle = c.fillStyle = '#ffffff'
    c.lineWidth = 7
    c.lineCap = 'round'
    if (kind === 'size') {
      c.beginPath()
      c.moveTo(30, 30)
      c.lineTo(66, 66)
      c.stroke()
      for (const [x, y, s] of [[30, 30, 1], [66, 66, -1]]) {
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(x + 18 * s, y)
        c.moveTo(x, y)
        c.lineTo(x, y + 18 * s)
        c.stroke()
      }
    } else {
      c.beginPath()
      c.arc(48, 48, 19, -0.3, 4.4)
      c.stroke()
      c.beginPath()
      c.moveTo(70, 30)
      c.lineTo(70, 50)
      c.lineTo(51, 44)
      c.closePath()
      c.fill()
    }
  })
}

/* ---------- материалы ---------- */

type SolidExtra = Partial<{ flatShading: boolean; emissive: string; emissiveIntensity: number; metalness: number; vertexColors: boolean }>

/** Материалы и текстуры общие на всю сцену и живут до её закрытия. */
export function createMaterials() {
  const cache = new Map<string, Material>()
  const textures = new Map<string, Texture>()
  const owned = new Set<Material | Texture>()
  // Что светится и что освещает пол: яркость зависит от времени суток.
  const glows: Array<{ m: MeshStandardMaterial; day: number; night: number }> = []
  const pools: Array<{ m: MeshBasicMaterial; day: number; night: number }> = []
  const get = <T extends Material>(id: string, make: () => T) => {
    if (!cache.has(id)) {
      cache.set(id, make())
      owned.add(cache.get(id)!)
    }
    return cache.get(id) as T
  }
  const tex = (key: string, make: () => Texture) => {
    if (!textures.has(key)) {
      textures.set(key, make())
      owned.add(textures.get(key)!)
    }
    return textures.get(key)!
  }
  const api = {
    tex,
    solid: (color: string, roughness = 0.7, extra: SolidExtra = {}) => get(`${color}|${roughness}|${JSON.stringify(extra)}`, () => new MeshStandardMaterial({ color, roughness, ...extra })),
    flat: (color: string, opacity = 1) => get(`flat|${color}|${opacity}`, () => new MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 })),
    glass: (color = '#bfe3ee', opacity = 0.3) => get(`glass|${color}|${opacity}`, () => new MeshStandardMaterial({ color, roughness: 0.08, metalness: 0.1, transparent: true, opacity, depthWrite: false })),
    mapped: (key: string, make: () => Texture, roughness = 0.8) => get(`map|${key}`, () => new MeshStandardMaterial({ map: tex(key, make), roughness })),
    /** Светящаяся деталь: лампа, свеча, экран. day и night — сила свечения днём и вечером. */
    glow: (color: string, day: number, night: number, map?: Texture, base?: string) =>
      get(`glow|${color}|${day}|${night}|${map?.uuid ?? ''}|${base ?? ''}`, () => {
        const m = new MeshStandardMaterial({ color: map ? '#ffffff' : (base ?? tint(color, -0.25)), roughness: 0.5, emissive: map ? '#ffffff' : color, emissiveIntensity: day, map, emissiveMap: map })
        glows.push({ m, day, night })
        return m
      }),
    /** Пятно света на полу. */
    pool: (color: string, day: number, night: number) =>
      get(`pool|${color}|${day}|${night}`, () => {
        // Свет ложится только на пол зала (пол помечает свои точки), а не на пустоту вокруг макета.
        const m = new MeshBasicMaterial({ color, map: tex('spot-light', () => spotTexture('#ffffff', '#000000')), transparent: true, opacity: day, blending: AdditiveBlending, depthWrite: false, stencilWrite: true, stencilFunc: EqualStencilFunc, stencilRef: 1 })
        m.visible = day > 0.004
        pools.push({ m, day, night })
        return m
      }),
    /** night 0…1 — насколько вечер; flicker — дрожание огня свечей. */
    setNight(night: number, flicker = 1) {
      for (const { m, day, night: late } of glows) m.emissiveIntensity = (day + (late - day) * night) * (late > day ? 1 + (flicker - 1) * night : 1)
      for (const { m, day, night: late } of pools) {
        m.opacity = day + (late - day) * night
        m.visible = m.opacity > 0.004
      }
    },
    owns: (x: Material | Texture) => owned.has(x),
    dispose() {
      cache.forEach((m) => m.dispose())
      textures.forEach((t) => t.dispose())
    },
  }
  return api
}
export type Materials = ReturnType<typeof createMaterials>

/* ---------- сборка формы ---------- */

const T = new Object3D()
/** Ставит деталь на место: сдвиг, поворот вокруг вертикали (ry) и наклоны. */
function at<G extends BufferGeometry>(g: G, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0): G {
  T.position.set(x, y, z)
  T.rotation.set(rx, ry, rz, 'YXZ')
  T.updateMatrix()
  g.applyMatrix4(T.matrix)
  return g
}
const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d)
/** Коробка со скруглёнными рёбрами: на них появляется блик, и мебель перестаёт быть «картонной». */
const soft = (w: number, h: number, d: number, r = 0.03, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w * 0.49, h * 0.49, d * 0.49))
const cyl = (top: number, bottom: number, h: number, sides = 16) => new CylinderGeometry(top, bottom, h, sides)
const ball = (r: number, detail = 1) => new IcosahedronGeometry(r, detail)
const slab = (w: number, d: number) => at(new PlaneGeometry(w, d), 0, 0, 0, 0, -Math.PI / 2)
const disc = (r: number, seg = 40) => at(new CircleGeometry(r, seg), 0, 0, 0, 0, -Math.PI / 2)
const ringFlat = (inner: number, outer: number, seg = 48, start = 0, length = Math.PI * 2) => at(new RingGeometry(inner, outer, seg, 1, start, length), 0, 0, 0, 0, -Math.PI / 2)

/**
 * Собирает предмет из деталей. Детали одного материала сливаются в одну форму, поэтому стол с восемью стульями рисуется за несколько вызовов, а не за сотню.
 * tag отделяет часть, которая живёт своей жизнью: крона растения покачивается.
 */
class Kit {
  private parts = new Map<string, { material: Material; list: BufferGeometry[]; tag: string }>()
  add(material: Material, geometry: BufferGeometry, tag = '') {
    const id = `${tag}|${material.uuid}`
    const part = this.parts.get(id) ?? { material, list: [], tag }
    part.list.push(geometry.index ? geometry.toNonIndexed() : geometry)
    this.parts.set(id, part)
    return this
  }
  group() {
    const root = new Group()
    const tagged = new Map<string, Group>()
    for (const { material, list, tag } of this.parts.values()) {
      const mesh = new Mesh(list.length === 1 ? list[0] : mergeGeometries(list)!, material)
      const basic = material instanceof MeshBasicMaterial
      mesh.castShadow = !basic && !material.transparent
      mesh.receiveShadow = !basic
      if (basic || material.transparent) mesh.renderOrder = 2
      // Пятно света на полу — не предмет: нажатие проходит сквозь него.
      if (material.blending === AdditiveBlending) mesh.raycast = () => {}
      if (!tag) root.add(mesh)
      else {
        if (!tagged.has(tag)) {
          const g = new Group()
          g.userData[tag] = true
          tagged.set(tag, g)
          root.add(g)
        }
        tagged.get(tag)!.add(mesh)
      }
    }
    return root
  }
}

/* ---------- предметы ---------- */

const TABLE_TOP: Record<string, [color: string, roughness: number]> = { wood: ['#b47c48', 0.62], dark: ['#3f3029', 0.5], white: ['#f1ede6', 0.35], marble: ['#f2efe9', 0.22] }
const WOOD = '#7a5433'

export function createModels(mats: Materials) {
  const { solid, flat, glass, glow, pool, mapped, tex } = mats
  const metal = solid('#2c3539', 0.32, { metalness: 0.85 })
  const brass = solid('#c9a04a', 0.3, { metalness: 0.8 })
  const steel = solid('#c5cdd1', 0.28, { metalness: 0.75 })
  const wood = solid(WOOD, 0.6)
  const white = solid('#ffffff', 0.2)
  const leafA = solid('#3d9b5c', 0.9, { flatShading: true })
  const leafB = solid('#2f8550', 0.9, { flatShading: true })
  const pot = solid('#c7714a', 0.85)
  const candle = () => glow('#ffb347', 0.25, 2.6)

  /** Стул: спинкой в сторону (nx, nz). */
  function chair(kit: Kit, x: number, z: number, turn: number, seat: Material, frame: Material) {
    const put = <G extends BufferGeometry>(g: G) => at(g, x, 0, z, turn)
    kit.add(seat, put(at(soft(0.42, 0.065, 0.42, 0.025, 1), 0, 0.455, 0)))
    kit.add(seat, put(at(soft(0.4, 0.34, 0.045, 0.02, 1), 0, 0.75, 0.2, 0, 0.14)))
    for (const sx of [-0.17, 0.17]) {
      kit.add(frame, put(at(cyl(0.016, 0.016, 0.5, 6), sx, 0.66, 0.19, 0, 0.14)))
      for (const sz of [-0.17, 0.17]) kit.add(frame, put(at(cyl(0.02, 0.014, 0.44, 6), sx, 0.22, sz)))
    }
  }

  function table(kit: Kit, item: PlanItem, look: TableLook) {
    const w = item.width * M
    const d = item.depth * M
    const style = styleOf(item)
    const plain = look === 'free' || look === 'selected'
    const [topColor, rough] = look === 'busy' ? ['#bcc6c9', 0.7] : look === 'pale' ? ['#e9dfd2', 0.7] : look === 'seated' ? ['#e9a59c', 0.6] : look === 'soon' ? ['#f6d67a', 0.6] : TABLE_TOP[style]
    const top = look === 'selected' ? solid('#ffb672', 0.5, { emissive: '#ff9a41', emissiveIntensity: 0.3 }) : plain && style === 'marble' ? mapped('marble', marbleTexture, rough) : solid(topColor, rough)
    const seat = solid(look === 'busy' ? '#9aa9ae' : look === 'pale' ? '#c9d9de' : look === 'selected' ? '#ef7d1a' : look === 'seated' ? '#c0392b' : look === 'soon' ? '#d9a514' : colorOf(item), 0.85)
    const legs = !plain ? solid('#a9b4b8', 0.6) : style === 'wood' ? wood : metal
    const under = solid(tint(topColor, -0.18), 0.7)
    if (isRound(item)) {
      kit.add(top, at(cyl(w / 2, w / 2 - 0.012, 0.045, 48), 0, 0.738, 0))
      kit.add(under, at(cyl(w / 2 - 0.05, w / 2 - 0.07, 0.03, 32), 0, 0.702, 0))
      kit.add(legs, at(cyl(0.045, 0.055, 0.69, 14), 0, 0.355, 0)).add(legs, at(cyl(Math.min(w * 0.3, 0.3), Math.min(w * 0.33, 0.33), 0.03, 28), 0, 0.015, 0))
    } else {
      kit.add(top, at(soft(w, 0.05, d, 0.02), 0, 0.735, 0)).add(under, at(box(w - 0.16, 0.06, d - 0.16), 0, 0.68, 0))
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.add(legs, at(cyl(0.03, 0.022, 0.71, 8), sx * (w / 2 - 0.09), 0.355, sz * (d / 2 - 0.09)))
    }
    const seats = chairs(item)
    const frame = !plain ? legs : style === 'wood' ? wood : metal
    const china = solid(plain ? '#ffffff' : '#eef2f3', 0.18)
    const crystal = solid(plain ? '#cfe8f0' : '#e3ebee', 0.08)
    for (const c of seats) {
      chair(kit, c.lx * M, c.ly * M, Math.atan2(c.nx, c.ny), seat, frame)
      // Тарелка и бокал перед каждым гостем: по ним сразу читается масштаб и то, что это обеденный стол.
      const px = (c.lx - c.nx * 37) * M
      const pz = (c.ly - c.ny * 37) * M
      kit.add(china, at(cyl(0.105, 0.075, 0.018, 20), px, 0.769, pz))
      kit.add(crystal, at(cyl(0.03, 0.022, 0.1, 10), px - c.ny * 0.14 - c.nx * 0.02, 0.81, pz + c.nx * 0.14 - c.ny * 0.02))
    }
    // В центре стола — ваза с цветком и свеча: вечером она светится.
    if (Math.min(w, d) >= 0.6) {
      const spots = !isRound(item) && Math.max(w, d) >= 1.9 ? [-0.28, 0.28] : [0]
      for (const k of spots) {
        const cx = w >= d ? k * w : 0
        const cz = w >= d ? 0 : k * d
        kit.add(china, at(cyl(0.028, 0.04, 0.13, 10), cx - 0.06, 0.825, cz))
        if (plain) kit.add(solid('#e8607a', 0.8, { flatShading: true }), at(ball(0.045), cx - 0.06, 0.93, cz)).add(leafA, at(ball(0.03), cx - 0.03, 0.9, cz + 0.02))
        kit.add(crystal, at(cyl(0.032, 0.032, 0.07, 10), cx + 0.07, 0.795, cz))
        if (plain) kit.add(candle(), at(cyl(0.02, 0.02, 0.05, 8), cx + 0.07, 0.8, cz))
      }
      if (plain) kit.add(pool('#ffb060', 0, 0.3), at(disc(Math.max(w, d) / 2 + 0.85), 0, 0.02, 0))
    }
  }

  function plant(kit: Kit, item: PlanItem) {
    const r = (item.width * M) / 2
    const style = styleOf(item)
    if (style === 'palm') {
      kit.add(pot, at(cyl(r * 0.55, r * 0.4, 0.4, 18), 0, 0.2, 0)).add(solid('#4b3a2a', 1), at(cyl(r * 0.5, r * 0.5, 0.02, 18), 0, 0.4, 0))
      kit.add(solid('#8b6b45', 0.9), at(cyl(0.035, 0.055, 0.95, 8), 0, 0.85, 0), 'sway')
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        const len = r * (1.5 + (i % 2) * 0.35)
        const frond = at(new ConeGeometry(r * 0.26, len, 5).scale(1, 1, 0.22), 0, len / 2, 0)
        kit.add(i % 2 ? leafA : leafB, at(at(frond, 0, 0, 0, 0, 0, -1.05 - (i % 3) * 0.12), 0, 1.3, 0, a), 'sway')
      }
      return
    }
    if (style === 'tree') {
      kit.add(solid('#6f7b80', 0.7), at(cyl(r * 0.62, r * 0.5, 0.42, 20), 0, 0.21, 0)).add(solid('#4b3a2a', 1), at(cyl(r * 0.56, r * 0.56, 0.02, 18), 0, 0.42, 0))
      kit.add(solid('#6b4a2f', 0.9), at(cyl(0.035, 0.05, 0.95, 8), 0, 0.88, 0), 'sway')
      for (const [x, y, z, s, m] of [[0, 1.6, 0, 1, 0], [0.5, 1.42, 0.2, 0.7, 1], [-0.5, 1.45, -0.15, 0.72, 1], [0.1, 1.95, -0.1, 0.66, 0], [-0.15, 1.4, 0.5, 0.62, 0], [0.2, 1.5, -0.5, 0.6, 1]]) kit.add(m ? leafB : leafA, at(ball(r * s, 1), x * r, y, z * r), 'sway')
      return
    }
    if (style === 'flowers') {
      kit.add(solid('#e9e2d6', 0.6), at(soft(r * 1.7, 0.36, r * 1.7, 0.05), 0, 0.18, 0))
      const rnd = dice(Math.round(item.width) + 3)
      for (let i = 0; i < 7; i++) kit.add(i % 2 ? leafA : leafB, at(ball(r * 0.42, 1), (rnd() - 0.5) * r, 0.45 + rnd() * 0.12, (rnd() - 0.5) * r), 'sway')
      const petals = ['#e8607a', '#f3c744', '#ffffff', '#d9799a', '#ef7d1a']
      for (let i = 0; i < 11; i++) kit.add(solid(petals[i % petals.length], 0.8, { flatShading: true }), at(ball(r * 0.14, 0), (rnd() - 0.5) * r * 1.4, 0.62 + rnd() * 0.16, (rnd() - 0.5) * r * 1.4), 'sway')
      return
    }
    kit.add(pot, at(cyl(r * 0.6, r * 0.42, 0.42, 18), 0, 0.21, 0)).add(solid('#b2603c', 0.85), at(cyl(r * 0.64, r * 0.62, 0.05, 18), 0, 0.42, 0))
    for (const [x, y, z, s, m] of [[0, 0.8, 0, 0.78, 0], [0.5, 0.64, 0.2, 0.52, 1], [-0.45, 0.68, -0.25, 0.56, 1], [0.1, 1.07, -0.1, 0.5, 0], [-0.2, 0.62, 0.45, 0.46, 0], [0.3, 0.9, -0.4, 0.4, 1]]) kit.add(m ? leafB : leafA, at(ball(r * s, 1), x * r, y, z * r), 'sway')
  }

  function appliance(kit: Kit, item: PlanItem) {
    const w = item.width * M
    const d = item.depth * M
    const style = styleOf(item)
    const dark = solid('#20272a', 0.4)
    if (style === 'fridge') {
      kit.add(steel, at(soft(w, 1.6, d, 0.03), 0, 0.8, 0)).add(dark, at(box(w - 0.04, 0.012, 0.01), 0, 1.05, d / 2 + 0.003))
      for (const y of [0.6, 1.3]) kit.add(metal, at(cyl(0.012, 0.012, 0.36, 8), -w / 2 + 0.09, y, d / 2 + 0.03))
      return
    }
    if (style === 'coffee') {
      kit.add(wood, at(soft(w, 0.9, d, 0.025), 0, 0.45, 0)).add(solid('#ece6dd', 0.2), at(soft(w + 0.04, 0.045, d + 0.03, 0.02), 0, 0.92, 0))
      kit.add(dark, at(soft(0.46, 0.36, Math.min(0.42, d - 0.1), 0.04), -w / 2 + 0.34, 1.13, -0.03)).add(steel, at(box(0.4, 0.025, 0.3), -w / 2 + 0.34, 0.98, 0.05))
      for (const x of [-0.1, 0.1]) kit.add(steel, at(cyl(0.035, 0.03, 0.07, 10), -w / 2 + 0.34 + x, 1.03, 0.1))
      kit.add(glow('#ff8a3c', 0.9, 1.4), at(box(0.1, 0.02, 0.005), -w / 2 + 0.34, 1.24, 0.18))
      if (w > 0.8) {
        kit.add(dark, at(cyl(0.07, 0.085, 0.3, 14), w / 2 - 0.22, 1.09, 0)).add(glass('#c9a27a', 0.6), at(cyl(0.085, 0.06, 0.14, 14), w / 2 - 0.22, 1.31, 0))
        for (let i = 0; i < 3; i++) kit.add(white, at(cyl(0.04, 0.03, 0.06, 10), w / 2 - 0.5 - i * 0.1, 0.975, 0.12))
      }
      return
    }
    // Плита, рабочий стол и мойка — на стальной раме с полкой.
    if (style === 'stove') kit.add(steel, at(soft(w, 0.86, d, 0.02), 0, 0.43, 0)).add(dark, at(box(w - 0.12, 0.36, 0.012), 0, 0.42, d / 2 + 0.004)).add(metal, at(cyl(0.012, 0.012, w - 0.2, 8), 0, 0.68, d / 2 + 0.035, 0, 0, Math.PI / 2))
    else {
      kit.add(steel, at(box(w, 0.045, d), 0, 0.88, 0)).add(steel, at(box(w - 0.08, 0.02, d - 0.08), 0, 0.22, 0))
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.add(steel, at(box(0.04, 0.86, 0.04), sx * (w / 2 - 0.04), 0.43, sz * (d / 2 - 0.04)))
    }
    if (style === 'stove') {
      kit.add(dark, at(box(w - 0.04, 0.02, d - 0.04), 0, 0.87, 0))
      const n = Math.max(1, Math.round(w / 0.42))
      for (let i = 0; i < n; i++) {
        for (const z of d > 0.55 ? [-d * 0.22, d * 0.22] : [0]) {
          const x = -w / 2 + (w * (i + 0.5)) / n
          kit.add(metal, at(cyl(0.11, 0.11, 0.012, 20), x, 0.886, z)).add(glow('#ff5a2a', 0.5, 1.3), at(cyl(0.07, 0.07, 0.014, 20), x, 0.887, z))
        }
      }
      kit.add(solid('#3a4246', 0.35, { metalness: 0.6 }), at(cyl(0.14, 0.12, 0.1, 18), -w / 2 + 0.2, 0.94, d > 0.55 ? -d * 0.22 : 0))
    } else if (style === 'sink') {
      kit.add(dark, at(box(Math.min(0.5, w - 0.2), 0.01, d - 0.24), -w * 0.12, 0.905, 0.02)).add(steel, at(cyl(0.014, 0.014, 0.26, 8), -w * 0.12, 1.03, -d / 2 + 0.08)).add(steel, at(cyl(0.012, 0.012, 0.16, 8), -w * 0.12, 1.15, -d / 2 + 0.15, 0, Math.PI / 2))
    } else {
      kit.add(solid('#c9955f', 0.6), at(soft(0.34, 0.025, 0.24, 0.01, 1), -w * 0.18, 0.915, 0)).add(steel, at(cyl(0.12, 0.08, 0.08, 16), w * 0.2, 0.945, 0)).add(solid('#e8607a', 0.7, { flatShading: true }), at(ball(0.035, 0), -w * 0.2, 0.95, 0.02))
    }
  }

  function build(item: PlanItem, look: TableLook, side = 1) {
    const kit = new Kit()
    const w = item.width * M
    const d = item.depth * M
    const style = styleOf(item)
    const color = colorOf(item)
    const sprites: Sprite[] = []
    const label = (texture: [Texture, number], y: number, z: number, small = false) => {
      const s = new Sprite(new SpriteMaterial({ map: texture[0], depthTest: false }))
      s.position.set(0, y, z)
      s.renderOrder = small ? 9 : 10
      s.userData.badge = texture[1]
      s.userData.small = small
      sprites.push(s)
    }
    switch (item.kind) {
      case 'table':
        table(kit, item, look)
        if (item.label) label(badgeTexture(item.label, look), 1.14, 0)
        break
      case 'chair':
        chair(kit, 0, 0, Math.PI, solid(color, 0.85), wood)
        break
      case 'armchair': {
        const body = solid(color, 0.9)
        kit.add(body, at(soft(w * 0.9, 0.3, w * 0.82, 0.08), 0, 0.26, 0.02)).add(body, at(soft(w * 0.9, 0.5, 0.17, 0.08), 0, 0.53, -w * 0.41 + 0.085, 0, -0.1))
        for (const sx of [-1, 1]) kit.add(body, at(soft(0.15, 0.34, w * 0.7, 0.07), sx * (w * 0.45 - 0.075), 0.43, 0.03))
        kit.add(solid(tint(color, 0.2), 0.95), at(soft(w * 0.6, 0.12, w * 0.6, 0.05), 0, 0.44, 0.05))
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.add(wood, at(cyl(0.022, 0.016, 0.12, 6), sx * w * 0.36, 0.06, sz * w * 0.32))
        break
      }
      case 'sofa': {
        const body = solid(color, 0.9)
        const cushion = solid(tint(color, 0.18), 0.95)
        kit.add(body, at(soft(w, 0.34, d, 0.05), 0, 0.27, 0)).add(body, at(soft(w, 0.46, 0.22, 0.07), 0, 0.63, -d / 2 + 0.11)).add(body, at(soft(0.17, 0.26, d - 0.2, 0.06), -w / 2 + 0.085, 0.53, 0.1)).add(body, at(soft(0.17, 0.26, d - 0.2, 0.06), w / 2 - 0.085, 0.53, 0.1))
        const n = Math.max(1, Math.round((w - 0.34) / 0.7))
        const each = (w - 0.34) / n
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + 0.17 + each * (i + 0.5)
          kit.add(cushion, at(soft(each - 0.03, 0.12, d - 0.26, 0.045), x, 0.46, 0.11)).add(cushion, at(soft(each - 0.05, 0.3, 0.12, 0.05), x, 0.67, -d / 2 + 0.27, 0, -0.16))
        }
        // Пара подушек другого цвета и ножки.
        kit.add(solid('#f3c744', 0.9), at(soft(0.3, 0.3, 0.1, 0.05), -w / 2 + 0.34, 0.66, -d / 2 + 0.38, 0.35, -0.3))
        if (n > 1) kit.add(solid('#f4f1ea', 0.9), at(soft(0.28, 0.28, 0.1, 0.05), w / 2 - 0.34, 0.65, -d / 2 + 0.38, -0.3, -0.3))
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.add(wood, at(cyl(0.025, 0.018, 0.1, 6), sx * (w / 2 - 0.1), 0.05, sz * (d / 2 - 0.1)))
        break
      }
      case 'wall':
        if (style === 'glass') {
          const n = Math.max(1, Math.round(w / 1.1))
          for (let i = 0; i <= n; i++) kit.add(metal, at(box(0.04, WALL_H, 0.05), -w / 2 + (w * i) / n, WALL_H / 2, 0))
          kit.add(metal, at(box(w, 0.08, 0.05), 0, 0.04, 0)).add(metal, at(box(w, 0.04, 0.05), 0, WALL_H - 0.02, 0)).add(glass(), at(box(w - 0.04, WALL_H - 0.12, 0.012), 0, WALL_H / 2 + 0.02, 0))
        } else if (style === 'slats') {
          const n = Math.max(2, Math.round(w / 0.13))
          for (let i = 0; i < n; i++) kit.add(wood, at(box(0.05, WALL_H, Math.max(0.05, d - 0.04)), -w / 2 + (w * (i + 0.5)) / n, WALL_H / 2, 0))
          kit.add(solid(tint(WOOD, -0.2), 0.6), at(box(w, 0.06, d), 0, 0.03, 0)).add(solid(tint(WOOD, -0.2), 0.6), at(box(w, 0.05, d), 0, WALL_H - 0.025, 0))
        } else if (style === 'brick') {
          const g = box(w, WALL_H, d)
          // Рисунок кирпича повторяется по длине стены, а не растягивается.
          const uv = g.getAttribute('uv')
          for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 0.8), uv.getY(i) * (WALL_H / 0.8))
          kit.add(mapped('brick', brickTexture, 0.9), at(g, 0, WALL_H / 2, 0))
        } else {
          kit.add(solid(tint(color, 0.05), 0.95), at(box(w, WALL_H, d), 0, WALL_H / 2, 0)).add(solid(tint(color, -0.25), 0.9), at(box(w + 0.01, 0.09, d + 0.03), 0, 0.045, 0)).add(solid(tint(color, -0.3), 0.95), at(box(w, 0.006, d), 0, WALL_H + 0.003, 0))
        }
        break
      case 'fence': {
        if (style === 'rope') {
          const n = Math.max(2, Math.round(w / 1.2) + 1)
          const velvet = solid('#a3293a', 0.85)
          for (let i = 0; i < n; i++) {
            const x = -w / 2 + (w * i) / (n - 1)
            kit.add(brass, at(cyl(0.022, 0.022, 0.9, 10), x, 0.47, 0)).add(brass, at(cyl(0.13, 0.15, 0.03, 20), x, 0.015, 0)).add(brass, at(ball(0.045, 1), x, 0.95, 0))
            if (i) {
              const x0 = -w / 2 + (w * (i - 1)) / (n - 1)
              kit.add(velvet, new TubeGeometry(new CatmullRomCurve3([new Vector3(x0, 0.88, 0), new Vector3((x0 + x) / 2, 0.7, 0), new Vector3(x, 0.88, 0)]), 10, 0.022, 6))
            }
          }
        } else if (style === 'planter') {
          const deep = 0.34
          kit.add(wood, at(soft(w, 0.46, deep, 0.025), 0, 0.23, 0)).add(solid('#4b3a2a', 1), at(box(w - 0.06, 0.02, deep - 0.06), 0, 0.465, 0))
          const n = Math.max(2, Math.round(w / 0.3))
          const rnd = dice(Math.round(item.width))
          for (let i = 0; i < n; i++) kit.add(i % 2 ? leafA : leafB, at(ball(0.16 + rnd() * 0.07, 1), -w / 2 + (w * (i + 0.5)) / n, 0.6 + rnd() * 0.12, (rnd() - 0.5) * 0.08), 'sway')
        } else {
          const n = Math.max(2, Math.round(w / 0.9) + 1)
          for (let i = 0; i < n; i++) kit.add(metal, at(cyl(0.028, 0.028, 0.95, 10), -w / 2 + (w * i) / (n - 1), 0.475, 0))
          kit.add(wood, at(soft(w, 0.05, 0.07, 0.02), 0, 0.95, 0)).add(metal, at(box(w, 0.03, 0.03), 0, 0.5, 0)).add(metal, at(box(w, 0.03, 0.03), 0, 0.18, 0))
        }
        break
      }
      case 'door': {
        const frame = solid('#8a5a36', 0.6)
        const leafMat = solid('#b98652', 0.55)
        kit.add(frame, at(box(0.08, 1.3, d + 0.06), -w / 2 + 0.04, 0.65, 0)).add(frame, at(box(0.08, 1.3, d + 0.06), w / 2 - 0.04, 0.65, 0)).add(solid('#d9cdbb', 0.8), at(box(w, 0.02, d + 0.04), 0, 0.01, 0))
        if (style === 'arch') {
          kit.add(frame, at(box(w, 0.1, d + 0.06), 0, 1.3, 0))
          break
        }
        const leaves = style === 'double' ? [[-1, (w - 0.16) / 2], [1, (w - 0.16) / 2]] : [[-1, w - 0.16]]
        for (const [sx, len] of leaves) {
          // Створка приоткрыта внутрь, дуга на полу показывает, куда она открывается.
          const open = sx < 0 ? -1.15 : Math.PI + 1.15
          const hx = sx * (w / 2 - 0.08)
          kit.add(leafMat, at(at(box(len, 1.2, 0.04), len / 2, 0.6, 0), hx, 0, 0, open)).add(brass, at(at(ball(0.03, 0), len - 0.08, 0.6, 0.04), hx, 0, 0, open))
          kit.add(flat('#06303d', 0.35), at(at(ringFlat(len - 0.03, len, 32, sx < 0 ? -Math.PI / 2 : Math.PI, Math.PI / 2), 0, 0.012, 0), hx, 0, 0))
        }
        break
      }
      case 'window': {
        const frame = solid('#f4f1ea', 0.5)
        const deep = d + 0.07
        kit.add(frame, at(box(w, 0.06, deep), 0, 0.33, 0)).add(frame, at(box(w, 0.06, deep), 0, 1.15, 0)).add(frame, at(soft(w + 0.08, 0.04, deep + 0.1, 0.015, 1), 0, 0.29, 0))
        const n = Math.max(1, Math.round(w / 0.8))
        for (let i = 0; i <= n; i++) kit.add(frame, at(box(0.05, 0.82, deep), -w / 2 + 0.025 + ((w - 0.05) * i) / n, 0.74, 0))
        // Стекло: днём светлое небо, вечером тёмное.
        kit.add(glow('#cfeaff', 0.9, 0.03, undefined, '#22324f'), at(box(w - 0.06, 0.78, d + 0.02), 0, 0.74, 0))
        // Дневной свет из окна ложится на пол внутри зала.
        kit.add(pool('#fff2c9', 0.2, 0), at(slab(w * 0.95, 1.5), 0, 0.018, side * (d / 2 + 0.78)))
        break
      }
      case 'column':
        if (style === 'square') kit.add(solid('#efe6da', 0.95), at(box(w, WALL_H, w), 0, WALL_H / 2, 0)).add(solid('#d8ccbb', 0.9), at(box(w + 0.08, 0.1, w + 0.08), 0, 0.05, 0)).add(solid('#d8ccbb', 0.9), at(box(w + 0.06, 0.06, w + 0.06), 0, WALL_H - 0.03, 0))
        else kit.add(solid('#efe6da', 0.95), at(cyl(w / 2, w / 2, WALL_H, 28), 0, WALL_H / 2, 0)).add(solid('#d8ccbb', 0.9), at(cyl(w / 2 + 0.04, w / 2 + 0.05, 0.1, 28), 0, 0.05, 0)).add(solid('#d8ccbb', 0.9), at(cyl(w / 2 + 0.04, w / 2 + 0.02, 0.06, 28), 0, WALL_H - 0.03, 0))
        break
      case 'stairs': {
        const n = Math.max(3, Math.round(d / 0.3))
        const rise = 1.1 / n
        const stone = solid('#cbbfae', 0.8)
        for (let i = 0; i < n; i++) kit.add(i % 2 ? stone : solid('#bfb29f', 0.8), at(box(w, rise * (i + 1), d / n), 0, (rise * (i + 1)) / 2, d / 2 - (d / n) * (i + 0.5)))
        const slope = Math.atan2(1.1, d)
        const len = Math.hypot(1.1, d)
        for (const sx of [-1, 1]) {
          kit.add(wood, at(box(0.05, 0.05, len), sx * (w / 2 - 0.03), 0.55 + 0.85, 0, 0, slope))
          for (const k of [0.08, 0.5, 0.92]) kit.add(metal, at(cyl(0.015, 0.015, 0.85, 6), sx * (w / 2 - 0.03), 1.1 * k + 0.42, d / 2 - d * k))
        }
        break
      }
      case 'reception': {
        const body = solid(tint(color, -0.25), 0.5)
        kit.add(body, at(soft(w, 1.05, d - 0.08, 0.025), 0, 0.525, -0.04)).add(solid('#e7c9a0', 0.3), at(soft(w + 0.06, 0.05, d + 0.02, 0.02), 0, 1.075, 0))
        kit.add(glow('#ffb672', 0.45, 1.6), at(box(w - 0.24, 0.5, 0.02), 0, 0.56, d / 2 - 0.07)).add(brass, at(cyl(0.05, 0.06, 0.04, 16), w / 2 - 0.25, 1.12, 0.04)).add(brass, at(ball(0.02, 0), w / 2 - 0.25, 1.15, 0.04))
        // Монитор администратора смотрит на него, к залу — спиной.
        kit.add(metal, at(cyl(0.012, 0.012, 0.16, 6), -w / 4, 1.18, -0.1)).add(metal, at(cyl(0.07, 0.07, 0.012, 14), -w / 4, 1.106, -0.1)).add(metal, at(soft(0.42, 0.26, 0.025, 0.01, 1), -w / 4, 1.34, -0.1)).add(glow('#7fd4e8', 0.7, 1.2), at(box(0.38, 0.22, 0.004), -w / 4, 1.34, -0.115))
        break
      }
      case 'bar': {
        const body = solid(tint(color, -0.18), 0.55)
        kit.add(body, at(soft(w, 1.08, d * 0.7, 0.025), 0, 0.54, -d * 0.15)).add(solid('#ece6dd', 0.16), at(soft(w + 0.08, 0.06, d, 0.025), 0, 1.11, 0))
        // Рейки на фасаде и латунная подножка.
        const slats = Math.max(3, Math.round(w / 0.16))
        for (let i = 0; i < slats; i++) kit.add(solid(tint(color, 0.08), 0.5), at(box(0.07, 0.9, 0.015), -w / 2 + (w * (i + 0.5)) / slats, 0.56, d * 0.2 + 0.006))
        kit.add(brass, at(cyl(0.018, 0.018, w - 0.1, 8), 0, 0.18, d * 0.2 + 0.12, 0, 0, Math.PI / 2))
        const n = Math.max(1, Math.floor(w / 0.65))
        const seat = solid('#ef7d1a', 0.7)
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + (w * (i + 0.5)) / n
          const z = d / 2 + 0.3
          kit.add(seat, at(soft(0.36, 0.07, 0.36, 0.03, 1), x, 0.76, z)).add(metal, at(cyl(0.025, 0.025, 0.72, 8), x, 0.36, z)).add(metal, at(cyl(0.17, 0.18, 0.02, 18), x, 0.01, z)).add(brass, at(new TubeGeometry(new CatmullRomCurve3([new Vector3(0.13, 0, 0), new Vector3(0, 0, 0.13), new Vector3(-0.13, 0, 0), new Vector3(0, 0, -0.13)], true), 16, 0.01, 5, true), x, 0.3, z))
        }
        // На стойке — кран, бутылки и бокалы.
        kit.add(brass, at(cyl(0.03, 0.04, 0.34, 10), -w / 2 + 0.3, 1.31, -0.05)).add(brass, at(cyl(0.012, 0.012, 0.12, 6), -w / 2 + 0.3, 1.42, 0.02, 0, Math.PI / 2))
        const bottles = ['#3d7a4a', '#7a4a2a', '#c9a04a', '#2c6a80']
        for (let i = 0; i < Math.min(4, Math.floor(w / 0.6)); i++) kit.add(solid(bottles[i], 0.15), at(cyl(0.035, 0.04, 0.22, 10), w / 2 - 0.25 - i * 0.11, 1.25, -d * 0.22)).add(solid(bottles[i], 0.15), at(cyl(0.013, 0.02, 0.09, 8), w / 2 - 0.25 - i * 0.11, 1.4, -d * 0.22))
        for (let i = 0; i < Math.min(3, n); i++) kit.add(solid('#cfe8f0', 0.08), at(cyl(0.035, 0.02, 0.11, 10), -w / 2 + 0.75 + i * 0.6, 1.195, 0.12))
        break
      }
      case 'showcase': {
        kit.add(solid('#f4f1ea', 0.5), at(soft(w, 0.55, d, 0.025), 0, 0.275, 0)).add(solid('#ece6dd', 0.3), at(box(w - 0.02, 0.02, d - 0.02), 0, 0.56, 0)).add(solid('#ece6dd', 0.3), at(box(w - 0.06, 0.015, d - 0.14), 0, 0.88, -0.02))
        kit.add(glass(), at(box(w, 0.66, 0.012), 0, 0.9, d / 2 - 0.006)).add(glass(), at(box(w, 0.012, d), 0, 1.23, 0)).add(glass(), at(box(0.012, 0.66, d), -w / 2 + 0.006, 0.9, 0)).add(glass(), at(box(0.012, 0.66, d), w / 2 - 0.006, 0.9, 0))
        kit.add(glow('#fff1cf', 0.5, 1.8), at(box(w - 0.08, 0.015, 0.04), 0, 1.215, d / 2 - 0.06))
        const sweets = ['#f3c0cf', '#f6e3b4', '#c8e6c2', '#e8a37a', '#b98acb', '#7b4a2e', '#ffffff']
        const n = Math.max(2, Math.floor((w - 0.12) / 0.2))
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + 0.06 + ((w - 0.12) * (i + 0.5)) / n
          kit.add(white, at(cyl(0.075, 0.075, 0.008, 14), x, 0.575, 0.05)).add(solid(sweets[i % sweets.length], 0.6), at(cyl(0.06, 0.06, 0.07, 14), x, 0.615, 0.05)).add(solid(sweets[(i + 3) % sweets.length], 0.6), at(ball(0.022, 0), x, 0.66, 0.05))
          kit.add(solid(sweets[(i + 2) % sweets.length], 0.6), at(soft(0.11, 0.05, 0.08, 0.015, 1), x, 0.915, -0.02))
        }
        break
      }
      case 'shelf': {
        const board = solid(tint(color, -0.1), 0.6)
        const deep = Math.max(d, 0.25)
        kit.add(board, at(box(0.04, 1.25, deep), -w / 2 + 0.02, 0.625, 0)).add(board, at(box(0.04, 1.25, deep), w / 2 - 0.02, 0.625, 0)).add(solid(tint(color, -0.3), 0.7), at(box(w, 1.25, 0.02), 0, 0.625, -deep / 2 + 0.01))
        const things = ['#3d7a4a', '#7a4a2a', '#c9a04a', '#2c6a80', '#c8503c', '#f4f1ea', '#7b5ea7']
        const rnd = dice(Math.round(item.width) + 17)
        for (const y of [0.05, 0.42, 0.79, 1.16]) {
          kit.add(board, at(box(w - 0.06, 0.035, deep - 0.02), 0, y, 0.01))
          if (y > 1) continue
          for (let x = -w / 2 + 0.12; x < w / 2 - 0.1; x += 0.09 + rnd() * 0.07) {
            const c = solid(things[Math.floor(rnd() * things.length)], 0.3)
            if (rnd() > 0.45) kit.add(c, at(cyl(0.03, 0.035, 0.2, 8), x, y + 0.12, 0.02)).add(c, at(cyl(0.012, 0.018, 0.07, 6), x, y + 0.25, 0.02))
            else kit.add(c, at(box(0.05, 0.2 + rnd() * 0.08, 0.16), x, y + 0.13, 0.01))
          }
        }
        break
      }
      case 'appliance':
        appliance(kit, item)
        break
      case 'tv': {
        const h = Math.min(0.75, w * 0.56)
        kit.add(metal, at(cyl(0.03, 0.03, 0.85, 10), 0, 0.43, -0.03)).add(metal, at(soft(Math.min(0.9, w * 0.6), 0.03, 0.3, 0.012, 1), 0, 0.015, 0)).add(metal, at(soft(w, h, 0.045, 0.02, 1), 0, 0.85 + h / 2, 0))
        kit.add(glow('#ffffff', 0.75, 1.25, tex('screen', screenTexture)), at(new PlaneGeometry(w - 0.05, h - 0.05), 0, 0.85 + h / 2, 0.024))
        break
      }
      case 'plant':
        plant(kit, item)
        break
      case 'lamp': {
        const shade = glow(color, 0.4, 2.6)
        if (style === 'pendant') {
          kit.add(metal, at(cyl(0.004, 0.004, 0.75, 4), 0, 2.1, 0)).add(shade, at(cyl(0.07, w / 2, 0.2, 20), 0, 1.66, 0)).add(glow('#fff3d6', 0.9, 3), at(ball(0.05, 1), 0, 1.6, 0))
        } else {
          kit.add(metal, at(cyl(w * 0.34, w * 0.38, 0.025, 20), 0, 0.012, 0)).add(metal, at(cyl(0.012, 0.012, 1.4, 6), 0, 0.71, 0)).add(shade, at(cyl(w * 0.28, w / 2, 0.26, 20), 0, 1.5, 0))
        }
        kit.add(pool('#ffb060', 0.05, 0.62), at(disc(1.5), 0, 0.022, 0))
        break
      }
      case 'carpet': {
        const rug = mapped(`rug|${style}|${color}`, () => rugTexture(style, color), 1)
        kit.add(rug, at(style === 'round' ? disc(w / 2, 56) : slab(w, d), 0, 0.006, 0))
        break
      }
      case 'stage': {
        kit.add(solid('#4a3324', 0.6), at(soft(w, 0.28, d, 0.03), 0, 0.14, 0)).add(solid('#77543a', 0.5), at(box(w - 0.12, 0.02, d - 0.12), 0, 0.29, 0)).add(glow('#ffb672', 0.6, 2.2), at(box(w - 0.1, 0.04, 0.02), 0, 0.2, d / 2 + 0.011))
        // Колонки по углам, стойка с микрофоном и ферма с прожекторами.
        const dark = solid('#20272a', 0.6)
        for (const sx of [-1, 1]) kit.add(dark, at(soft(0.34, 0.6, 0.3, 0.02, 1), sx * (w / 2 - 0.28), 0.6, -d / 2 + 0.26)).add(metal, at(cyl(0.11, 0.11, 0.01, 16), sx * (w / 2 - 0.28), 0.68, -d / 2 + 0.415, 0, Math.PI / 2)).add(metal, at(cyl(0.025, 0.025, 1.7, 8), sx * (w / 2 - 0.08), 1.15, -d / 2 + 0.08))
        kit.add(metal, at(cyl(0.03, 0.03, w - 0.16, 8), 0, 2, -d / 2 + 0.08, 0, 0, Math.PI / 2))
        const lights = ['#ff5a7a', '#ffd257', '#6fd3ff', '#9c7bff']
        const n = Math.max(2, Math.min(6, Math.round(w / 0.7)))
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + 0.2 + ((w - 0.4) * i) / (n - 1)
          kit.add(dark, at(cyl(0.07, 0.05, 0.14, 12), x, 1.9, -d / 2 + 0.12, 0, 0.6)).add(glow(lights[i % lights.length], 0.5, 3), at(cyl(0.062, 0.062, 0.012, 12), x, 1.845, -d / 2 + 0.16, 0, 0.6))
          kit.add(pool(lights[i % lights.length], 0, 0.36), at(disc(0.7), x, 0.305, d * 0.1))
        }
        kit.add(metal, at(cyl(0.01, 0.01, 1.25, 6), 0, 0.92, d * 0.15)).add(metal, at(cyl(0.12, 0.13, 0.015, 16), 0, 0.3, d * 0.15)).add(dark, at(ball(0.035, 1), 0, 1.56, d * 0.15))
        break
      }
      case 'kids': {
        // Мягкий пол из цветных плиток, кубики, мяч и домик.
        const tiles = ['#f3c744', '#4fb3d9', '#e8607a', '#7cc47a']
        const nx = Math.max(2, Math.round(w / 0.6))
        const nz = Math.max(2, Math.round(d / 0.6))
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) kit.add(solid(tiles[(i + j * 2) % tiles.length], 0.95), at(soft(w / nx - 0.01, 0.03, d / nz - 0.01, 0.012, 1), -w / 2 + (w * (i + 0.5)) / nx, 0.016, -d / 2 + (d * (j + 0.5)) / nz))
        const rnd = dice(Math.round(item.width + item.depth))
        for (let i = 0; i < 6; i++) kit.add(solid(tiles[i % tiles.length], 0.7), at(soft(0.16, 0.16, 0.16, 0.02, 1), (rnd() - 0.5) * (w - 0.5), 0.11 + (i === 5 ? 0.16 : 0), (rnd() - 0.2) * (d - 0.5) * 0.6, rnd() * 3))
        kit.add(solid('#e8607a', 0.5), at(ball(0.13, 2), w * 0.28, 0.16, d * 0.3))
        kit.add(solid('#4fb3d9', 0.9, { flatShading: true }), at(new ConeGeometry(0.42, 0.75, 6), -w * 0.25, 0.4, -d * 0.22)).add(solid('#f3c744', 0.9), at(ball(0.04, 0), -w * 0.25, 0.8, -d * 0.22))
        break
      }
      case 'zone': {
        kit.add(flat(color, 0.14), at(slab(w, d), 0, 0.005, 0))
        // Пунктир по краю: короткие плашки, линии WebGL слишком тонкие.
        const edge = flat(tint(color, -0.15), 0.85)
        const dashes = (len: number, turn: boolean, off: number) => {
          const n = Math.max(1, Math.round(len / 0.36))
          for (let i = 0; i < n; i++) {
            const p = -len / 2 + (len * (i + 0.5)) / n
            kit.add(edge, at(slab(0.2, 0.04), turn ? off : p, 0.007, turn ? p : off, turn ? Math.PI / 2 : 0))
          }
        }
        dashes(w, false, -d / 2)
        dashes(w, false, d / 2)
        dashes(d, true, -w / 2)
        dashes(d, true, w / 2)
        if (item.label) label(zoneTexture(item.label), 0.1, -d / 2 + 0.28, true)
        break
      }
    }
    const g = kit.group()
    for (const sprite of sprites) g.add(sprite)
    return g
  }

  return {
    build,
    handle: (kind: Handle) => tex(`handle|${kind}`, () => handleTexture(kind)),
    /** Тень под макетом зала. */
    shade: () => tex('spot-shade', () => spotTexture('rgba(6,48,61,.5)', 'rgba(6,48,61,0)')),
    flat: { slab, disc, ring: ringFlat },
  }
}
export type Models = ReturnType<typeof createModels>
