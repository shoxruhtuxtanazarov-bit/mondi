/**
 * Залы-черновики в браузере. Пока backend не умеет хранить залы, конструктор сохраняет их сюда:
 * админ уже может построить зал, а когда сервер будет готов, перенести его одной кнопкой.
 * Формат тот же, что у сервера, поэтому остальной код не знает, откуда пришёл зал.
 */
const KEY = 'mondi-hall-drafts'
type RawItem = Record<string, unknown> & { id?: number }
export type RawHall = Record<string, unknown> & { id: number; name: string; sort: number; items: RawItem[] }
type Body = Record<string, unknown> & { items?: RawItem[] }

export function readDrafts(): RawHall[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((h) => h && typeof h.id === 'number' && Array.isArray(h.items)) : []
  } catch {
    return []
  }
}
function write(list: RawHall[]) {
  if (list.length) localStorage.setItem(KEY, JSON.stringify(list))
  else localStorage.removeItem(KEY)
}
/** Номера выдаём сами: больше любого уже занятого, у залов и предметов общий счёт. */
function counter(list: RawHall[]) {
  let last = Math.max(0, ...list.flatMap((h) => [h.id, ...h.items.map((x) => x.id ?? 0)]))
  return () => ++last
}
const withIds = (items: RawItem[], next: () => number) => items.map((x) => ({ ...x, id: x.id ?? next() }))

export function createDraft({ items = [], ...meta }: Body): RawHall {
  const list = readDrafts()
  const next = counter(list)
  const hall = { floor: 'wood', walls: 'full', wall_color: null, is_public: true, ...meta, id: next(), sort: list.length + 1, items: withIds(items, next) } as unknown as RawHall
  write([...list, hall])
  return hall
}
export function saveDraft(id: number, { items = [], ...meta }: Body): RawHall {
  const list = readDrafts()
  const next = counter(list)
  const old = list.find((h) => h.id === id)
  const hall = { ...old, ...meta, id, sort: old?.sort ?? list.length + 1, items: withIds(items, next) } as RawHall
  write(old ? list.map((h) => (h.id === id ? hall : h)) : [...list, hall])
  return hall
}
export function removeDraft(id: number) {
  write(readDrafts().filter((h) => h.id !== id))
}
