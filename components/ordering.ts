'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { api, ApiError, formatMoment } from '@/lib/api'
import type { Locale } from '@/lib/i18n'

/**
 * Приём заказов и броней: кафе может на время остановить доставку, самовывоз, заказ в зал или бронь столов
 * (нет газа, курьеры заняты). Сайт узнаёт об этом из GET /ordering и не даёт выбрать остановленное.
 * Ответ не кэшируется надолго: спрашиваем при открытии, раз в минуту и когда гость вернулся на вкладку.
 * Сервер не ответил — считаем, что всё открыто: окончательно заказ проверяет сам сервер.
 */
export type Service = 'delivery' | 'pickup' | 'dine_in' | 'booking'
export const SERVICES: Service[] = ['delivery', 'pickup', 'dine_in', 'booking']
export type ServiceState = { is_open: boolean; reopen_at: string | null; message_uz: string | null; message_ru: string | null }
export type Ordering = Record<Service, ServiceState>

const OPEN: ServiceState = { is_open: true, reopen_at: null, message_uz: null, message_ru: null }
export const ALL_OPEN: Ordering = { delivery: OPEN, pickup: OPEN, dine_in: OPEN, booking: OPEN }
const REFRESH_MS = 60_000

const line = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null)
export function toOrdering(raw: unknown): Ordering {
  const box = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const one = (key: Service): ServiceState => {
    const s = (box[key] && typeof box[key] === 'object' ? box[key] : {}) as Record<string, unknown>
    const at = typeof s.reopen_at === 'string' && !Number.isNaN(Date.parse(s.reopen_at)) ? s.reopen_at : null
    // Время открытия уже прошло — сервер открыл услугу сам, даже если ответ у нас старый.
    if (s.is_open !== false || (at && Date.parse(at) <= Date.now())) return OPEN
    return { is_open: false, reopen_at: at, message_uz: line(s.message_uz), message_ru: line(s.message_ru) }
  }
  return { delivery: one('delivery'), pickup: one('pickup'), dine_in: one('dine_in'), booking: one('booking') }
}

let state: Ordering = ALL_OPEN
let asked = 0
let running: Promise<Ordering> | null = null
const listeners = new Set<() => void>()
const same = (a: Ordering, b: Ordering) => JSON.stringify(a) === JSON.stringify(b)

/** Спросить сервер заново. Несколько вызовов подряд сливаются в один запрос. */
export function refreshOrdering(): Promise<Ordering> {
  running ??= api<unknown>('/ordering')
    .then(toOrdering, () => ALL_OPEN)
    .then((next) => {
      asked = Date.now()
      running = null
      if (!same(state, next)) {
        state = next
        listeners.forEach((fn) => fn())
      }
      return state
    })
  return running
}

const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

export function useOrdering(): Ordering {
  const ordering = useSyncExternalStore(subscribe, () => state, () => ALL_OPEN)
  useEffect(() => {
    const check = () => document.visibilityState === 'visible' && Date.now() - asked > 5_000 && void refreshOrdering()
    check()
    const timer = setInterval(check, REFRESH_MS)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
    }
  }, [])
  // К назначенному времени услуга открывается сама — переспросим сразу после него.
  const next = Math.min(...SERVICES.map((key) => (ordering[key].reopen_at ? Date.parse(ordering[key].reopen_at!) : Infinity)))
  useEffect(() => {
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => void refreshOrdering(), Math.min(Math.max(next - Date.now(), 0) + 1_500, 2_000_000_000))
    return () => clearTimeout(timer)
  }, [next])
  return ordering
}

type Words = { closed: string; reopen: (time: string) => string }
/** Подпись под остановленной услугой: причина от кафе (или «Временно недоступно») и когда откроется. */
export function closedText(s: ServiceState, lang: Locale, words: Words) {
  const why = (lang === 'ru' ? s.message_ru : s.message_uz) || words.closed
  if (!s.reopen_at) return why
  const today = formatMoment(s.reopen_at, lang).split(',')[0] === formatMoment(new Date().toISOString(), lang).split(',')[0]
  return `${why.replace(/[.!…]+$/, '')}. ${words.reopen(formatMoment(s.reopen_at, lang, !today))}`
}

/** Сервер отказал, потому что услугу остановили, пока гость заполнял форму. */
export const isClosedError = (err: unknown) => err instanceof ApiError && err.status === 400 && err.code === 'OrderingClosed'
/**
 * Текст такого отказа. Сервер пишет причину по-узбекски; для русской страницы берём её из свежего GET /ordering.
 * Заодно обновляет состояние: форма сразу покажет услугу остановленной.
 */
export async function closedErrorText(err: ApiError, service: Service, lang: Locale, words: Words) {
  const fresh = await refreshOrdering()
  if (!fresh[service].is_open) return closedText(fresh[service], lang, words)
  return lang === 'uz' && err.message ? err.message : words.closed
}
