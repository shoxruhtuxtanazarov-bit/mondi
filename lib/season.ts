/**
 * Сезонное и праздничное оформление сайта. Тема немного меняет цвета, фон первого экрана, добавляет лёгкий эффект (снег, лепестки) и поздравление.
 * Какая тема сейчас — решает календарь: сначала события, которые задал админ, потом праздники с постоянной датой, потом время года.
 * Админ может выбрать тему сам или выключить оформление. Настройки хранит backend (GET /theme); пока его нет, работает один календарь.
 */
import { API_URL } from './api'

export type ThemeId = 'default' | 'winter' | 'spring' | 'summer' | 'autumn' | 'new_year' | 'valentine' | 'women_day' | 'navruz' | 'independence' | 'ramadan' | 'eid'
export type Effect = 'snow' | 'petals' | 'leaves' | 'hearts' | 'confetti' | 'stars' | 'glints'
export type ThemeEvent = { id?: number; theme: string; date_from: string; date_to: string; greeting_ru?: string | null; greeting_uz?: string | null }
/** Свой фон первого экрана: два цвета, сверху вниз. */
export type Backdrop = { from: string; to: string }
/** Игрушка, которую админ поставил на первый экран. x и y — проценты ширины и высоты экрана, size — ширина в пикселях на экране шириной 1440 (на другом экране меняется вместе с ним). */
export type ToyKind = 'bauble' | 'bell' | 'lantern' | 'star' | 'snowflake' | 'gift' | 'tree' | 'snowman' | 'candy' | 'heart' | 'balloon' | 'flower' | 'moon'
export type Toy = { kind: ToyKind; x: number; y: number; size: number; color: string | null }
export const TOY_KINDS: ToyKind[] = ['bauble', 'bell', 'lantern', 'star', 'snowflake', 'gift', 'tree', 'snowman', 'candy', 'heart', 'balloon', 'flower', 'moon']
export const MAX_TOYS = 24
export const TOY_SIZE = { min: 28, max: 200 }
export type ThemeSettings = { mode: 'auto' | 'manual' | 'off'; theme: string | null; effects: boolean; greeting_ru: string | null; greeting_uz: string | null; events: ThemeEvent[]; background: Backdrop | null; toys: Toy[] }
/** Что получил сайт: тема, эффект и поздравление на двух языках. why — почему выбрана именно она (для панели). */
export type Season = { theme: ThemeId; effect: Effect | null; greeting: { ru: string; uz: string } | null; why: 'off' | 'manual' | 'event' | 'holiday' | 'season'; background: Backdrop | null; toys: Toy[] }

type Spec = {
  kind: 'base' | 'season' | 'holiday'
  /** Цвет строки браузера на телефоне. */
  bar: string
  /** Образец для панели: три цвета фона первого экрана. */
  swatch: [string, string, string]
  effect: Effect | null
  greeting?: { ru: string; uz: string }
  /** Постоянные даты праздника: [месяц, день] начала и конца, включительно. */
  span?: [[number, number], [number, number]]
}
export const THEMES: Record<ThemeId, Spec> = {
  default: { kind: 'base', bar: '#0093b5', swatch: ['#2cbcdc', '#0093b5', '#00637c'], effect: null },
  winter: { kind: 'season', bar: '#2f7fb8', swatch: ['#7cc7ee', '#2f7fb8', '#1c4f86'], effect: 'snow' },
  spring: { kind: 'season', bar: '#12a388', swatch: ['#7fe0b6', '#12a388', '#0b6f6a'], effect: 'petals' },
  summer: { kind: 'season', bar: '#00a3b8', swatch: ['#ffd27a', '#0091ad', '#006f8a'], effect: 'glints' },
  autumn: { kind: 'season', bar: '#b5652a', swatch: ['#f2b25c', '#c06a2b', '#7c3f1f'], effect: 'leaves' },
  new_year: { kind: 'holiday', bar: '#0f5a55', swatch: ['#2fa58c', '#0f5a55', '#0a3140'], effect: 'snow', greeting: { ru: 'С Новым годом!', uz: 'Yangi yil muborak!' }, span: [[12, 20], [1, 10]] },
  valentine: { kind: 'holiday', bar: '#c23b5f', swatch: ['#ff9db5', '#d2456b', '#8d2447'], effect: 'hearts', greeting: { ru: 'С Днём влюблённых!', uz: 'Sevishganlar kuni muborak!' }, span: [[2, 13], [2, 14]] },
  women_day: { kind: 'holiday', bar: '#c8508c', swatch: ['#ffb3d1', '#d65a96', '#8f2f6c'], effect: 'petals', greeting: { ru: 'С 8 Марта!', uz: '8-mart muborak!' }, span: [[3, 6], [3, 8]] },
  navruz: { kind: 'holiday', bar: '#2c9a4b', swatch: ['#b7e36a', '#2c9a4b', '#156b45'], effect: 'petals', greeting: { ru: 'С праздником Навруз!', uz: 'Navro‘z muborak!' }, span: [[3, 18], [3, 24]] },
  independence: { kind: 'holiday', bar: '#0a7fc2', swatch: ['#35c4f0', '#0a7fc2', '#1e9a52'], effect: 'confetti', greeting: { ru: 'С Днём независимости!', uz: 'Mustaqillik bayrami muborak!' }, span: [[8, 30], [9, 1]] },
  ramadan: { kind: 'holiday', bar: '#2b2a66', swatch: ['#6b5fc7', '#2b2a66', '#14143a'], effect: 'stars', greeting: { ru: 'Рамазан муборак!', uz: 'Ramazon muborak!' } },
  eid: { kind: 'holiday', bar: '#0f7a5c', swatch: ['#4fd1a0', '#0f7a5c', '#0a4a3c'], effect: 'stars', greeting: { ru: 'С праздником Хайит!', uz: 'Hayit muborak!' } },
}
export const THEME_NAMES: Record<ThemeId, { ru: string; uz: string }> = {
  default: { ru: 'Обычное', uz: 'Odatiy' },
  winter: { ru: 'Зима', uz: 'Qish' },
  spring: { ru: 'Весна', uz: 'Bahor' },
  summer: { ru: 'Лето', uz: 'Yoz' },
  autumn: { ru: 'Осень', uz: 'Kuz' },
  new_year: { ru: 'Новый год', uz: 'Yangi yil' },
  valentine: { ru: 'День влюблённых', uz: 'Sevishganlar kuni' },
  women_day: { ru: '8 Марта', uz: '8-mart' },
  navruz: { ru: 'Навруз', uz: 'Navro‘z' },
  independence: { ru: 'День независимости', uz: 'Mustaqillik kuni' },
  ramadan: { ru: 'Рамазан', uz: 'Ramazon' },
  eid: { ru: 'Хайит', uz: 'Hayit' },
}
export const THEME_LIST = Object.keys(THEMES) as ThemeId[]
export const isTheme = (id: unknown): id is ThemeId => typeof id === 'string' && id in THEMES
export const DEFAULT_SETTINGS: ThemeSettings = { mode: 'auto', theme: null, effects: true, greeting_ru: null, greeting_uz: null, events: [], background: null, toys: [] }

/** Сегодня в Гулистане: кафе живёт по ташкентскому времени, а сервер сборки — нет. */
export function cafeToday(now = new Date()) {
  return new Date(now.getTime() + 5 * 3600_000).toISOString().slice(0, 10)
}
const seasonOf = (month: number): ThemeId => (month === 12 || month <= 2 ? 'winter' : month <= 5 ? 'spring' : month <= 8 ? 'summer' : 'autumn')
/** Праздник с постоянной датой. Новый год переходит через 31 декабря, поэтому сравниваем «месяц-день» с переходом. */
function holidayOf(month: number, day: number): ThemeId | null {
  const at = month * 100 + day
  for (const id of THEME_LIST) {
    const span = THEMES[id].span
    if (!span) continue
    const from = span[0][0] * 100 + span[0][1]
    const to = span[1][0] * 100 + span[1][1]
    if (from <= to ? at >= from && at <= to : at >= from || at <= to) return id
  }
  return null
}
const clean = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : null)

/* ---------- свой фон и игрушки ---------- */

const HEX = /^#[0-9a-f]{6}$/i
export const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v)
const clamp = (v: unknown, min: number, max: number, fallback: number) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : fallback)
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const toHex = (rgb: number[]) => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`
/** Относительная яркость цвета по WCAG: 0 — чёрный, 1 — белый. */
function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/**
 * Цвет фона, на котором белый текст первого экрана читается (контраст не ниже 4.5:1).
 * Слишком светлый цвет затемняется, оттенок остаётся: жёлтый станет тёмно-золотым, а не чёрным.
 */
export function readable(hex: string) {
  let rgb = channels(hex)
  for (let i = 0; i < 40 && luminance(toHex(rgb)) > 0.18; i++) rgb = rgb.map((v) => v * 0.93)
  return toHex(rgb)
}
export const mix = (hex: string, other: string, share: number) => toHex(channels(hex).map((v, i) => v + (channels(other)[i] - v) * share))
export const BACKDROP_VARS = ['--hero-top', '--hero-glow', '--hero-mid', '--hero-end']
/** Свой фон → цвета первого экрана: свечение, середина, низ, плюс цвет строки браузера. */
/** Обычный цвет Mondi как свой фон: тема остаётся праздничной, а первый экран — привычный бирюзовый. */
export const DEFAULT_BACKDROP: Backdrop = { from: '#007d9b', to: '#00637c' }
export const isDefaultBackdrop = (b: Backdrop | null) => Boolean(b) && b!.from.toLowerCase() === DEFAULT_BACKDROP.from && b!.to.toLowerCase() === DEFAULT_BACKDROP.to
export function backdropColors(b: Backdrop) {
  // Обычный цвет рисуется ровно как на сайте без темы, а не выводится по общему правилу.
  if (isDefaultBackdrop(b)) return { top: '#0093b5', glow: '#2cbcdc', mid: DEFAULT_BACKDROP.from, end: DEFAULT_BACKDROP.to, bar: '#0093b5', changed: false }
  const mid = readable(b.from)
  const end = readable(b.to)
  return { top: mix(mid, '#ffffff', 0.14), glow: mix(mid, '#ffffff', 0.38), mid, end, bar: mid, changed: mid.toLowerCase() !== b.from.toLowerCase() || end.toLowerCase() !== b.to.toLowerCase() }
}
export const backdropVars = (b: Backdrop | null): Record<string, string> => {
  if (!b) return {}
  const c = backdropColors(b)
  return { '--hero-top': c.top, '--hero-glow': c.glow, '--hero-mid': c.mid, '--hero-end': c.end }
}
export function toBackdrop(raw: unknown): Backdrop | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return isHex(r.from) && isHex(r.to) ? { from: r.from.toLowerCase(), to: r.to.toLowerCase() } : null
}
export function toToys(raw: unknown): Toy[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === 'object' && TOY_KINDS.includes(t.kind))
    .slice(0, MAX_TOYS)
    .map((t) => ({
      kind: t.kind as ToyKind,
      x: Math.round(clamp(t.x, 0, 100, 50) * 10) / 10,
      y: Math.round(clamp(t.y, 0, 100, 30) * 10) / 10,
      size: Math.round(clamp(t.size, TOY_SIZE.min, TOY_SIZE.max, 64)),
      color: isHex(t.color) ? t.color.toLowerCase() : null,
    }))
}

/** Ответ сервера или черновик из браузера → настройки. Всё непонятное заменяется на «по календарю». */
export function toSettings(raw: unknown): ThemeSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const events = Array.isArray(r.events) ? r.events : []
  return {
    mode: r.mode === 'manual' || r.mode === 'off' ? r.mode : 'auto',
    theme: typeof r.theme === 'string' ? r.theme : null,
    effects: r.effects !== false,
    greeting_ru: clean(r.greeting_ru),
    greeting_uz: clean(r.greeting_uz),
    background: toBackdrop(r.background),
    toys: toToys(r.toys),
    events: events
      .filter((e): e is ThemeEvent => Boolean(e) && typeof e.theme === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date_from) && /^\d{4}-\d{2}-\d{2}$/.test(e.date_to))
      .map((e) => ({ id: typeof e.id === 'number' ? e.id : undefined, theme: e.theme, date_from: e.date_from, date_to: e.date_to, greeting_ru: clean(e.greeting_ru), greeting_uz: clean(e.greeting_uz) })),
  }
}

/** Главное правило: какая тема на сайте в этот день. */
export function resolveSeason(settings: ThemeSettings, day = cafeToday()): Season {
  const make = (theme: ThemeId, why: Season['why'], ru?: string | null, uz?: string | null): Season => {
    const spec = THEMES[theme]
    const own = ru || uz ? { ru: ru || uz!, uz: uz || ru! } : null
    // Свой фон и игрушки не привязаны к теме: они остаются, пока админ их не уберёт.
    return { theme, why, effect: settings.effects ? spec.effect : null, greeting: own ?? spec.greeting ?? null, background: settings.background, toys: settings.toys }
  }
  if (settings.mode === 'off') return { theme: 'default', effect: null, greeting: null, why: 'off', background: null, toys: [] }
  if (settings.mode === 'manual' && isTheme(settings.theme)) return make(settings.theme, 'manual', settings.greeting_ru, settings.greeting_uz)
  const event = settings.events.find((e) => isTheme(e.theme) && e.date_from <= day && day <= e.date_to)
  if (event) return make(event.theme as ThemeId, 'event', event.greeting_ru, event.greeting_uz)
  const [month, date] = [Number(day.slice(5, 7)), Number(day.slice(8, 10))]
  const holiday = holidayOf(month, date)
  return holiday ? make(holiday, 'holiday') : make(seasonOf(month), 'season')
}

export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
/** Календарь на ближайшие дни: подряд идущие дни с одной темой склеены в отрезки. Для панели. */
export function upcoming(settings: ThemeSettings, from = cafeToday(), days = 200) {
  const list: Array<{ from: string; to: string; theme: ThemeId; why: Season['why'] }> = []
  for (let i = 0; i < days; i++) {
    const day = addDays(from, i)
    const { theme, why } = resolveSeason(settings, day)
    const last = list.at(-1)
    if (last && last.theme === theme && last.why === why) last.to = day
    else list.push({ from: day, to: day, theme, why })
  }
  return list
}

/* ---------- свой фон и игрушки, которые сервер пока не хранит ---------- */

// Пока backend не знает полей background и toys, панель держит их в браузере админа: гости их не видят.
export const EXTRA_KEY = 'mondi-theme-extra'
export type ThemeExtra = { background: Backdrop | null; toys: Toy[] }
export function readExtra(): ThemeExtra | null {
  try {
    const raw = JSON.parse(localStorage.getItem(EXTRA_KEY) || 'null')
    if (!raw) return null
    const extra = { background: toBackdrop(raw.background), toys: toToys(raw.toys) }
    return extra.background || extra.toys.length ? extra : null
  } catch {
    return null
  }
}
export function writeExtra(extra: ThemeExtra | null) {
  try {
    if (extra && (extra.background || extra.toys.length)) localStorage.setItem(EXTRA_KEY, JSON.stringify(extra))
    else localStorage.removeItem(EXTRA_KEY)
  } catch {
    // Хранилище закрыто — черновик живёт до перезагрузки.
  }
}

/**
 * Тема прямо сейчас, из браузера гостя. Страницы сайта собираются заранее и живут несколько минут,
 * поэтому тему, сохранённую в панели, сайт перечитывает сам при открытии: гость видит её сразу.
 */
export async function loadSeason(signal?: AbortSignal): Promise<Season | null> {
  try {
    const res = await fetch(`${API_URL}/theme`, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: signal ?? AbortSignal.timeout(8_000) })
    if (!res.ok) return null
    const raw = await res.json()
    const settings = toSettings(raw)
    // Сервер ещё не хранит фон и игрушки — берём те, что админ оставил в этом браузере.
    const extra = raw && typeof raw === 'object' && ('toys' in raw || 'background' in raw) ? null : readExtra()
    return resolveSeason(extra ? { ...settings, ...extra } : settings)
  } catch {
    return null
  }
}

/**
 * Тема для страницы, на сервере. Ответ живёт минуту; после открытия страницы браузер перечитывает тему сам (loadSeason).
 * hasServer — backend уже умеет хранить оформление; если нет, работает один календарь.
 */
export async function getSeason(): Promise<Season & { hasServer: boolean }> {
  try {
    const res = await fetch(`${API_URL}/theme`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6_000), next: { revalidate: 60 } })
    if (res.ok) return { ...resolveSeason(toSettings(await res.json())), hasServer: true }
  } catch {
    // Сервер не ответил — сайт остаётся с темой по календарю.
  }
  return { ...resolveSeason(DEFAULT_SETTINGS), hasServer: false }
}
