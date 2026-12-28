'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Box, Button, HStack, IconButton, Popover, Portal, Slider, Stack, Switch, Text } from '@chakra-ui/react'
import { BellRing, Monitor, Play, Volume1, Volume2, VolumeX, WifiOff } from 'lucide-react'
import type { Socket } from 'socket.io-client'
import { API_URL } from '@/lib/api'
import { usePanel } from './core'

/* ---------- сокет (ТЗ, B8) ---------- */

/** Событие — только сигнал «что-то изменилось»: телефона, адреса и блюд в нём нет, их берём через REST. */
export type LiveEvents = {
  ready: { id: number; role: string }
  'order:new': { id: number; total?: number; customer_name?: string }
  'order:updated': { id: number; reason?: string }
  'reservation:new': { id: number; guests?: number; customer_name?: string }
  'reservation:updated': { id: number }
  /** Приём заказов остановили или открыли: в событии ничего нет, состояние берём через REST. */
  'ordering:updated': Record<string, never>
}
type Name = keyof LiveEvents
const NAMES: Name[] = ['ready', 'order:new', 'order:updated', 'reservation:new', 'reservation:updated', 'ordering:updated']
export type Live = { connected: boolean; on: <K extends Name>(name: K, fn: (data: LiveEvents[K]) => void) => () => void }

/** Одно соединение на всю панель. Библиотеку грузим после входа: на странице входа она не нужна. */
export function useLive(token: string | null, onExpired: () => void): Live {
  const [connected, setConnected] = useState(false)
  const listeners = useRef(new Map<Name, Set<(data: never) => void>>())
  const expired = useRef(onExpired)
  useEffect(() => {
    expired.current = onExpired
  })

  useEffect(() => {
    if (!token) return
    let socket: Socket | null = null
    let again: ReturnType<typeof setTimeout> | undefined
    let closed = false
    const later = (ms: number) => {
      clearTimeout(again)
      again = setTimeout(() => socket?.connect(), ms)
    }
    const leave = () => {
      closed = true
      clearTimeout(again)
      socket?.disconnect()
      setConnected(false)
    }
    void import('socket.io-client').then(({ io }) => {
      if (closed) return
      socket = io(`${new URL(API_URL).origin}/staff`, { auth: { token }, transports: ['websocket', 'polling'] })
      socket.on('session:expired', () => (leave(), expired.current()))
      socket.on('connect_error', (err) => {
        setConnected(false)
        if (err.message === 'unauthorized') return leave(), expired.current()
        // Отказ самого сервера библиотека не повторяет, обрыв сети — повторяет.
        if (!socket?.active) later(10_000)
      })
      socket.on('disconnect', (reason) => {
        setConnected(false)
        // Сервер закрыл соединение сам (например, открыто больше пяти вкладок): не спорим, пробуем через минуту.
        if (reason === 'io server disconnect') later(60_000)
      })
      for (const name of NAMES) {
        socket.on(name as string, (data: unknown) => {
          if (name === 'ready') setConnected(true)
          listeners.current.get(name)?.forEach((fn) => fn(data as never))
        })
      }
    }).catch(() => {
      /* библиотека не загрузилась — остаётся опрос */
    })
    return leave
  }, [token])

  const on = useCallback<Live['on']>((name, fn) => {
    const set = listeners.current.get(name) ?? new Set()
    listeners.current.set(name, set)
    set.add(fn as (data: never) => void)
    return () => void set.delete(fn as (data: never) => void)
  }, [])
  return useMemo(() => ({ connected, on }), [connected, on])
}

/** Подписка на событие, пока компонент на экране. */
export function useLiveEvent<K extends Name>(name: K, fn: (data: LiveEvents[K]) => void) {
  const { live } = usePanel()
  const latest = useRef(fn)
  useEffect(() => {
    latest.current = fn
  })
  useEffect(() => live.on(name, (data) => latest.current(data)), [live, name])
}

/** С сокетом опрос только подстраховывает, без него — заменяет. */
export const pollEvery = (live: Live) => (live.connected ? 60_000 : 10_000)

/** Несколько событий подряд дают одно обновление. */
export function useSoon(fn: () => void, ms = 300) {
  const latest = useRef(fn)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    latest.current = fn
  })
  useEffect(() => () => clearTimeout(timer.current), [])
  return useCallback(() => {
    timer.current ??= setTimeout(() => {
      timer.current = undefined
      latest.current()
    }, ms)
  }, [ms])
}

/**
 * Что уже прозвучало. О заказе сообщают и сокет, и опрос — звоним по первому из них.
 * Первый список новым не считается: это то, что было до открытия панели.
 */
export function useHeard() {
  const heard = useRef(new Set<string>())
  const started = useRef(false)
  return useMemo(
    () => ({
      /** Пришёл список: что в нём впервые? */
      list: (keys: string[]) => {
        const fresh = keys.filter((key) => !heard.current.has(key))
        fresh.forEach((key) => heard.current.add(key))
        if (started.current) return fresh
        started.current = true
        return []
      },
      /** Пришло событие: впервые ли? */
      once: (key: string) => !heard.current.has(key) && Boolean(heard.current.add(key)),
      forget: (key: string) => void heard.current.delete(key),
    }),
    [],
  )
}

/* ---------- звук ---------- */

type Prefs = { on: boolean; volume: number; notify: boolean }
const PREFS_KEY = 'mondi-panel-sound'
const DEFAULTS: Prefs = { on: true, volume: 80, notify: false }
let prefs: Prefs | null = null
const watchers = new Set<() => void>()
function getPrefs(): Prefs {
  if (!prefs) {
    try {
      prefs = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') }
    } catch {
      prefs = DEFAULTS
    }
  }
  return prefs!
}
function setPrefs(patch: Partial<Prefs>) {
  prefs = { ...getPrefs(), ...patch }
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  } catch {
    /* приватный режим */
  }
  watchers.forEach((fn) => fn())
}
const watch = (fn: () => void) => {
  watchers.add(fn)
  return () => void watchers.delete(fn)
}
const usePrefs = () => useSyncExternalStore(watch, getPrefs, getPrefs)

let audio: AudioContext | null = null
/** Браузер разрешает звук только после нажатия на странице, поэтому вызываем и из кнопок. */
export async function unlockSound() {
  try {
    audio ??= new AudioContext()
    if (audio.state !== 'running') await Promise.race([audio.resume(), new Promise((r) => setTimeout(r, 300))])
  } catch {
    /* нет звуковой карты */
  }
  return audio?.state === 'running'
}

// [когда, частота]: заказ — две тройки вверх, бронь — короткие две ноты, тревога — три низких ноты вниз.
const TUNES = {
  order: [[0, 880], [0.22, 1109], [0.44, 1319], [1, 880], [1.22, 1109], [1.44, 1319]],
  short: [[0, 988], [0.2, 1319]],
  warn: [[0, 740], [0.3, 554], [0.6, 415], [1.2, 740], [1.5, 554], [1.8, 415]],
}
export type Tune = keyof typeof TUNES
function play(tune: Tune) {
  if (audio?.state !== 'running') return
  const start = audio.currentTime
  // Слух воспринимает громкость неравномерно: квадрат делает ползунок ровным.
  const peak = Math.max(0.0002, 0.7 * (getPrefs().volume / 100) ** 2)
  for (const [at, hz] of TUNES[tune]) {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'triangle'
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0.0001, start + at)
    gain.gain.exponentialRampToValueAtTime(peak, start + at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 0.35)
    osc.connect(gain).connect(audio.destination)
    osc.start(start + at)
    osc.stop(start + at + 0.4)
  }
}

// На Android страница не может сама показать уведомление, в Safari на iPhone его нет вовсе.
const canNotify = () => typeof Notification !== 'undefined' && !/android/i.test(navigator.userAgent)

/** Сигналы раздела: звук, вибрация и уведомление, когда вкладка не на виду. */
export function useAlarm() {
  const { on, notify } = usePrefs()
  const [allowed, setAllowed] = useState(true)
  const last = useRef(0)
  const unlock = useCallback(async () => {
    const ok = Boolean(await unlockSound())
    setAllowed(ok)
    return ok
  }, [])
  useEffect(() => {
    void unlock()
    // Иногда браузер разрешает звук с задержкой или забирает его (звонок на телефоне): кнопка должна это показать.
    const state = () => setAllowed(audio?.state === 'running')
    audio?.addEventListener('statechange', state)
    return () => audio?.removeEventListener('statechange', state)
  }, [unlock])
  // После обновления страницы браузер снова ждёт нажатия. Годится любое, искать кнопку звука не нужно.
  useEffect(() => {
    if (allowed) return
    const events = ['click', 'touchend', 'keydown'] as const
    const wake = () => void unlock()
    events.forEach((name) => window.addEventListener(name, wake))
    return () => events.forEach((name) => window.removeEventListener(name, wake))
  }, [allowed, unlock])
  const alarm = useCallback(
    async (tune: Tune, title?: string) => {
      last.current = Date.now()
      if (title && notify && document.hidden && canNotify() && Notification.permission === 'granted') {
        try {
          const note = new Notification(title, { icon: '/icon-512.png', tag: title })
          note.onclick = () => (window.focus(), note.close())
        } catch {
          /* браузер не умеет */
        }
      }
      if (!on) return
      navigator.vibrate?.([200, 100, 200])
      if (await unlock()) play(tune)
    },
    [on, notify, unlock],
  )
  return { alarm, last, blocked: on && !allowed, unlock }
}
export type Alarm = ReturnType<typeof useAlarm>

/** Кнопка звука: громкость, проверка, уведомления. Пока браузер звук не пускает — крупная и мигает. */
export function SoundButton({ sound, wide = false }: { sound: Alarm; wide?: boolean }) {
  const { t } = usePanel()
  const { on, volume, notify } = usePrefs()
  const test = async () => (await sound.unlock()) && play('order')
  if (sound.blocked) {
    return (
      <Button colorPalette="warm" rounded={wide ? 'l2' : 'full'} size={wide ? 'lg' : 'md'} w={wide ? '100%' : undefined} animation="halo 1.8s infinite" onClick={test}>
        <BellRing /> {wide ? t.soundOn : <><Text hideBelow="md">{t.soundOn}</Text><Text hideFrom="md">{t.soundShort}</Text></>}
      </Button>
    )
  }
  if (wide) return null
  const Icon = !on || !volume ? VolumeX : volume < 50 ? Volume1 : Volume2
  return (
    <Popover.Root positioning={{ placement: 'bottom-end' }} lazyMount unmountOnExit>
      <Popover.Trigger asChild>
        <IconButton variant="outline" bg="white" color={on ? 'brand.700' : 'red.600'} rounded="full" aria-label={t.sound} title={t.sound}><Icon /></IconButton>
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content w="300px" rounded="l3" shadow="lift" aria-label={t.sound}>
            <Popover.Body p="5">
              <Stack gap="5">
                <Toggle checked={on} onChange={(next) => setPrefs({ on: next })}><Volume2 size={18} /> {t.soundAlarm}</Toggle>
                {/* Подпись списком: у Chakra их столько, сколько бегунков. */}
                {/* eslint-disable-next-line jsx-a11y/aria-proptypes */}
                <Slider.Root value={[volume]} min={10} max={100} step={10} disabled={!on} aria-label={[t.volume]} onValueChange={(e) => setPrefs({ volume: e.value[0] })} onValueChangeEnd={() => void test()}>
                  <HStack justify="space-between" mb="1" fontSize="sm" color="gray.600"><Text>{t.volume}</Text><Text fontVariantNumeric="tabular-nums">{volume}%</Text></HStack>
                  <Slider.Control><Slider.Track><Slider.Range /></Slider.Track><Slider.Thumbs /></Slider.Control>
                </Slider.Root>
                <Button variant="surface" disabled={!on} onClick={() => void test()}><Play /> {t.soundTest}</Button>
                {canNotify() && (
                  <Box borderTopWidth="1px" pt="4">
                    <Toggle
                      checked={notify && Notification.permission === 'granted'}
                      onChange={async (next) => setPrefs({ notify: next && (await Notification.requestPermission()) === 'granted' })}
                    >
                      <Monitor size={18} /> {t.notify}
                    </Toggle>
                    <Text mt="1.5" fontSize="xs" color="gray.600">{Notification.permission === 'denied' ? t.notifyDenied : t.notifyHint}</Text>
                  </Box>
                )}
              </Stack>
            </Popover.Body>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  )
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (next: boolean) => void; children: React.ReactNode }) {
  return (
    <Switch.Root checked={checked} onCheckedChange={(e) => onChange(e.checked)} colorPalette="green" w="100%" justifyContent="space-between">
      <Switch.HiddenInput />
      <Switch.Label display="flex" alignItems="center" gap="2.5" fontWeight="600">{children}</Switch.Label>
      <Switch.Control><Switch.Thumb /></Switch.Control>
    </Switch.Root>
  )
}

/** «Нет мгновенной связи». Короткий обрыв не показываем: библиотека почти всегда соединяется сама. */
export function LiveLost() {
  const { t, live } = usePanel()
  const [long, setLong] = useState(false)
  useEffect(() => {
    if (live.connected) return setLong(false)
    const timer = setTimeout(() => setLong(true), 5000)
    return () => clearTimeout(timer)
  }, [live.connected])
  if (!long || live.connected) return null
  return <HStack role="status" mb="4" px="4" py="2.5" gap="2.5" rounded="l2" bg="warm.50" color="warm.800" fontSize="sm" fontWeight="600"><WifiOff size={17} /> {t.liveLost}</HStack>
}

/** Вкладка сейчас не на виду? */
export function useHidden() {
  return useSyncExternalStore(
    (fn) => {
      document.addEventListener('visibilitychange', fn)
      return () => document.removeEventListener('visibilitychange', fn)
    },
    () => document.hidden,
    () => false,
  )
}
