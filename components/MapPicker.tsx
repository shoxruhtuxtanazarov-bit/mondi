'use client'

import { useEffect, useRef, useState } from 'react'
import type { Circle, LeafletMouseEvent, Map as LeafletMap, Marker } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { kmTooFar, locate as findMe, toPoint, type Fix, type Point } from '@/lib/geo'
import { site } from '@/lib/site'
import { useI18n } from './app'
import { Icon } from './ui'

export type { Point }

const PIN = '<svg viewBox="0 0 40 52" width="40" height="52"><path d="M20 51S38 33 38 19A18 18 0 0 0 2 19c0 14 18 32 18 32z" fill="#007a97" stroke="#fff" stroke-width="2.500"/><circle cx="20" cy="19" r="7" fill="#fff"/></svg>'

// Хуже этого место считаем примерным: точку не ставим, а показываем район и просим нажать на дом.
const ROUGH_M = 100

type Found = { kind: 'ok' | 'rough'; meters: number } | { kind: 'denied' | 'failed' }

/** Точка доставки: гость нажимает на карту, тянет метку или берёт своё местоположение. */
export function MapPicker({ value, onChange, error }: { value: Point | null; onChange: (p: Point) => void; error?: string | false }) {
  const { t } = useI18n()
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<LeafletMap | null>(null)
  const pin = useRef<Marker | null>(null)
  const area = useRef<Circle | null>(null)
  const tools = useRef<{ place: (p: Point) => void; showArea: (fix: Fix | null) => void } | null>(null)
  const change = useRef(onChange)
  const start = useRef(value)
  const cancel = useRef<(() => void) | null>(null)
  const [locating, setLocating] = useState(false)
  const [found, setFound] = useState<Found | null>(null)

  useEffect(() => {
    change.current = onChange
  }, [onChange])

  useEffect(() => {
    let gone = false
    let ro: ResizeObserver | undefined
    // Leaflet работает только в браузере, поэтому грузим его здесь, а не на сервере.
    void import('leaflet').then(({ default: L }) => {
      if (gone || !box.current || map.current) return
      const from = start.current ?? site.geo
      const m = L.map(box.current, { center: [from.lat, from.lng], zoom: start.current ? 18 : 15, scrollWheelZoom: false })
      m.attributionControl.setPrefix(false)
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m)
      // Кафе на карте — чтобы было от чего ориентироваться.
      L.marker(site.geo, { icon: L.divIcon({ html: '<span>Mondi</span>', className: 'map__cafe', iconSize: [0, 0] }), interactive: false, keyboard: false }).addTo(m)

      const icon = L.divIcon({ html: PIN, className: 'map__pin', iconSize: [40, 52], iconAnchor: [20, 51] })
      const chosen = (p: Point) => {
        // Гость поставил точку сам — поиск больше не должен её сдвигать.
        cancel.current?.()
        cancel.current = null
        setLocating(false)
        setFound(null)
        tools.current?.showArea(null)
        change.current(p)
      }
      tools.current = {
        place: (p) => {
          if (pin.current) {
            pin.current.setLatLng(p)
            return
          }
          pin.current = L.marker(p, { icon, draggable: true, keyboard: false, autoPan: true }).addTo(m)
          pin.current.on('dragend', () => {
            const at = pin.current!.getLatLng()
            chosen(toPoint(at.lat, at.lng))
          })
        },
        showArea: (fix) => {
          area.current?.remove()
          area.current = fix && L.circle(fix, { radius: fix.accuracy, color: '#007a97', weight: 1.5, fillOpacity: 0.12, interactive: false }).addTo(m)
          if (fix) m.fitBounds(area.current!.getBounds(), { maxZoom: 18, animate: false })
        },
      }
      if (start.current) tools.current.place(start.current)
      m.on('click', (e: LeafletMouseEvent) => {
        const p = toPoint(e.latlng.lat, e.latlng.lng)
        tools.current?.place(p)
        chosen(p)
      })
      map.current = m
      // Блок меняет размер (анимация, поворот телефона). Без пересчёта нажатие попадало бы мимо.
      ro = new ResizeObserver(() => m.invalidateSize({ animate: false }))
      ro.observe(box.current)
    })
    return () => {
      gone = true
      ro?.disconnect()
      cancel.current?.()
      map.current?.remove()
      map.current = pin.current = area.current = tools.current = null
    }
  }, [])

  const locate = () => {
    setFound(null)
    setLocating(true)
    cancel.current?.()
    cancel.current = findMe(
      (fix) => tools.current?.showArea(fix),
      (best, problem) => {
        setLocating(false)
        cancel.current = null
        if (!best) return setFound({ kind: problem ?? 'failed' })
        const meters = Math.max(1, Math.round(best.accuracy))
        if (meters > ROUGH_M) return setFound({ kind: 'rough', meters })
        const p = toPoint(best.lat, best.lng)
        tools.current?.place(p)
        change.current(p)
        setFound({ kind: 'ok', meters })
      },
    )
  }

  const far = kmTooFar(value)
  const problem = error || (found?.kind === 'denied' && t.map.denied) || (found?.kind === 'failed' && t.map.geoError) || (found?.kind === 'rough' && t.map.rough(found.meters)) || (far > 0 && t.map.far(far))

  return (
    <div className={`field ${error ? 'has-error' : ''}`}>
      <span className="field__label">
        <Icon name="pin" size={16} /> {t.map.label}
      </span>
      <div className="map">
        <div ref={box} className="map__box" role="application" aria-label={t.map.label} />
        <button type="button" className="map__locate" onClick={locate} disabled={locating}>
          <Icon name="target" size={18} />
          {locating ? t.map.locating : t.map.locate}
        </button>
      </div>
      {problem ? (
        <small className="field__error" role="alert">
          {problem}
        </small>
      ) : (
        <small className="field__hint">{found?.kind === 'ok' ? t.map.found(found.meters) : value ? t.map.chosen : t.map.hint}</small>
      )}
    </div>
  )
}
