'use client'

import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { ramp } from '../ui'

/**
 * Чашка первого экрана: объёмная сцена, заранее снятая по кадрам (scripts/make-cup.mjs, npm run cup).
 * progress 0 → 1: чашка наклоняется к зрителю и приближается, пока кофе не заполнит экран.
 * На каждом кадре меняются только transform и opacity, поэтому движение плавное и на слабом телефоне.
 */
const FRAMES = 26
const VIEW = 3.8 // сторона кадра; радиус кофе в тех же единицах равен 1
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export type CupHandle = { draw: (p: number) => void }

// Зёрна стоят кольцом вокруг чашки. Числа записаны, а не случайны: сервер и браузер должны нарисовать одно и то же.
// x, y — место (доли радиуса кольца), d — близость к зрителю 0…1, r — поворот, k — какой снимок.
const BEANS = [
  { x: 0.98, y: -0.5, d: 0.9, r: 20, k: 0 }, { x: -0.92, y: -0.62, d: 0.5, r: 140, k: 1 }, { x: -1.06, y: 0.34, d: 0.95, r: 250, k: 2 },
  { x: 1.1, y: 0.42, d: 0.6, r: 75, k: 0 }, { x: 0.36, y: -1.02, d: 0.35, r: 310, k: 3 }, { x: -0.4, y: 1.04, d: 0.7, r: 190, k: 0 },
  { x: 0.62, y: 1.0, d: 0.25, r: 45, k: 1 }, { x: -0.34, y: -0.96, d: 0.8, r: 100, k: 2 }, { x: 1.22, y: -0.06, d: 0.2, r: 220, k: 3 },
  { x: -1.24, y: -0.16, d: 0.3, r: 12, k: 0 }, { x: 0.9, y: 0.86, d: 0.85, r: 280, k: 2 }, { x: -0.84, y: 0.8, d: 0.15, r: 330, k: 1 },
]

export function Cup({ ref }: { ref: Ref<CupHandle> }) {
  const root = useRef<HTMLDivElement>(null)
  const cup = useRef<HTMLDivElement>(null)
  const still = useRef<HTMLImageElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const coffee = useRef<HTMLImageElement>(null)
  const steam = useRef<HTMLDivElement>(null)
  const beans = useRef<HTMLDivElement>(null)
  const frames = useRef<Array<ImageBitmap | undefined>>([])
  const state = useRef({ p: 0, shown: -1, x: 0, y: 0 })

  const draw = (p: number) => {
    const s = state.current
    s.p = p
    const box = root.current
    const el = cup.current
    if (!box || !el || !coffee.current || !steam.current || !beans.current) return
    const w = box.clientWidth
    const h = box.clientHeight
    const size = el.offsetWidth

    // 1) наклон к зрителю, 2) приближение до полного экрана
    const tilt = ramp(p, 0.02, 0.55)
    const dive = Math.pow(ramp(p, 0.3, 0.98), 2.2)
    const move = ramp(p, 0.05, 0.6)
    const fill = ((Math.hypot(w, h) / 2) * 1.12) / (size / VIEW)
    const scale = lerp(1, fill, dive)
    // Центр кофе в кадре — точка (50%, 46%), вокруг неё и растёт чашка.
    const dx = (w / 2 - el.offsetLeft - size * 0.5) * move
    const dy = (h / 2 - el.offsetTop - size * 0.46) * move
    const sway = 1 - tilt
    el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scale.toFixed(4)}) perspective(1200px) rotateX(${(-s.y * 5 * sway).toFixed(2)}deg) rotateY(${(s.x * 8 * sway).toFixed(2)}deg)`

    // Кадр наклона. Нужный ещё не загрузился — показываем ближайший готовый.
    const want = Math.round(tilt * (FRAMES - 1))
    let best = -1
    for (let i = 0; i < FRAMES; i++) if (frames.current[i] && (best < 0 || Math.abs(i - want) < Math.abs(best - want))) best = i
    if (best >= 0 && best !== s.shown && canvas.current && still.current) {
      const image = frames.current[best]!
      const c = canvas.current
      if (c.width !== image.width) c.width = c.height = image.width
      const ctx = c.getContext('2d')!
      ctx.clearRect(0, 0, c.width, c.height)
      ctx.drawImage(image, 0, 0)
      still.current.style.visibility = 'hidden'
      s.shown = best
    }

    // Вблизи кадр чашки был бы размытым, поэтому поверх проступает отдельный крупный снимок кофе.
    const close = best === FRAMES - 1 || p > 0.75 ? ramp(p, 0.56, 0.66) : 0
    coffee.current.style.visibility = close ? 'visible' : 'hidden'
    if (close) {
      coffee.current.style.opacity = close.toFixed(3)
      coffee.current.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${((size * scale * 2) / VIEW / coffee.current.offsetWidth).toFixed(4)})`
    }

    const haze = 1 - ramp(p, 0.06, 0.32)
    steam.current.style.opacity = haze.toFixed(3)
    steam.current.style.visibility = haze ? 'visible' : 'hidden'

    const gone = p > 0.8
    beans.current.style.visibility = gone ? 'hidden' : 'visible'
    if (!gone) {
      // На телефоне кольцо сплюснуто: зёрна остаются вокруг чашки и не ложатся на текст.
      const phone = w < 860
      const ringX = phone ? w * 0.4 : size * 0.6
      const ringY = size * (phone ? 0.46 : 0.56)
      const burst = Math.pow(p, 1.3) * 3.2
      BEANS.forEach((b, i) => {
        const bean = beans.current!.children[i] as HTMLElement
        const x = b.x * ringX * (1 + burst) + dx * 0.6 - s.x * 34 * b.d
        const y = b.y * ringY * (1 + burst) + dy * 0.6 - s.y * 24 * b.d
        bean.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${(b.r + p * 140 * (i % 2 ? 1 : -1)).toFixed(1)}deg) scale(${(0.55 + b.d * 0.6 + p * b.d * 1.4).toFixed(3)})`
      })
    }
  }
  useImperativeHandle(ref, () => ({ draw }))

  // Остальные кадры грузим, когда страница уже открылась: текст, кнопки и первая чашка важнее.
  useEffect(() => {
    let stopped = false
    const dir = window.innerWidth < 860 ? 's' : 'l'
    const store = frames.current
    const now = state.current
    // Сначала редкие кадры, потом промежуточные: движение готово сразу, а плавность нарастает.
    const order = [...new Set([0, FRAMES - 1, ...[8, 4, 2, 1].flatMap((gap) => Array.from({ length: Math.ceil(FRAMES / gap) }, (_, i) => i * gap))])]
    const next = async () => {
      for (let i = order.shift(); i !== undefined && !stopped; i = order.shift()) {
        try {
          const res = await fetch(`/cup/${dir}/${i}.webp`)
          const image = await createImageBitmap(await res.blob())
          if (stopped) return image.close()
          store[i] = image
          if (i === 0 || state.current.p > 0) requestAnimationFrame(() => !stopped && draw(state.current.p))
        } catch {
          /* кадр не пришёл — покажем соседний */
        }
      }
    }
    const begin = () => {
      if (coffee.current) coffee.current.src = '/cup/coffee.webp'
      void Promise.all([next(), next(), next()])
    }
    if (document.readyState === 'complete') begin()
    else window.addEventListener('load', begin, { once: true })
    return () => {
      stopped = true
      window.removeEventListener('load', begin)
      store.forEach((image) => image?.close())
      store.length = 0
      now.shown = -1
    }
  }, [])

  // Чашка и зёрна слегка поворачиваются за курсором.
  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return
    const goal = { x: 0, y: 0 }
    let frame = 0
    const tick = () => {
      const s = state.current
      s.x += (goal.x - s.x) * 0.1
      s.y += (goal.y - s.y) * 0.1
      const moving = Math.abs(goal.x - s.x) + Math.abs(goal.y - s.y) > 0.004
      draw(s.p)
      frame = moving ? requestAnimationFrame(tick) : 0
    }
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || state.current.p > 0.55) return
      goal.x = (e.clientX / window.innerWidth) * 2 - 1
      goal.y = (e.clientY / window.innerHeight) * 2 - 1
      frame ||= requestAnimationFrame(tick)
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
    }
  }, [])

  return (
    <div className="scene" ref={root} aria-hidden="true">
      <div className="cup" ref={cup}>
        <div className="cup__float">
          <i className="cup__shadow" />
          <picture>
            <source media="(max-width: 859px)" srcSet="/cup/s/0.webp" />
            <img ref={still} src="/cup/l/0.webp" alt="" width={1040} height={1040} fetchPriority="high" />
          </picture>
          <canvas ref={canvas} width={1} height={1} />
          <div className="steam" ref={steam}>
            <img src="/cup/steam-0.webp" alt="" width={260} height={360} />
            <img src="/cup/steam-1.webp" alt="" width={260} height={360} />
            <img src="/cup/steam-0.webp" alt="" width={260} height={360} />
          </div>
        </div>
      </div>
      <div className="beans" ref={beans}>
        {BEANS.map((b, i) => (
          <span key={i} className={b.d > 0.82 ? 'is-near' : b.d < 0.3 ? 'is-far' : ''} style={{ transform: `rotate(${b.r}deg)` }}>
            <img src={`/cup/bean-${b.k}.webp`} alt="" width={220} height={220} style={{ animationDelay: `${-i * 0.7}s` }} />
          </span>
        ))}
      </div>
      {/* eslint-disable-next-line jsx-a11y/alt-text */}
      <img className="cup__coffee" ref={coffee} width={1400} height={1400} />
    </div>
  )
}
