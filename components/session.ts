'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { api, ApiError, type Address, type CustomerProfile, type Order, type RequestOptions } from '@/lib/api'
import { phoneDigits } from '@/lib/format'
import { distance } from '@/lib/geo'
import { forgetCustomer, saveCustomer } from './fields'

/**
 * Гость входит один раз по коду из Telegram, и этот браузер помнит его 30 дней.
 * Вместе с токеном храним профиль, чтобы имя и адреса появлялись сразу, без ожидания сервера.
 */
export type Session = { token: string; expires: number; refreshed: number; phone: string; name: string; addresses: Address[] }

const KEY = 'mondi-customer-token'
const DAY = 86_400_000
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((fn) => fn())
let raw: string | null = null
let parsed: Session | null = null

export function getSession(): Session | null {
  let next = raw
  try {
    next = localStorage.getItem(KEY)
  } catch {
    /* хранилище закрыто — помним до закрытия страницы */
  }
  if (next !== raw) {
    raw = next
    try {
      parsed = next ? JSON.parse(next) : null
    } catch {
      parsed = null
    }
  }
  return parsed && parsed.expires > Date.now() ? parsed : null
}

export function setSession(session: Session | null) {
  parsed = session
  raw = session && JSON.stringify(session)
  try {
    if (raw) localStorage.setItem(KEY, raw)
    else localStorage.removeItem(KEY)
  } catch {
    /* приватный режим */
  }
  emit()
}

const subscribe = (fn: () => void) => {
  listeners.add(fn)
  // Вошли или вышли в соседней вкладке — здесь должно быть то же самое.
  window.addEventListener('storage', fn)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', fn)
  }
}
export const useSession = () => useSyncExternalStore(subscribe, getSession, () => null)

/* ---------- окно входа: одно на весь сайт ---------- */

type Ask = { again: boolean; answer: Promise<Session | null>; done: (session: Session | null) => void }
let ask: Ask | null = null

/** Просит войти и ждёт. Уже вошёл — отвечает сразу, закрыл окно — вернёт null. again: сессия закончилась. */
export function login(again = false): Promise<Session | null> {
  const now = getSession()
  if (now?.name) return Promise.resolve(now)
  if (ask) return ask.answer
  let done!: Ask['done']
  const answer = new Promise<Session | null>((resolve) => (done = resolve))
  ask = {
    again,
    answer,
    done: (session) => {
      ask = null
      emit()
      done(session)
    },
  }
  emit()
  return answer
}
export const useLoginAsk = () => useSyncExternalStore(subscribe, () => ask, () => null)

/* ---------- вход через Telegram: гость уходит со страницы и возвращается ---------- */

/** Что помним, пока гость в Telegram: метку запроса и страницу, на которую его вернуть. */
export const TG_KEY = 'mondi-tg-login'
/** Просьба открыть окно входа после возврата: «open» — просто открыть, «failed» — Telegram не сработал. */
const RESUME_KEY = 'mondi-login-open'
let note = false

export function askLoginAfterReturn(failed = false) {
  try {
    sessionStorage.setItem(RESUME_KEY, failed ? 'failed' : 'open')
  } catch {
    /* приватный режим */
  }
}

/** Вернулись из Telegram без входа или без имени: открываем окно входа на той же странице. */
export function resumeLogin() {
  let wanted: string | null = null
  try {
    wanted = sessionStorage.getItem(RESUME_KEY)
    sessionStorage.removeItem(RESUME_KEY)
  } catch {
    /* приватный режим */
  }
  if (!wanted) return
  note = wanted === 'failed'
  void login().finally(() => (note = false))
}
/** Через Telegram войти не вышло: окно входа подскажет войти по коду. */
export const telegramFailed = () => note

/* ---------- запросы от имени гостя ---------- */

/** Запрос с токеном. Сессия закрыта — забываем её и открываем окно входа. */
export async function authed<T>(path: string, options: Omit<RequestOptions, 'token'> = {}): Promise<T> {
  const used = getSession()
  if (!used) {
    void login(true)
    throw new ApiError(401, '')
  }
  try {
    return await api<T>(path, { ...options, token: used.token })
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401) throw err
    const now = getSession()
    // Пока ждали ответ, токен продлили: повторяем с новым.
    if (now && now.token !== used.token) return api<T>(path, { ...options, token: now.token })
    setSession(null)
    void login(true)
    throw err
  }
}

const applyProfile = (me: CustomerProfile) => {
  const s = getSession()
  if (!s) return
  const addresses = (me.addresses ?? []).map((a) => ({ ...a, lat: Number(a.lat), lng: Number(a.lng) }))
  setSession({ ...s, phone: phoneDigits(me.phone), name: me.full_name ?? '', addresses })
}

/** Запоминает вход. Возвращает обещание: профиль (имя, адреса) дочитан — кому важно, тот дождётся. */
export const enter = (token: string, expiresIn: number, customer: { phone: string; full_name: string | null }) => {
  const phone = phoneDigits(customer.phone)
  setSession({ token, expires: Date.now() + expiresIn * 1000, refreshed: Date.now(), phone, name: customer.full_name ?? '', addresses: [] })
  saveCustomer({ phone })
  return loadProfile().catch(() => {})
}

export const loadProfile = async () => applyProfile(await authed<CustomerProfile>('/customer/me'))

export async function saveName(name: string) {
  await authed('/customer/me', { method: 'PUT', body: { full_name: name } })
  const s = getSession()
  if (s) setSession({ ...s, name })
}

/** Гость и его свежий профиль: адрес мог появиться на другом устройстве. */
export function useAccount() {
  const session = useSession()
  const inside = Boolean(session)
  useEffect(() => {
    if (inside) void loadProfile().catch(() => {})
  }, [inside])
  return session
}

/** Раз в день продлеваем вход ещё на 30 дней. */
export async function refreshSession() {
  const s = getSession()
  if (!s || Date.now() - s.refreshed < DAY) return
  // Отмечаем сразу, чтобы соседняя вкладка не сделала того же.
  setSession({ ...s, refreshed: Date.now() })
  try {
    const r = await authed<{ customer_token: string; expires_in?: number }>('/customer/session/refresh', { method: 'POST' })
    const now = getSession()
    if (now) setSession({ ...now, token: r.customer_token, expires: Date.now() + (r.expires_in ?? 30 * 86_400) * 1000 })
  } catch {
    const now = getSession()
    if (now) setSession({ ...now, refreshed: s.refreshed })
  }
}

/** Выход. С этого устройства — всегда; со всех — только если сервер подтвердил, иначе гость зря успокоится. */
export async function logout(all = false) {
  const s = getSession()
  if (s) {
    const request = api('/customer/logout', { method: 'POST', body: all ? { all: true } : {}, token: s.token })
    await (all ? request : request.catch(() => {}))
  }
  setSession(null)
  forgetCustomer()
  forgetOrders()
}

/* ---------- адреса ---------- */

export const MAX_ADDRESSES = 10
export type NewAddress = Omit<Address, 'id'>

/** Сохраняет адрес и возвращает его. Такой уже есть — второй не заводим. */
export async function addAddress(next: NewAddress): Promise<Address | undefined> {
  const same = () =>
    getSession()?.addresses.findLast((a) => a.address.trim().toLowerCase() === next.address.toLowerCase() && distance(a, next) < 0.1)
  const known = same()
  if (known) return known
  await authed('/customer/addresses', { method: 'POST', body: next })
  await loadProfile()
  return same()
}

/* ---------- последние заказы с этого устройства ---------- */

// Ссылка на отслеживание работает без кода, поэтому помним последние заказы гостя.
const RECENT_KEY = 'mondi-orders'
export type Recent = { id: number; token: string; at: string }

export function recentOrders(): Recent[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export function forgetOrders() {
  try {
    localStorage.removeItem(RECENT_KEY)
  } catch {
    /* приватный режим */
  }
}

export function rememberOrder(order: Order) {
  try {
    const rest = recentOrders().filter((x) => x.id !== order.id)
    localStorage.setItem(RECENT_KEY, JSON.stringify([{ id: order.id, token: order.track_token, at: order.createdAt }, ...rest].slice(0, 5)))
  } catch {
    /* приватный режим */
  }
}

/* ---------- обратный отсчёт ---------- */

/** Сколько секунд осталось. start(60) запускает отсчёт. */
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
