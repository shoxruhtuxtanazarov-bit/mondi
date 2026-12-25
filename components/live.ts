'use client'

import { useSyncExternalStore } from 'react'
import { api } from '@/lib/api'

/**
 * Живое меню: страницы собираются заранее, а блюдо могло закончиться минуту назад.
 * Поэтому браузер сам спрашивает у backend, что есть в наличии и по какой цене.
 */
export type LiveDish = { available: boolean; price: number; name: string; src: string | null }
type LiveMenu = ReadonlyMap<number, LiveDish>

const FRESH_MS = 60_000
let menu: LiveMenu | null = null
let loadedAt = 0
let loading: Promise<LiveMenu | null> | null = null
const listeners = new Set<() => void>()

// Имя лёгкой копии фото строится так же, как в scripts/sync-menu.mjs.
const thumb = (file?: string | null) => (file ? `/photos/s/${file.replace(/[^a-zA-Z0-9_-]+/g, '_')}.webp` : null)

type Row = { id: number; name: string; price: string | number; image?: string | null; is_available?: boolean }

export function loadLiveMenu(force = false): Promise<LiveMenu | null> {
  if (loading) return loading
  if (menu && !force && Date.now() - loadedAt < FRESH_MS) return Promise.resolve(menu)
  loading = api<Row[]>('/menu')
    .then((rows) => {
      menu = new Map(rows.map((r) => [r.id, { available: r.is_available !== false, price: Number(r.price) || 0, name: r.name, src: thumb(r.image) }]))
      loadedAt = Date.now()
      listeners.forEach((fn) => fn())
      return menu
    })
    // Backend не ответил — остаёмся с тем, что пришло вместе со страницей.
    .catch(() => menu)
    .finally(() => {
      loading = null
    })
  return loading
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  void loadLiveMenu()
  return () => listeners.delete(listener)
}

export const useLiveMenu = () => useSyncExternalStore(subscribe, () => menu, () => null)

export const useAvailable = (dish: { id: number; available: boolean }) => useLiveMenu()?.get(dish.id)?.available ?? dish.available
