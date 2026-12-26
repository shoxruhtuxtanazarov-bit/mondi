import { cache } from 'react'
import manifest from '@/data/images.json'
import snapshot from '@/data/menu-snapshot.json'
import { CATEGORY_META, guessGroup, nameKey, slugOf, type GroupKey } from './categories'
import { site } from './site'
import type { Locale } from './i18n'

/**
 * Меню приходит с backend кафе (тот же, что у прежнего сайта):
 *   GET /api/category   — список категорий
 *   GET /api/menu       — все блюда
 * Сайт перечитывает его раз в 5 минут, поэтому новое блюдо из админ-панели появится
 * само. Стоп-лист («закончилось») браузер гостя проверяет отдельно, см. components/live.ts. Если backend недоступен — берём снимок из data/menu-snapshot.json.
 *
 * Фото на backend тяжёлые (2–4 МБ), поэтому `npm run menu` готовит лёгкие копии
 * в public/photos/. Для блюда без копии показываем оригинал с backend.
 */

export type { GroupKey }
export const GROUPS: GroupKey[] = ['kitchen', 'sushi', 'dessert', 'drinks']

export type Img = { src: string; w: number; h: number; c?: string }

export type Dish = {
  id: number
  name: string
  /** Сколько платит гость: со скидкой, если она есть. */
  price: number
  /** Цена без скидки. Равна price, когда скидки нет. */
  oldPrice: number
  discount: number
  isNew: boolean
  available: boolean
  description: string
  img: Img | null
}

export type Category = {
  id: number
  slug: string
  group: GroupKey
  name: Record<Locale, string>
  dishes: Dish[]
}

type RawRecord = {
  id: number
  name?: string | null
  price?: string | number | null
  discount?: string | number | null
  /** Цена со скидкой, которую считает backend (округляет вниз до 100 сум). null — цена записана с ошибкой. */
  final_price?: number | null
  new?: boolean | null
  description?: string | null
  image?: string | null
  sort?: number | null
  is_available?: boolean | null
  category_id?: number | null
}
type RawCategory = { id: number; name?: string | null; sort?: number | null; records?: RawRecord[] }

const META = new Map(CATEGORY_META.flatMap((row) => row[0].map((name) => [name, row] as const)))

// Подборки на главной называют категории по адресу страницы (slug): номера на backend меняются.

/** «С чего начать» на главной: из каждой из этих категорий берём первое блюдо. */
export const PICK_CATEGORIES = ['steyki', 'holodnye-rolly', 'pizza', 'pasta', 'burgery', 'gonkongskie-vafli', 'deserty', 'kofe', 'bubble-tea', 'set-rolly']

/** Обложки четырёх разделов на главной: первое блюдо категории. */
export const GROUP_COVERS: Record<GroupKey, string> = { kitchen: 'pizza', sushi: 'holodnye-rolly', dessert: 'gonkongskie-vafli', drinks: 'mohito' }

/** «Один день в Mondi»: категории для утра, обеда, вечера и позднего часа. */
export const DAY_CATEGORIES = [
  ['zavtraki', 'kofe', 'pankeyki'],
  ['pasta', 'pizza', 'burgery'],
  ['set-rolly', 'steyki', 'zapechennye-rolly'],
  ['belgiyskie-vafli', 'deserty', 'fondyu'],
]

const images = manifest as Record<string, Img | undefined>

function toImg(file?: string | null): Img | null {
  if (!file) return null
  return images[file] ?? { src: `${site.api}/${encodeURIComponent(file)}`, w: 800, h: 800 }
}

// «куринный суп» → «Куринный суп», «роллы(30)шт» → «роллы (30 шт)»
function cleanName(value?: string | null) {
  const s = String(value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\s*\((\d+)\)\s*(см|шт)\.?/gi, ' ($1 $2)')
    .replace(/(\S)\(/g, '$1 (')
    .trim()
  return s ? s[0].toUpperCase() + s.slice(1) : s
}

const bySort = (a: { sort?: number | null; id: number }, b: { sort?: number | null; id: number }) =>
  (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id

function normalize(raw: RawCategory[]): Category[] {
  const list: Array<{ sort: number; category: Category }> = []
  const taken = new Set<string>()

  for (const c of raw) {
    const dishes: Dish[] = [...(c.records ?? [])].sort(bySort).map((r) => ({
      id: r.id,
      name: cleanName(r.name),
      price: r.final_price ?? (Number(r.price) || 0),
      oldPrice: Number(r.price) || 0,
      discount: Number(r.discount) || 0,
      isNew: Boolean(r.new),
      available: r.is_available !== false,
      description: String(r.description ?? '').trim(),
      img: toImg(r.image),
    }))
    if (!dishes.length) continue

    const meta = META.get(nameKey(String(c.name ?? '')))
    const name = cleanName(c.name).replace(/\s*\(.*?\)\s*$/, '')
    let slug = meta?.[1] ?? (slugOf(name) || `cat-${c.id}`)
    // Две категории с одним названием не должны делить одну страницу.
    if (taken.has(slug)) slug = `${slug}-${c.id}`
    taken.add(slug)
    list.push({ sort: c.sort ?? 0, category: { id: c.id, slug, group: meta?.[2] ?? guessGroup(name), name: meta ? { ru: meta[3], uz: meta[4] } : { ru: name, uz: name }, dishes } })
  }

  // Разделы идут в порядке сайта, категории внутри раздела — в порядке, который задан в панели.
  return list.sort((a, b) => GROUPS.indexOf(a.category.group) - GROUPS.indexOf(b.category.group) || a.sort - b.sort || a.category.id - b.category.id).map((x) => x.category)
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(site.api + path, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12_000), next: { revalidate: 300 } })
  if (!res.ok) throw new Error(`Menu API ${path}: HTTP ${res.status}`)
  return res.json() as Promise<T>
}

async function fetchRaw(): Promise<RawCategory[]> {
  const [categories, dishes] = await Promise.all([getJson<RawCategory[]>('/api/category'), getJson<RawRecord[]>('/api/menu')])
  return categories.map((c) => ({ ...c, records: dishes.filter((d) => d.category_id === c.id) }))
}

/** Всё меню: категории в порядке сайта, внутри — блюда. */
export const getMenu = cache(async (): Promise<Category[]> => {
  try {
    const menu = normalize(await fetchRaw())
    if (menu.length) return menu
  } catch (err) {
    console.warn('[menu] backend недоступен, показываем снимок:', (err as Error).message)
  }
  return normalize(snapshot as RawCategory[])
})

export const firstDish = (menu: Category[], slug: string) => menu.find((c) => c.slug === slug)?.dishes[0] ?? null

export const allDishes = (menu: Category[]) => menu.flatMap((c) => c.dishes)
