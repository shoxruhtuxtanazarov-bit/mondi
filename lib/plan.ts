/**
 * План зала: комнаты кафе и всё, что в них стоит. Размеры и координаты — в сантиметрах,
 * начало координат в левом верхнем углу комнаты, x вправо, y вниз. Поворот — в градусах по часовой стрелке.
 */

export type ItemKind =
  | 'table' | 'chair' | 'armchair' | 'sofa'
  | 'wall' | 'fence' | 'door' | 'window' | 'column' | 'stairs'
  | 'reception' | 'bar' | 'showcase' | 'shelf' | 'appliance' | 'tv'
  | 'plant' | 'lamp' | 'carpet' | 'stage' | 'kids' | 'zone'
export type TableShape = 'round' | 'rect'
export type Floor = 'wood' | 'parquet' | 'tile' | 'checker' | 'stone' | 'concrete' | 'carpet' | 'grass'
/** Стены комнаты: обычные, низкий бортик (терраса) или без стен. */
export type Walls = 'full' | 'low' | 'none'

export type PlanItem = {
  id?: number
  /** Имя на время работы в браузере: у нового предмета номера от сервера ещё нет. */
  key: string
  kind: ItemKind
  x: number
  y: number
  width: number
  depth: number
  rotation: number
  label: string | null
  seats: number | null
  shape: TableShape | null
  is_bookable: boolean
  /** Вариант предмета: «мраморный» стол, «пальма», «стеклянная» стена. Список — в KINDS[kind].styles. */
  style: string | null
  /** Цвет из набора COLORS: стулья у стола, обивка дивана, стена. */
  color: string | null
  /**
   * Только у стола: стол стоит один, без стульев вокруг. Стулья, кресла и диваны к нему ставят отдельными предметами.
   * На сервере отдельного поля нет: признак едет в конце style — «marble_bare» (см. BARE).
   */
  bare: boolean
}
export type Hall = { id: number; name: string; sort: number; width: number; length: number; floor: Floor; walls: Walls; wall_color: string | null; is_public: boolean; items: PlanItem[] }

/** Предметы в конструкторе идут группами. */
export const KIND_GROUPS: Array<{ key: 'seats' | 'build' | 'service' | 'decor'; kinds: ItemKind[] }> = [
  { key: 'seats', kinds: ['table', 'chair', 'armchair', 'sofa'] },
  { key: 'build', kinds: ['wall', 'fence', 'door', 'window', 'column', 'stairs'] },
  { key: 'service', kinds: ['reception', 'bar', 'showcase', 'shelf', 'appliance', 'tv'] },
  { key: 'decor', kinds: ['plant', 'lamp', 'carpet', 'stage', 'kids', 'zone'] },
]
export const KIND_LIST: ItemKind[] = KIND_GROUPS.flatMap((g) => g.kinds)
export const FLOORS: Floor[] = ['wood', 'parquet', 'tile', 'checker', 'stone', 'concrete', 'carpet', 'grass']
export const WALLS: Walls[] = ['full', 'low', 'none']
export const HALL_MIN = 200
export const HALL_MAX = 5000
export const MAX_ITEMS = 300
export const MAX_SEATS = 30

/** Набор цветов конструктора. Ключ хранится на сервере, оттенок выбирает сайт. */
export const COLORS: Record<string, string> = {
  teal: '#2c8aa0', blue: '#3f6fb5', green: '#3d9b5c', olive: '#8a8f4a', yellow: '#e2b13c', orange: '#ef7d1a', red: '#c8503c', pink: '#d9799a',
  purple: '#7b5ea7', brown: '#8a5a36', beige: '#d9c8ae', gray: '#8b979c', dark: '#2f3a3f', white: '#f4f1ea',
}
export const COLOR_LIST = Object.keys(COLORS)
export const WALL_COLORS = ['white', 'beige', 'gray', 'teal', 'green', 'pink', 'brown', 'dark']

/**
 * stretch: что у предмета можно менять — обе стороны, только длину или диаметр.
 * styles: варианты (первый — обычный). color: цвет по умолчанию, если предмет красится.
 */
type Spec = { width: number; depth: number; height: number; stretch: 'both' | 'length' | 'round'; min: number; max: number; styles?: string[]; color?: string }
export const KINDS: Record<ItemKind, Spec> = {
  table: { width: 80, depth: 80, height: 76, stretch: 'both', min: 60, max: 400, styles: ['wood', 'dark', 'white', 'marble'], color: 'teal' },
  chair: { width: 45, depth: 45, height: 90, stretch: 'round', min: 40, max: 60, color: 'teal' },
  armchair: { width: 80, depth: 80, height: 80, stretch: 'round', min: 65, max: 110, color: 'orange' },
  sofa: { width: 180, depth: 80, height: 80, stretch: 'length', min: 100, max: 500, color: 'teal' },
  wall: { width: 300, depth: 14, height: 120, stretch: 'length', min: 40, max: 3000, styles: ['solid', 'glass', 'brick', 'slats'], color: 'white' },
  fence: { width: 200, depth: 8, height: 95, stretch: 'length', min: 40, max: 3000, styles: ['rail', 'rope', 'planter'] },
  door: { width: 90, depth: 14, height: 125, stretch: 'length', min: 60, max: 240, styles: ['single', 'double', 'arch'] },
  window: { width: 160, depth: 14, height: 120, stretch: 'length', min: 60, max: 600 },
  column: { width: 50, depth: 50, height: 120, stretch: 'round', min: 20, max: 150, styles: ['round', 'square'] },
  stairs: { width: 120, depth: 240, height: 110, stretch: 'both', min: 80, max: 600 },
  reception: { width: 160, depth: 60, height: 111, stretch: 'length', min: 80, max: 500, color: 'teal' },
  bar: { width: 300, depth: 70, height: 114, stretch: 'length', min: 120, max: 1000, color: 'brown' },
  showcase: { width: 160, depth: 70, height: 125, stretch: 'length', min: 80, max: 500 },
  shelf: { width: 160, depth: 40, height: 125, stretch: 'length', min: 60, max: 600, color: 'brown' },
  appliance: { width: 90, depth: 70, height: 95, stretch: 'length', min: 60, max: 400, styles: ['stove', 'fridge', 'worktop', 'sink', 'coffee'] },
  tv: { width: 140, depth: 30, height: 125, stretch: 'length', min: 80, max: 400 },
  plant: { width: 60, depth: 60, height: 110, stretch: 'round', min: 40, max: 160, styles: ['bush', 'palm', 'flowers', 'tree'] },
  lamp: { width: 45, depth: 45, height: 125, stretch: 'round', min: 30, max: 80, styles: ['floor', 'pendant'], color: 'yellow' },
  carpet: { width: 240, depth: 160, height: 0, stretch: 'both', min: 60, max: 1500, styles: ['classic', 'plain', 'stripes', 'round'], color: 'red' },
  stage: { width: 300, depth: 200, height: 28, stretch: 'both', min: 100, max: 1500 },
  kids: { width: 240, depth: 200, height: 40, stretch: 'both', min: 120, max: 800 },
  zone: { width: 300, depth: 200, height: 0, stretch: 'both', min: 60, max: 3000, color: 'teal' },
}
export const styleOf = (item: Pick<PlanItem, 'kind' | 'style'>) => (item.style && KINDS[item.kind].styles?.includes(item.style) ? item.style : (KINDS[item.kind].styles?.[0] ?? ''))
export const colorOf = (item: Pick<PlanItem, 'kind' | 'color'>) => COLORS[item.color ?? ''] ?? COLORS[KINDS[item.kind].color ?? ''] ?? COLORS.teal

/** Готовые столы для палитры: одно нажатие вместо настройки мест и размера. */
export const TABLE_PRESETS: Array<{ key: string; seats: number; shape: TableShape; width: number; depth: number }> = [
  { key: 't2', seats: 2, shape: 'rect', width: 70, depth: 70 },
  { key: 't4', seats: 4, shape: 'rect', width: 120, depth: 80 },
  { key: 'r4', seats: 4, shape: 'round', width: 100, depth: 100 },
  { key: 't6', seats: 6, shape: 'rect', width: 180, depth: 90 },
  { key: 'r6', seats: 6, shape: 'round', width: 130, depth: 130 },
  { key: 't8', seats: 8, shape: 'rect', width: 240, depth: 100 },
]

/** Хвост в style у стола без стульев. Старый сайт такого вида не знает и покажет обычный стол со стульями. */
export const BARE = '_bare'
/** Сколько сантиметров дивана приходится на одного гостя. */
const SOFA_SEAT = 60

export const isRound = (item: PlanItem) => KINDS[item.kind].stretch === 'round' || (item.kind === 'table' && item.shape === 'round') || (item.kind === 'carpet' && item.style === 'round')
export const isTable = (item: PlanItem) => item.kind === 'table'
export const tablesOf = (hall: Hall) => hall.items.filter(isTable).sort((a, b) => (a.label ?? '').localeCompare(b.label ?? '', undefined, { numeric: true }))

let counter = 0
const newKey = () => `n${Date.now().toString(36)}${counter++}`

/** Ответ сервера → зал для работы в браузере. */
export function toHall(raw: Omit<Hall, 'items' | 'walls' | 'wall_color'> & { walls?: Walls | null; wall_color?: string | null; items?: Array<Partial<PlanItem>> }): Hall {
  return {
    ...raw,
    floor: FLOORS.includes(raw.floor) ? raw.floor : 'wood',
    walls: raw.walls && WALLS.includes(raw.walls) ? raw.walls : 'full',
    wall_color: raw.wall_color ?? null,
    items: (raw.items ?? []).map((x) => ({
      id: x.id,
      key: x.id ? `i${x.id}` : newKey(),
      // Вид, которого этот сайт ещё не знает (добавили позже), показываем зоной, а не ломаемся.
      kind: x.kind && x.kind in KINDS ? x.kind : 'zone',
      x: Number(x.x) || 0,
      y: Number(x.y) || 0,
      width: Number(x.width) || 60,
      depth: Number(x.depth) || 60,
      rotation: Number(x.rotation) || 0,
      label: x.label ?? null,
      seats: x.seats ?? null,
      shape: x.shape ?? null,
      is_bookable: x.is_bookable !== false,
      style: (x.kind === 'table' && x.style?.endsWith(BARE) ? x.style.slice(0, -BARE.length) : x.style) || null,
      color: x.color ?? null,
      bare: x.kind === 'table' && (x.bare === true || Boolean(x.style?.endsWith(BARE))),
    })),
  }
}

/** Предмет → тело запроса: без имени браузера и без полей, которых у этого вида нет. */
export function toBody(item: PlanItem) {
  const table = isTable(item)
  return {
    ...(item.id ? { id: item.id } : {}),
    kind: item.kind,
    x: Math.round(item.x),
    y: Math.round(item.y),
    width: Math.round(item.width),
    depth: Math.round(item.depth),
    rotation: ((Math.round(item.rotation) % 360) + 360) % 360,
    ...(table || item.kind === 'zone' ? { label: item.label?.trim() || null } : {}),
    ...(table ? { seats: item.seats ?? 2, shape: item.shape ?? 'rect', is_bookable: item.is_bookable } : {}),
    // Обычный вариант и цвет по умолчанию не храним: пустое значение значит «как у вида».
    // Стол без стульев всегда называет свой вид полностью: «wood_bare».
    style: table && item.bare ? `${styleOf(item)}${BARE}` : item.style && item.style !== KINDS[item.kind].styles?.[0] && KINDS[item.kind].styles?.includes(item.style) ? item.style : null,
    color: item.color && item.color in COLORS && item.color !== KINDS[item.kind].color ? item.color : null,
  }
}

export function newItem(kind: ItemKind, hall: Hall): PlanItem {
  const spec = KINDS[kind]
  const numbers = hall.items.filter(isTable).map((x) => Number(x.label) || 0)
  return {
    key: newKey(),
    kind,
    x: Math.round(hall.width / 2 / 5) * 5,
    y: Math.round(hall.length / 2 / 5) * 5,
    width: Math.min(spec.width, hall.width),
    depth: spec.depth,
    rotation: 0,
    label: kind === 'table' ? String(Math.max(0, ...numbers) + 1) : null,
    seats: kind === 'table' ? 4 : null,
    shape: kind === 'table' ? 'rect' : null,
    is_bookable: true,
    style: null,
    color: null,
    // Стол из палитры стоит один: стулья и диваны к нему ставят сами. Комплект со стульями — отдельные кнопки.
    bare: kind === 'table',
  }
}

/** Копия — новый предмет: номер оригинала (id) в неё не переходит, иначе сервер примет копию за сам оригинал. */
export const copyItem = (item: PlanItem, hall: Hall): PlanItem => ({ ...item, ...newItem(item.kind, hall), id: undefined, width: item.width, depth: item.depth, rotation: item.rotation, seats: item.seats, shape: item.shape, style: item.style, color: item.color, bare: item.bare, label: item.kind === 'zone' ? item.label : newItem(item.kind, hall).label, x: Math.min(hall.width, item.x + 40), y: Math.min(hall.length, item.y + 40) })

const RAD = Math.PI / 180

/** Точка предмета (от его центра, без поворота) → точка комнаты. */
export function world(item: { x: number; y: number; rotation: number }, lx: number, ly: number): [number, number] {
  const c = Math.cos(item.rotation * RAD)
  const s = Math.sin(item.rotation * RAD)
  return [item.x + lx * c - ly * s, item.y + lx * s + ly * c]
}

/** Попадает ли точка комнаты в предмет. pad расширяет его: в стол со стульями попасть проще. */
export function inside(item: PlanItem, x: number, y: number, pad = 0) {
  const c = Math.cos(-item.rotation * RAD)
  const s = Math.sin(-item.rotation * RAD)
  const lx = (x - item.x) * c - (y - item.y) * s
  const ly = (x - item.x) * s + (y - item.y) * c
  if (isRound(item)) return Math.hypot(lx, ly) <= item.width / 2 + pad
  return Math.abs(lx) <= item.width / 2 + pad && Math.abs(ly) <= item.depth / 2 + pad
}

/** Стулья вокруг стола: место от центра стола и направление «от стола». */
export function chairs(item: PlanItem): Array<{ lx: number; ly: number; nx: number; ny: number }> {
  if (item.bare) return []
  const n = Math.max(0, Math.min(item.seats ?? 0, MAX_SEATS))
  const gap = 21
  if (isRound(item)) {
    const r = item.width / 2 + gap
    return Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n - Math.PI / 2
      return { lx: Math.cos(a) * r, ly: Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) }
    })
  }
  // Сначала длинные стороны, остаток — в торцы. Что не помещается, не рисуем.
  const flip = item.depth > item.width
  const long = flip ? item.depth : item.width
  const short = flip ? item.width : item.depth
  const perSide = Math.max(1, Math.floor(long / 55))
  const perEnd = Math.max(1, Math.floor(short / 55))
  const a = Math.min(perSide, Math.ceil(n / 2))
  const b = Math.min(perSide, n - a)
  const c = Math.min(perEnd, Math.ceil((n - a - b) / 2))
  const d = Math.min(perEnd, n - a - b - c)
  const list: Array<{ lx: number; ly: number; nx: number; ny: number }> = []
  const put = (count: number, along: number, across: number, sign: number, side: boolean) => {
    for (let i = 0; i < count; i++) {
      const u = -along / 2 + (along * (i + 0.5)) / count
      const v = sign * (across / 2 + gap)
      // side: стул у длинной стороны. flip меняет оси местами.
      const alongX = side !== flip
      list.push(alongX ? { lx: u, ly: v, nx: 0, ny: sign } : { lx: v, ly: u, nx: sign, ny: 0 })
    }
  }
  put(a, long, short, -1, true)
  put(b, long, short, 1, true)
  put(c, short, long, -1, false)
  put(d, short, long, 1, false)
  return list
}

/**
 * Комплект «стол со стульями» → отдельные предметы: стол остаётся один, каждый стул становится своим предметом
 * на том же месте. Дальше стулья можно двигать, убирать и менять на кресла и диваны.
 */
export function splitSet(item: PlanItem, hall: Hall): PlanItem[] {
  const spots = chairs(item)
  const t = item.rotation * RAD
  const seats = spots.map((c) => {
    const [x, y] = world(item, c.lx, c.ly)
    // Стул без поворота стоит спинкой вверх по плану; поворачиваем его спинкой от стола.
    const dx = c.nx * Math.cos(t) - c.ny * Math.sin(t)
    const dy = c.nx * Math.sin(t) + c.ny * Math.cos(t)
    const rotation = ((Math.round(Math.atan2(dx, -dy) / RAD) % 360) + 360) % 360
    return { ...newItem('chair', hall), x: Math.round(x), y: Math.round(y), rotation, color: item.color }
  })
  return [{ ...item, bare: true }, ...seats]
}

/** Сколько гостей сядет на то, что стоит у стола: стул и кресло — один, диван — по человеку на каждые 60 см. */
export function seatsNear(item: PlanItem, hall: Hall) {
  const reach = Math.max(item.width, item.depth) / 2 + 75
  let n = 0
  for (const x of hall.items) {
    if (x.kind !== 'chair' && x.kind !== 'armchair' && x.kind !== 'sofa') continue
    // Диван длинный: считаем расстояние не до центра, а до ближайшей к столу точки.
    const half = x.kind === 'sofa' ? x.width / 2 : 0
    const [ax, ay] = world(x, -half, 0)
    const [bx, by] = world(x, half, 0)
    const k = half ? Math.max(0, Math.min(1, ((item.x - ax) * (bx - ax) + (item.y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2))) : 0
    if (Math.hypot(item.x - (ax + (bx - ax) * k), item.y - (ay + (by - ay) * k)) > reach + (x.kind === 'chair' ? 0 : 20)) continue
    n += x.kind === 'sofa' ? Math.max(1, Math.floor(x.width / SOFA_SEAT)) : 1
  }
  return Math.min(n, MAX_SEATS)
}
