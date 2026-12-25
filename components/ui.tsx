'use client'

import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { motion } from 'motion/react'

export const EASE = [0.22, 1, 0.36, 1] as const

/* ---------- иконки ---------- */

const ICONS = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  minus: 'M6 12h12',
  plus: 'M12 6v12M6 12h12',
  close: 'M6 6l12 12M18 6L6 18',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.6-3.6',
  bag: 'M5 8h14l-1 12H6L5 8zM9 8V7a3 3 0 0 1 6 0v1',
  phone: 'M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z',
  pin: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
  calendar: 'M4 7h16v13H4zM4 11h16M8 4v4M16 4v4',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20a6.500 6.500 0 0 1 13 0M16 4.500a3.500 3.500 0 0 1 0 6.500M18.500 14.500a6 6 0 0 1 3 5.500',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  book: 'M4 5a2 2 0 0 1 2-2h6v16H6a2 2 0 0 0-2 2V5zM20 5a2 2 0 0 0-2-2h-6v16h6a2 2 0 0 1 2 2V5z',
  scooter: 'M5 17a2.500 2.500 0 1 0 5 0 2.500 2.500 0 0 0-5 0zM16 17a2.500 2.500 0 1 0 5 0 2.500 2.500 0 0 0-5 0zM10 17h6M3 17a5 5 0 0 1 5-5h3l1 5M14 5h3l2 9M11 12V8H7',
  walk: 'M13 4.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3zM7 22l3-7-2-3 1-5 4 1 2 4 3 1M11 12l3 3v7M9 7L6 9v3',
  table: 'M3 9h18M5 9l1.500 11M19 9l-1.500 11M12 9v11M8 20h8M6 5h12l1 4H5z',
  instagram: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM17.500 6.500h.01',
  telegram: 'M21 4L3 11l6 2.500M21 4l-3 15-9-5.500M21 4L9 13.500V19l3.500-3.500',
  map: 'M9 4l-6 2v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  cash: 'M3 7h18v10H3zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM6 10v4M18 10v4',
  card: 'M3 6h18v12H3zM3 10h18M7 15h4',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  target: 'M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM12 2v5M12 17v5M2 12h5M17 12h5',
  flame: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3.500 2.500-5 .5 1.500 1 2 2 2.500C11 9 10.500 6 12 3z',
  repeat: 'M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5',
  bolt: 'M13 3L5 13h6l-1 8 8-10h-6l1-8z',
  fork: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7M17 14c-2 0-3-2-3-5.500S15.500 3 17 3v11z',
  sushi: 'M4 10a8 3.500 0 1 0 16 0 8 3.500 0 1 0-16 0zM4 10v5c0 2 3.600 3.500 8 3.500s8-1.500 8-3.500v-5M9.500 10a2.500 1.200 0 1 0 5 0 2.500 1.200 0 1 0-5 0z',
  cake: 'M4 20h16M5 20v-7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7M5 15.500c2.300 2 4.700 2 7 0s4.700-2 7 0M12 11V7.500M12 4v.5',
  coffee: 'M5 9h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V9zM17 10.500h1.500a2.500 2.500 0 0 1 0 5H17M9 3v3M13 3v3',
  laptop: 'M5 5h14v11H5zM2 19.500h20',
  gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-4 0-5-4-2.500-4C11.500 3 12 7 12 7zM12 7c4 0 5-4 2.500-4C12.500 3 12 7 12 7z',
} as const

export type IconName = keyof typeof ICONS

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  )
}

/* ---------- появление и параллакс ---------- */

// Эти движения привязаны к прокрутке средствами CSS (animation-timeline: view()).
// Их считает видеокарта, JavaScript не участвует. Старый браузер просто покажет блок на месте.

export function Reveal({ children, delay = 0, y = 28, className = '', as: Tag = 'div' }: { children: ReactNode; delay?: number; y?: number; className?: string; as?: 'div' | 'li' | 'section' | 'article' | 'span' }) {
  return (
    <Tag className={`reveal ${className}`} style={{ '--y': `${y}px`, '--late': `${Math.round(delay * 60)}%` } as CSSProperties}>
      {children}
    </Tag>
  )
}

/** Заголовок, строки которого выезжают из-под маски. */
export function RevealTitle({ lines, className, as: Tag = 'h2' }: { lines: readonly string[]; className?: string; as?: 'h1' | 'h2' | 'h3' }) {
  return (
    <Tag className={className}>
      {lines.map((line) => (
        <span className="mask mask--scroll" key={line}>
          <span>{line}</span>
        </span>
      ))}
    </Tag>
  )
}

/** Сдвигает содержимое по вертикали, пока блок проезжает через экран. amount — в пикселях. */
export function Parallax({ children, amount = 60, className = '', rotate = 0 }: { children: ReactNode; amount?: number; className?: string; rotate?: number }) {
  return (
    <div className={`parallax ${className}`}>
      <div style={{ '--shift': `${amount}px`, '--turn': `${rotate}deg` } as CSSProperties}>{children}</div>
    </div>
  )
}

/* ---------- отдых анимаций за экраном ---------- */

/**
 * Блок ушёл с экрана — его бесконечные анимации замирают (атрибут data-away, см. globals.css), вернулся — идут дальше.
 * Невидимое движение всё равно заставляет браузер перерисовывать экран 60 раз в секунду.
 */
export function useRest(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => el.toggleAttribute('data-away', !e.isIntersecting))
    io.observe(el)
    return () => io.disconnect()
  }, [ref])
}

/* ---------- движение, привязанное к прокрутке блока ---------- */

/**
 * Вызывает draw(p), пока блок на экране; p — какая часть блока прокручена, 0…1.
 * Кадры запрашиваются только когда что-то меняется: стоит страница — стоит и работа.
 * Внутри draw меняйте только transform и opacity.
 */
export function useScrub(ref: RefObject<HTMLElement | null>, draw: (p: number) => void) {
  const latest = useRef(draw)
  useEffect(() => {
    latest.current = draw
  })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let top = 0
    let range = 1
    let now = -1
    let time = 0
    let frame = 0
    let visible = false
    const target = () => Math.min(1, Math.max(0, (window.scrollY - top) / range))
    const tick = (t: number) => {
      frame = 0
      const goal = target()
      const dt = Math.min(0.05, (t - time) / 1000 || 0.016)
      time = t
      // Колесо мыши двигает страницу рывками — сглаживаем только картинку, не саму прокрутку.
      const next = now < 0 ? goal : now + (goal - now) * (1 - Math.exp(-dt * 16))
      now = Math.abs(goal - next) < 0.0004 ? goal : next
      latest.current(now)
      if (now !== goal && visible) frame = requestAnimationFrame(tick)
    }
    const request = () => {
      if (frame || !visible) return
      time = performance.now()
      frame = requestAnimationFrame(tick)
    }
    const measure = () => {
      top = el.getBoundingClientRect().top + window.scrollY
      range = Math.max(1, el.offsetHeight - window.innerHeight)
      request()
    }
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible) measure()
    })
    const ro = new ResizeObserver(measure)
    io.observe(el)
    ro.observe(el)
    ro.observe(document.body)
    window.addEventListener('scroll', request, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      io.disconnect()
      ro.disconnect()
      window.removeEventListener('scroll', request)
    }
  }, [ref])
}

/** Плавный переход 0 → 1 между a и b. */
export const ramp = (v: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/* ---------- 3D-наклон за курсором ---------- */

export function Tilt({ children, className = '', max = 9 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div
      ref={ref}
      className={`tilt ${className}`}
      onPointerMove={(e) => {
        const el = ref.current
        if (e.pointerType !== 'mouse' || !el) return
        const r = el.parentElement!.getBoundingClientRect()
        const x = (e.clientX - r.left) / r.width - 0.5
        const y = (e.clientY - r.top) / r.height - 0.5
        el.style.transform = `rotateX(${(-y * 2 * max).toFixed(2)}deg) rotateY(${(x * 2 * max).toFixed(2)}deg) scale(1.02)`
      }}
      onPointerLeave={() => {
        if (ref.current) ref.current.style.transform = ''
      }}
    >
      {children}
    </div>
  )
}

/* ---------- переключатель из нескольких вариантов ---------- */

export function Segmented<K extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string
  value: K
  options: ReadonlyArray<{ key: K; label: string; icon?: IconName; disabled?: boolean }>
  onChange: (key: K) => void
}) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map((o) => (
        <button key={o.key} type="button" role="radio" aria-checked={value === o.key} disabled={o.disabled} className={value === o.key ? 'is-active' : ''} onClick={() => onChange(o.key)}>
          {value === o.key && <motion.span layoutId={`seg-${name}`} className="segmented__pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
          <span>
            {o.icon && <Icon name={o.icon} size={18} />}
            {o.label}
          </span>
        </button>
      ))}
    </div>
  )
}
