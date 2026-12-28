'use client'

import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { MotionConfig } from 'motion/react'
import { getDict, type Dict, type Locale } from '@/lib/i18n'
import { CartProvider } from './cart'
import { refreshSession, resumeLogin, useLoginAsk } from './session'
import type { Season } from '@/lib/season'
import { track } from '@/lib/track'
import { SeasonProvider } from './season'

const LoginDialog = dynamic(() => import('./Verify').then((m) => m.LoginDialog), { ssr: false })

/* ---------- язык ---------- */

const I18nContext = createContext<{ lang: Locale; t: Dict } | null>(null)

export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n: нет провайдера')
  return ctx
}

/* ---------- прокрутка ---------- */

// Прокрутка родная, браузерная: она идёт отдельно от JavaScript и не дёргается,
// даже когда страница занята. Раньше её вёл скрипт, и на слабых телефонах он не успевал.

export const lockScroll = (locked: boolean) => document.documentElement.classList.toggle('is-locked', locked)

/** Высота липкой шапки — чтобы заголовок раздела не прятался под ней. */
const headerOffset = () => -((document.querySelector('.header') as HTMLElement | null)?.offsetHeight ?? 72) - 12

export function scrollToId(id: string, offset = headerOffset(), immediate = false) {
  const el = document.getElementById(id)
  if (!el) return
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY + offset), behavior: immediate || calm ? 'instant' : 'smooth' })
}

/** В браузерах без scroll-анимаций CSS (iOS до 26) блоки проявляются один раз, когда доезжают до экрана. */
function RevealFallback() {
  const pathname = usePathname()
  useEffect(() => {
    if (CSS.supports('animation-timeline: view()') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const io = new IntersectionObserver((entries) => {
      for (const { isIntersecting, boundingClientRect, target } of entries) {
        if (!isIntersecting) continue
        io.unobserve(target)
        // Уже видимое при открытии страницы не трогаем, чтобы оно не мигнуло.
        if (boundingClientRect.top < window.innerHeight * 0.8) continue
        const title = target.matches('.mask--scroll')
        const el = title ? target.firstElementChild! : target
        el.animate(title ? { transform: ['translateY(105%)', 'none'] } : { opacity: [0, 1], transform: ['translateY(32px)', 'none'] }, { duration: 800, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
      }
    })
    document.querySelectorAll('.reveal, .mask--scroll').forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [pathname])
  return null
}

/** Считает открытые страницы для отчёта посещений. Адрес запоминаем, чтобы одна страница не ушла дважды. */
function VisitCounter() {
  const pathname = usePathname()
  const sent = useRef('')
  useEffect(() => {
    if (sent.current === pathname) return
    sent.current = pathname
    track({ type: 'page' })
  }, [pathname])
  return null
}

/** Следит за входом на всех страницах: продлевает его и показывает окно, когда оно нужно. */
function SessionKeeper() {
  const ask = useLoginAsk()
  useEffect(() => {
    void refreshSession()
    resumeLogin()
  }, [])
  return ask && <LoginDialog />
}

export function Providers({ lang, season, children }: { lang: Locale; season: Season; children: ReactNode }) {
  const value = useMemo(() => ({ lang, t: getDict(lang) }), [lang])
  return (
    <I18nContext.Provider value={value}>
      <MotionConfig reducedMotion="user">
        <RevealFallback />
        <VisitCounter />
        <SeasonProvider season={season}>
          <CartProvider>
            {children}
            <SessionKeeper />
          </CartProvider>
        </SeasonProvider>
      </MotionConfig>
    </I18nContext.Provider>
  )
}
