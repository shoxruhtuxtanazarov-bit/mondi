'use client'

import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { BACKDROP_VARS, backdropColors, backdropVars, EXTRA_KEY, isTheme, loadSeason, THEME_NAMES, THEMES, type Season } from '@/lib/season'
import { useI18n } from './app'
import { Icon } from './ui'

const FX_KEY = 'mondi-fx'
const PREVIEW_KEY = 'mondi-theme-preview'
const BASE: Season = { theme: 'default', effect: null, greeting: null, why: 'season', background: null, toys: [] }
// Как часто открытая вкладка перечитывает тему, когда гость к ней возвращается.
const RECHECK_MS = 2 * 60_000

type Value = { season: Season; preview: boolean; fx: boolean; canMove: boolean; setFx: (on: boolean) => void; endPreview: () => void }
const SeasonContext = createContext<Value>({ season: BASE, preview: false, fx: false, canMove: false, setFx: () => {}, endPreview: () => {} })
export const useSeason = () => useContext(SeasonContext)

// Маленькое хранилище поверх localStorage и sessionStorage: React узнаёт о переменах, а сервер всегда видит «пусто».
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  addEventListener('storage', fn)
  return () => {
    listeners.delete(fn)
    removeEventListener('storage', fn)
  }
}
const read = (store: 'local' | 'session', key: string) => {
  try {
    return (store === 'local' ? localStorage : sessionStorage).getItem(key)
  } catch {
    return null
  }
}
const write = (store: 'local' | 'session', key: string, value: string | null) => {
  try {
    const box = store === 'local' ? localStorage : sessionStorage
    if (value === null) box.removeItem(key)
    else box.setItem(key, value)
  } catch {
    // Хранилище закрыто (частный режим) — выбор живёт до перезагрузки.
  }
  listeners.forEach((fn) => fn())
}
const useStored = (store: 'local' | 'session', key: string) => useSyncExternalStore(subscribe, () => read(store, key), () => null)
const useReducedMotion = () =>
  useSyncExternalStore(
    (fn) => {
      const media = matchMedia('(prefers-reduced-motion: reduce)')
      media.addEventListener('change', fn)
      return () => media.removeEventListener('change', fn)
    },
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => true,
  )

/**
 * Тема сайта. Сервер уже выбрал её по календарю и настройкам из панели и поставил на страницу — здесь только эффект и предпросмотр.
 * Предпросмотр: админ открывает сайт из панели с ?theme=navruz и видит тему на всех страницах, пока не закроет плашку.
 */
export function SeasonProvider({ season: built, children }: { season: Season; children: ReactNode }) {
  const path = usePathname()
  // Страница собрана заранее и может помнить вчерашнюю тему. Настоящую спрашиваем у сервера при открытии
  // и когда гость возвращается на вкладку: тема, сохранённая в панели, видна сразу, а не через несколько минут.
  const [live, setLive] = useState<Season | null>(null)
  useEffect(() => {
    let off = false
    let at = 0
    const check = () => {
      if (document.hidden || Date.now() - at < RECHECK_MS) return
      at = Date.now()
      // Тема не изменилась — ничего не трогаем: лишняя перерисовка перезапустила бы снег и украшения.
      void loadSeason().then((next) => !off && next && setLive((now) => (JSON.stringify(now ?? built) === JSON.stringify(next) ? now : next)))
    }
    check()
    // Панель в соседней вкладке сохранила свой фон или игрушки — показываем их без перезагрузки.
    const stored = (e: StorageEvent) => e.key === EXTRA_KEY && ((at = 0), check())
    document.addEventListener('visibilitychange', check)
    addEventListener('storage', stored)
    return () => {
      off = true
      document.removeEventListener('visibilitychange', check)
      removeEventListener('storage', stored)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const fromServer = live ?? built
  // Адрес с ?theme= запоминаем на время вкладки: при переходе по сайту параметр пропадает, а предпросмотр должен остаться.
  useEffect(() => {
    const asked = new URLSearchParams(location.search).get('theme')
    if (isTheme(asked)) write('session', PREVIEW_KEY, asked)
  }, [path])
  const asked = useStored('session', PREVIEW_KEY)
  const fxOff = useStored('local', FX_KEY) === 'off'
  const still = useReducedMotion()

  const value = useMemo<Value>(() => {
    const preview = isTheme(asked)
    // Предпросмотр показывает тему как есть, со своим фоном и игрушками кафе: так админ видит её целиком.
    const season: Season = preview ? { theme: asked, effect: THEMES[asked].effect, greeting: THEMES[asked].greeting ?? null, why: 'manual', background: fromServer.background, toys: fromServer.toys } : fromServer
    return {
      season,
      preview,
      canMove: !still,
      fx: Boolean(season.effect) && !still && !fxOff,
      setFx: (on) => write('local', FX_KEY, on ? null : 'off'),
      endPreview: () => {
        write('session', PREVIEW_KEY, null)
        const url = new URL(location.href)
        url.searchParams.delete('theme')
        history.replaceState(history.state, '', url)
      },
    }
  }, [asked, fromServer, fxOff, still])

  // Цвета темы живут на <html>: сервер ставит их сразу, предпросмотр меняет на лету.
  const theme = value.season.theme
  const backdrop = value.season.background
  const backdropKey = backdrop ? `${backdrop.from}${backdrop.to}` : ''
  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    for (const name of BACKDROP_VARS) root.style.removeProperty(name)
    for (const [name, color] of Object.entries(backdropVars(backdrop))) root.style.setProperty(name, color)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', backdrop ? backdropColors(backdrop).bar : THEMES[theme].bar)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, backdropKey])

  return (
    <SeasonContext.Provider value={value}>
      {children}
      {value.fx && value.season.effect && <Fx key={value.season.effect} effect={value.season.effect} />}
      {value.preview && <PreviewBar />}
    </SeasonContext.Provider>
  )
}

/** Холст с эффектом. Код эффекта догружается, когда браузер свободен: на скорость открытия страницы он не влияет. */
function Fx({ effect }: { effect: NonNullable<Season['effect']> }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [on, setOn] = useState(false)
  useEffect(() => {
    let stop = () => {}
    let off = false
    const start = () =>
      void import('./seasonFx').then(({ runFx }) => {
        if (off || !ref.current) return
        stop = runFx(ref.current, effect)
        setOn(true)
      })
    const idle = window.requestIdleCallback ? window.requestIdleCallback(start, { timeout: 2500 }) : window.setTimeout(start, 900)
    return () => {
      off = true
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle)
      else clearTimeout(idle)
      stop()
    }
  }, [effect])
  return <canvas ref={ref} className={`season-fx${on ? ' is-on' : ''}`} aria-hidden="true" />
}

function PreviewBar() {
  const { t, lang } = useI18n()
  const { season, endPreview } = useSeason()
  return (
    <div className="season-preview" role="status">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 12s3.600-7 10-7 10 7 10 7-3.600 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
      </svg>
      <span>
        {t.season.preview}: <b>{THEME_NAMES[season.theme][lang]}</b>
      </span>
      <button type="button" onClick={endPreview} aria-label={t.season.close} title={t.season.close}>
        <Icon name="close" size={16} />
      </button>
    </div>
  )
}

/** Поздравление на первом экране: «С Новым годом!». */
export function Greeting() {
  const { lang } = useI18n()
  const { season } = useSeason()
  if (!season.greeting) return null
  return (
    <p className="hero__greet">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2l1.9 6.1L20 10l-6.1 1.9L12 18l-1.900-6.100L4 10l6.100-1.900zM19 15l.9 2.600 2.600.9-2.600.9L19 22l-.9-2.600-2.600-.9 2.600-.9z" />
      </svg>
      {season.greeting[lang]}
    </p>
  )
}

/** Кнопка в подвале: гость может выключить снег и лепестки. Выбор запоминается в его браузере. */
export function FxToggle() {
  const { t } = useI18n()
  const { season, fx, canMove, setFx } = useSeason()
  if (!season.effect || !canMove) return null
  return (
    <button type="button" className="footer__fx" aria-pressed={fx} onClick={() => setFx(!fx)}>
      {fx ? t.season.fxOff : t.season.fxOn}
    </button>
  )
}
