'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import images from '@/data/images.json'
import { api, API_URL, ApiError, errorText, query, type Order, type Reservation } from '@/lib/api'
import { formatPhone, normalize, phoneDigits } from '@/lib/format'
import type { Locale } from '@/lib/i18n'
import type { Live } from './live'
import type { PanelText } from './text'

/** COURIER — старые заблокированные учётки: доставку ведёт Tez Yetkaz, новых курьеров не создают. */
export type Role = 'SUPER_ADMIN' | 'ADMIN' | 'OPERATOR' | 'COURIER'
export type Staff = { id: number; name: string; phone: string; role: Role; is_active?: boolean }

type Named = string | { name?: string; full_name?: string } | null | undefined
export type StaffOrder = Order & {
  source?: string
  customer_name?: string
  customer_phone?: string
  customer?: { full_name?: string; phone?: string } | null
  /** Что с заказом у Tez Yetkaz. Пусто, пока заказ не подтверждён или он не на доставку. */
  dispatch?: Dispatch | null
  allowed_statuses?: Order['status'][]
  history?: Array<{ id?: number; status: Order['status']; changed_by?: Named; admin?: Named; note?: string | null; createdAt: string }>
}
export type Dispatch = {
  status: 'queued' | 'sending' | 'sent' | 'failed' | 'not_configured' | 'cancelled'
  attempts?: number
  last_error?: string | null
  external_id?: string | null
  cancel_state?: string | null
  /** Когда заказ уйдёт партнёру: у заказа ко времени это позже подтверждения. */
  next_attempt_at?: string | null
  /** Этап у Tez Yetkaz и сколько минут осталось курьеру. */
  partner_status?: 'new' | 'assigned' | 'onway' | 'delivered' | 'cancelled' | null
  eta_min?: number | null
  courier_name?: string | null
  courier_phone?: string | null
}
/** Сотрудник, который добавил бронь или посадил гостя. Сервер определяет его по входу сам. */
export type Actor = { id: number; name: string; role: Role }
export type StaffReservation = Reservation & {
  customer_name?: string; customer_phone?: string; full_name?: string; customer?: { full_name?: string; phone?: string } | null; staff_note?: string | null
  /** Откуда бронь: гость с сайта или сотрудник вручную. У записей сотрудника до 25.12.2026 created_by пуст. */
  /** Сколько человек пришло на самом деле; null — не считали. В guests — сколько указали в брони. */
  guests_came?: number | null
  /** Когда гость сел и когда ушёл на самом деле. У записей до 30.12.2026 пусто: время не записывали. */
  seated_at?: string | null; left_at?: string | null
  source?: 'site' | 'staff' | 'tablet' | null; created_by?: Actor | null; seated_by?: Actor | null
}

export const guestName = (x: StaffOrder | StaffReservation) => x.customer_name ?? x.customer?.full_name ?? ('full_name' in x ? x.full_name : '') ?? ''
/** Имя гостя в брони. Стол, занятый оператором без имени, сервер подписывает «Mehmon» — показываем своё слово на языке панели. */
export const bookingGuest = (r: StaffReservation, spare: string) => (guestName(r) && guestName(r) !== 'Mehmon' ? guestName(r) : spare)
/** Дольше трёх часов — скорее всего, стол забыли освободить. */
export const LONG_STAY = 180
/** Сколько минут гость сидит (или просидел); null — точного времени нет. */
export const stayMinutes = (r: StaffReservation, now: number) => {
  const end = r.status === 'seated' ? now : r.left_at ? Date.parse(r.left_at) : NaN
  const m = Math.floor((end - Date.parse(r.seated_at ?? '')) / 60_000)
  return Number.isNaN(m) ? null : Math.max(0, m)
}
export const guestPhone = (x: StaffOrder | StaffReservation) => x.customer_phone ?? x.customer?.phone ?? ''
export const person = (x: Named) => (typeof x === 'string' ? x : (x?.name ?? x?.full_name ?? ''))
export const prettyPhone = (phone: string) => (phone ? `+998 ${formatPhone(phoneDigits(phone))}` : '')
/** Сколько броней просим за один запрос (больше 100 сервер не отдаёт). */
export const BOOKINGS_AT_ONCE = 100
/** Порядок блюд и категорий в меню. */
export const bySort = (a: { sort?: number | null; id: number }, b: { sort?: number | null; id: number }) => (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id
export const telHref = (phone: string) => `tel:+998${phoneDigits(phone)}`

type Call = <T>(path: string, options?: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown }) => Promise<T>
type PanelValue = {
  t: PanelText
  lang: Locale
  me: Staff
  call: Call
  /** Скачать файл отчёта: ссылкой нельзя, серверу нужен токен сотрудника. */
  download: (path: string, filename: string) => Promise<void>
  say: (message: string, bad?: boolean) => void
  /** Заказы в работе: их опрашивает Office, а показывают доска и поиск. */
  orders: StaffOrder[] | null
  /** Открыть заказ поверх любого раздела. */
  openOrder: (id: number) => void
  /** Растёт после каждого изменения заказа: списки перечитывают себя. */
  version: number
  refresh: () => void
  live: Live
}

const PanelContext = createContext<PanelValue | null>(null)
export const PanelProvider = PanelContext.Provider
export function usePanel() {
  const value = useContext(PanelContext)
  if (!value) throw new Error('usePanel вне панели')
  return value
}

/** Запрос с токеном сотрудника. 401 — токен больше не действует, возвращаем на вход. */
export function makeCall(token: string, onExpired: () => void): Call {
  return async (path, options) => {
    try {
      return await api(path, { ...options, token })
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onExpired()
      throw err
    }
  }
}

/** Файл с токеном сотрудника. Берём blob, а не текст: иначе пропадёт знак в начале файла и Excel испортит кириллицу. */
export function makeDownload(token: string, onExpired: () => void) {
  return async (path: string, filename: string) => {
    const res = await fetch(API_URL + path, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }).catch(() => null)
    if (res?.status === 401) onExpired()
    if (!res?.ok) throw new ApiError(res?.status ?? 0, '')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(await res.blob())
    link.download = filename
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
  }
}

/**
 * Тикает и в свёрнутой вкладке: обычный setInterval браузер там замедляет до раза в минуту,
 * и оператор не услышал бы новый заказ. Таймер внутри Worker не замедляется.
 */
export function useTicker(ms: number, fn: () => void) {
  const latest = useRef(fn)
  useEffect(() => {
    latest.current = fn
  })
  useEffect(() => {
    latest.current()
    try {
      const url = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: 'text/javascript' }))
      const worker = new Worker(url)
      worker.onmessage = () => latest.current()
      return () => {
        worker.terminate()
        URL.revokeObjectURL(url)
      }
    } catch {
      const timer = setInterval(() => latest.current(), ms)
      return () => clearInterval(timer)
    }
  }, [ms])
}

// Первые ответы для разделов, которые ещё не открывали: раздел появляется сразу с содержимым.
const warmed = new Map<string, unknown>()
export const warm = (key: string, data: unknown) => void warmed.set(key, data)
export const forgetWarm = () => warmed.clear()
/** Брони «в работе»: ждут ответа, подтверждены или гость уже сидит за столом. */
export const WORK_STATUSES = 'pending,confirmed,seated'
/** Что раздел запрашивает первым делом. */
export const FIRST = {
  archive: () => '/staff/orders' + query({ page: 1 }),
  bookings: () => '/reservations' + query({ status: WORK_STATUSES, from: cafeDay(), page: 1, limit: BOOKINGS_AT_ONCE }),
  customers: () => '/customer' + query({ page: 1 }),
  stats: () => '/staff/orders/stats' + query({ from: cafeDay(), to: cafeDay() }),
}

/**
 * Загрузка с опросом: последний удачный ответ остаётся на экране, если связь пропала.
 * busy — на экране ответ на прошлый вопрос (сменили фильтр); тихое обновление им не считается.
 */
export function useLoad<T>(load: () => Promise<T>, key: string, everyMs = 0) {
  const { lang } = usePanel()
  const [data, setData] = useState<T | null>(() => (warmed.get(key.split('#')[0]) as T | undefined) ?? null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(data === null)
  const shown = useRef(data === null ? '' : key.split('#')[0])
  const run = useRef(0)
  const latest = useRef(load)
  useEffect(() => {
    latest.current = load
  })
  const question = useRef(key)
  const reload = useCallback(async () => {
    const id = ++run.current
    const asked = question.current
    try {
      const next = await latest.current()
      if (id !== run.current) return
      shown.current = asked
      setData(next)
      setError('')
    } catch (err) {
      if (id === run.current) setError(errorText(err, lang))
    } finally {
      if (id === run.current) setBusy(false)
    }
  }, [lang])
  useEffect(() => {
    question.current = key.split('#')[0]
    setBusy(shown.current !== question.current)
    void reload()
    if (!everyMs) return
    const timer = setInterval(reload, everyMs)
    return () => clearInterval(timer)
  }, [reload, key, everyMs])
  return { data, setData, error, busy, reload }
}

/* ---------- мелочи ---------- */

/** Сегодняшняя дата кафе со сдвигом в днях: «2026-12-16». */
export const cafeDay = (shift = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date(Date.now() + shift * 86_400_000))

/** Обратный отсчёт до конца блокировки входа. */
export function useCountdown() {
  const [until, setUntil] = useState(0)
  const [left, setLeft] = useState(0)
  useEffect(() => {
    if (!until) return
    const tick = () => {
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000))
      setLeft(s)
      if (!s) setUntil(0)
    }
    tick()
    const timer = setInterval(tick, 500)
    return () => clearInterval(timer)
  }, [until])
  return [left, (seconds: number) => setUntil(Date.now() + seconds * 1000)] as const
}

/** Значение, которое «догоняет» ввод: поиск уходит на сервер, когда человек перестал печатать. */
export function useLater<T>(value: T, ms = 350) {
  const [later, setLater] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setLater(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return later
}

/** В поиске по гостям «90 123» и «901 23» — одно и то же, а backend ищет подряд идущие цифры. */
export const searchTerm = (text: string) => (/^[+\d\s()-]+$/.test(text.trim()) ? text.replace(/\D/g, '').replace(/^998(?=\d{3})/, '') : text.trim())

const haystack = (o: StaffOrder) => normalize([o.id, guestName(o), guestPhone(o), o.address, o.comment, ...(o.items ?? []).map((x) => x.name)].join(' '))
/** Подходит ли заказ под строку поиска: слова можно писать в любом порядке. */
export function matchOrder(o: StaffOrder, text: string) {
  const term = normalize(text).replace(/[№#]/g, '')
  if (!term) return true
  const hay = haystack(o)
  const digits = searchTerm(text)
  if (/^\d+$/.test(digits)) return String(o.id).startsWith(digits) || guestPhone(o).includes(digits) || hay.includes(term)
  return term.split(/\s+/).every((word) => hay.includes(word))
}

/** Лёгкая копия фото, а если её нет — оригинал с backend. */
export const photoUrl = (file?: string | null) => (file ? ((images as Record<string, { src: string }>)[file]?.src ?? `${API_URL.replace(/\/api$/, '')}/${encodeURIComponent(file)}`) : '')

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/**
 * Переход в раздел. Все разделы уже в браузере, серверу сказать нечего — меняем только адрес.
 * Next следит за history сам: usePathname и кнопка «Назад» работают как обычно.
 */
export function goTo(href: string) {
  window.history.pushState(null, '', href)
  window.scrollTo(0, 0)
}

/** Разовое поручение из адреса («?new=dish»): выполняем и убираем, чтобы кнопка «Назад» его не повторила. */
export function useOrderFromUrl(name: string, run: (value: string) => void) {
  const value = useSearchParams().get(name)
  const path = usePathname()
  const latest = useRef(run)
  useEffect(() => {
    latest.current = run
  })
  useEffect(() => {
    if (value === null) return
    latest.current(value)
    window.history.replaceState(null, '', path)
  }, [value, path])
}
