'use client'

import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type Ref } from 'react'
import { isRound, KINDS, type Hall, type PlanItem } from '@/lib/plan'
import type { HallScene, Handle, Look } from './scene'

export type HallControls = { zoom: (factor: number) => void }
type Props = {
  hall: Hall
  look: Look
  /** pick — гость или оператор выбирает стол; edit — конструктор: предметы двигаются. */
  mode: 'pick' | 'edit'
  view: 'top' | '3d'
  /** Вечерний свет: лампы и свечи горят. */
  night?: boolean
  canPick?: (item: PlanItem) => boolean
  onPick?: (item: PlanItem | null) => void
  onChange?: (item: PlanItem) => void
  /** Браузер не умеет 3D: рядом остаётся обычный список столов. */
  onFail?: () => void
  label: string
  className?: string
  style?: CSSProperties
  ref?: Ref<HallControls>
}

const SNAP = 5
const snap = (v: number, step = SNAP) => Math.round(v / step) * step
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
type Drag = { kind: 'view' } | { kind: 'move'; key: string; dx: number; dy: number } | { kind: Handle; key: string }

/** Холст с залом. Сам three.js подгружается, только когда холст появился на странице. */
export function HallCanvas({ hall, look, mode, view, night = false, canPick, onPick, onChange, onFail, label, className, style, ref }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<HallScene | null>(null)
  // Обработчики пальца живут дольше одного рендера: свежие данные берут отсюда.
  const live = useRef({ hall, look, mode, view, night, canPick, onPick, onChange, onFail })
  useEffect(() => {
    live.current = { hall, look, mode, view, night, canPick, onPick, onChange, onFail }
  })
  // Приблизили — палец двигает зал во все стороны, и страница под ним не прокручивается.
  const [zoomed, setZoomed] = useState(false)
  const zoom = (factor: number) => {
    scene.current?.zoom(factor)
    setZoomed(Boolean(scene.current?.zoomed))
  }
  const zoomRef = useRef(zoom)
  useEffect(() => {
    zoomRef.current = zoom
  })
  useImperativeHandle(ref, () => ({ zoom: (factor) => zoomRef.current(factor) }), [])

  useEffect(() => {
    const el = canvas.current!
    let closed = false
    let watch: ResizeObserver | null = null
    let seen: IntersectionObserver | null = null
    let onScreen = true
    const wake = () => scene.current?.awake(onScreen && document.visibilityState === 'visible')
    void import('./scene').then(({ createHallScene }) => {
      if (closed) return
      try {
        const made = createHallScene(el, { still: window.matchMedia('(prefers-reduced-motion: reduce)').matches, idle: live.current.mode === 'pick' })
        scene.current = made
        // Только при разработке: проверочные сценарии читают нагрузку кадра.
        if (process.env.NODE_ENV !== 'production') (window as unknown as { __hall?: HallScene }).__hall = made
        made.view(live.current.view)
        made.night(live.current.night)
        made.set(live.current.hall, live.current.look)
        made.resize()
        watch = new ResizeObserver(() => made.resize())
        watch.observe(el)
        // Зал ушёл с экрана или вкладку свернули — он замирает.
        seen = new IntersectionObserver((list) => {
          onScreen = list.some((x) => x.isIntersecting)
          wake()
        })
        seen.observe(el)
        document.addEventListener('visibilitychange', wake)
      } catch {
        live.current.onFail?.()
      }
    })
    const wheel = (e: WheelEvent) => {
      if (live.current.mode !== 'edit' && !e.ctrlKey) return
      e.preventDefault()
      zoomRef.current(e.deltaY < 0 ? 1.12 : 1 / 1.12)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      closed = true
      watch?.disconnect()
      seen?.disconnect()
      document.removeEventListener('visibilitychange', wake)
      el.removeEventListener('wheel', wheel)
      scene.current?.dispose()
      scene.current = null
    }
  }, [])

  useEffect(() => scene.current?.set(hall, look), [hall, look])
  useEffect(() => scene.current?.view(view), [view])
  useEffect(() => scene.current?.night(night), [night])

  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const drag = useRef<(Drag & { x: number; y: number; moved: boolean }) | null>(null)
  const pinch = useRef(0)
  const find = (key: string) => live.current.hall.items.find((x) => x.key === key)

  const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const s = scene.current
    if (!s) return
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    e.currentTarget.setPointerCapture(e.pointerId)
    if (fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()]
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y)
      drag.current = null
      return
    }
    let next: Drag = { kind: 'view' }
    if (live.current.mode === 'edit') {
      const hit = s.pick(e.clientX, e.clientY)
      const item = hit && find(hit.key)
      if (item && hit.handle) next = { kind: hit.handle, key: item.key }
      else if (item) {
        const p = s.point(e.clientX, e.clientY)
        next = { kind: 'move', key: item.key, dx: p ? p[0] - item.x : 0, dy: p ? p[1] - item.y : 0 }
        if (live.current.look.selected !== item.key) live.current.onPick?.(item)
      }
    }
    drag.current = { ...next, x: e.clientX, y: e.clientY, moved: false }
  }

  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const s = scene.current
    if (!s) return
    const { mode: m, view: v, hall: h } = live.current
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()]
      const gap = Math.hypot(a.x - b.x, a.y - b.y)
      if (pinch.current > 0 && gap > 0) zoom(gap / pinch.current)
      pinch.current = gap
      return
    }
    const d = drag.current
    if (!d) {
      // Мышь над столом, который можно выбрать, — показываем «руку».
      if (e.pointerType === 'mouse') {
        const over = s.pick(e.clientX, e.clientY, m === 'pick' ? live.current.canPick : undefined)
        e.currentTarget.style.cursor = over ? 'pointer' : m === 'edit' ? 'grab' : ''
        // Стол под мышью гостя приподнимается: видно, что его можно выбрать.
        if (m === 'pick') s.raise(over?.key ?? null)
      }
      return
    }
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 6) return
    d.moved = true
    if (d.kind === 'view') {
      // Гость: приблизил — двигает зал, иначе поворачивает. В конструкторе вид сверху двигается, 3D вращается.
      if (m === 'pick' ? s.zoomed : v === 'top') s.pan(dx, dy)
      else if (m === 'edit' || v === '3d') s.orbit(dx, dy, m === 'edit')
      d.x = e.clientX
      d.y = e.clientY
      return
    }
    const item = find(d.key)
    if (!item) return
    const spec = KINDS[item.kind]
    if (d.kind === 'move') {
      const p = s.point(e.clientX, e.clientY)
      if (!p) return
      let x = clamp(snap(p[0] - d.dx), 0, h.width)
      let y = clamp(snap(p[1] - d.dy), 0, h.length)
      let rotation = item.rotation
      if (item.kind === 'door' || item.kind === 'window') {
        // Дверь и окно у края зала сами встают в стену и поворачиваются лицом внутрь.
        const gaps = [y, h.length - y, x, h.width - x]
        const edge = gaps.indexOf(Math.min(...gaps))
        if (gaps[edge] <= 35) {
          if (edge < 2) y = edge ? h.length : 0
          else x = edge === 3 ? h.width : 0
          rotation = [0, 180, 270, 90][edge]
        }
      }
      s.raise(item.key, 0.09)
      if (x !== item.x || y !== item.y || rotation !== item.rotation) live.current.onChange?.({ ...item, x, y, rotation })
      return
    }
    const p = s.point(e.clientX, e.clientY, spec.height + 6)
    if (!p) return
    const rad = (-item.rotation * Math.PI) / 180
    const lx = (p[0] - item.x) * Math.cos(rad) - (p[1] - item.y) * Math.sin(rad)
    const ly = (p[0] - item.x) * Math.sin(rad) + (p[1] - item.y) * Math.cos(rad)
    if (d.kind === 'rotate') {
      const rotation = ((snap((Math.atan2(p[0] - item.x, -(p[1] - item.y)) * 180) / Math.PI, 15) % 360) + 360) % 360
      if (rotation !== item.rotation) live.current.onChange?.({ ...item, rotation })
      return
    }
    const size = (v2: number) => clamp(snap(2 * Math.abs(v2), 10), spec.min, spec.max)
    if (isRound(item)) {
      const width = size(Math.hypot(lx, ly))
      if (width !== item.width) live.current.onChange?.({ ...item, width, depth: width })
    } else {
      const width = size(lx)
      const depth = spec.stretch === 'both' ? size(ly) : item.depth
      if (width !== item.width || depth !== item.depth) live.current.onChange?.({ ...item, width, depth })
    }
  }

  const up = (e: ReactPointerEvent<HTMLCanvasElement>, cancelled = false) => {
    fingers.current.delete(e.pointerId)
    pinch.current = 0
    const d = drag.current
    drag.current = null
    const s = scene.current
    if (d?.kind === 'move' && d.moved) s?.raise(null)
    if (!d || d.moved || cancelled || !s) return
    // Короткое касание без движения — выбор.
    const { mode: m, canPick: ok, onPick: pickIt } = live.current
    if (m === 'pick') {
      const hit = s.pick(e.clientX, e.clientY, ok, e.pointerType === 'mouse' ? 0 : 26)
      if (hit) {
        s.touch()
        pickIt?.(find(hit.key) ?? null)
      }
    } else if (d.kind === 'view') pickIt?.(null)
  }

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={label}
      className={className}
      style={{ display: 'block', width: '100%', height: '100%', touchAction: mode === 'edit' || zoomed ? 'none' : 'pan-y', userSelect: 'none', WebkitUserSelect: 'none', outline: 'none', ...style }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(e) => up(e)}
      onPointerCancel={(e) => up(e, true)}
      onPointerLeave={() => mode === 'pick' && scene.current?.raise(null)}
      onContextMenu={(e) => e.preventDefault()}
    />
  )
}
