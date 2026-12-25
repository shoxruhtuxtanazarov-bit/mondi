'use client'

import { useEffect, useRef, useState } from 'react'
import { api, cafeIso, query } from '@/lib/api'
import { readDrafts } from '@/lib/hallDrafts'
import { plural } from '@/lib/i18n'
import { isTable, tablesOf, toHall, type Hall, type PlanItem } from '@/lib/plan'
import { useI18n } from './app'
import { HallCanvas, type HallControls } from './hall/HallCanvas'
import { Icon } from './ui'

export type PickedTable = { id: number; label: string; hall: string; seats: number }

const bookable = (h: Hall) => h.items.some((x) => isTable(x) && x.is_bookable)

/**
 * Залы, открытые гостям. Backend о залах ещё не знает или ни одного зала нет — пустой список, и выбора стола на сайте нет.
 * Предпросмотр из панели (?preview=halls): админ видит свои залы-черновики из этого браузера так, как их увидит гость.
 */
function useHalls() {
  const [state, setState] = useState<{ halls: Hall[]; preview: boolean }>({ halls: [], preview: false })
  useEffect(() => {
    let off = false
    const drafts = () => {
      if (off || new URLSearchParams(location.search).get('preview') !== 'halls') return
      const halls = readDrafts().map((h) => toHall(h as unknown as Parameters<typeof toHall>[0])).filter((h) => h.is_public && bookable(h))
      if (halls.length) setState({ halls, preview: true })
    }
    api<unknown>('/halls')
      .then((data) => {
        const halls = Array.isArray(data) ? data.map(toHall).filter(bookable) : []
        if (off) return
        if (halls.length) setState({ halls, preview: false })
        else drafts()
      })
      .catch(drafts)
    return () => {
      off = true
    }
  }, [])
  return state
}

/** Какие столы заняты на выбранное время. Пока время не выбрано или ответа нет — никакие. */
function useBusy(at: string, on: boolean) {
  const [state, setState] = useState<{ at: string; ids: Set<number> }>({ at: '', ids: new Set() })
  useEffect(() => {
    if (!at || !on) return
    const stop = new AbortController()
    const load = () =>
      api<{ table_ids?: number[] }>('/halls/busy' + query({ at }), { signal: stop.signal })
        .then((data) => setState({ at, ids: new Set(data.table_ids ?? []) }))
        .catch(() => {})
    void load()
    // Пока гость выбирает, стол могут занять: сверяемся раз в полминуты.
    const timer = setInterval(load, 30_000)
    return () => {
      stop.abort()
      clearInterval(timer)
    }
  }, [at, on])
  return state.at === at ? state.ids : EMPTY
}
const EMPTY: ReadonlySet<number> = new Set()

/** Выбор стола на плане зала. Ничего не рисует, если у кафе нет открытых залов. */
export function HallPicker({ date, time, guests, value: sent, onChange: send }: { date: string; time: string; guests: number; value: PickedTable | null; onChange: (table: PickedTable | null) => void }) {
  const { t } = useI18n()
  const text = t.booking.hall
  const { halls, preview } = useHalls()
  // В предпросмотре выбор остаётся на этой странице: у черновика нет номера стола на сервере, отправлять нечего.
  const [tried, setTried] = useState<PickedTable | null>(null)
  const value = preview ? tried : sent
  const onChange = preview ? setTried : send
  const [hallId, setHallId] = useState(0)
  const [view, setView] = useState<'3d' | 'top'>('3d')
  const [night, setNight] = useState(false)
  const [flat, setFlat] = useState(false)
  const [near, setNear] = useState(false)
  const [gone, setGone] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const controls = useRef<HallControls>(null)
  const at = date && time ? cafeIso(date, time) : ''
  const busyIds = useBusy(at, halls.length > 0 && !preview)
  const hall = halls.find((h) => h.id === hallId) ?? halls[0]

  // 3D подгружаем, только когда гость долистал до плана и остановился. Сборка зала занимает заметное время
  // (на телефоне — полсекунды), и посреди прокрутки она выглядела бы как рывок страницы.
  useEffect(() => {
    const el = stage.current
    if (!el || near) return
    let seen = false
    let timer = 0
    const settle = () => {
      clearTimeout(timer)
      if (seen) timer = window.setTimeout(() => setNear(true), 180)
    }
    const watch = new IntersectionObserver((list) => {
      seen = list.some((x) => x.isIntersecting)
      settle()
    })
    watch.observe(el)
    window.addEventListener('scroll', settle, { passive: true })
    return () => {
      clearTimeout(timer)
      watch.disconnect()
      window.removeEventListener('scroll', settle)
    }
  }, [near, hall])

  const state = (item: PlanItem) => (item.id && busyIds.has(item.id) ? 'busy' : !item.is_bookable || (item.seats ?? 0) < guests ? 'small' : 'free')
  // Стол заняли, или компания выросла — выбор снимаем и говорим об этом.
  const all = halls.flatMap((h) => h.items)
  const chosen = value ? all.find((x) => x.id === value.id) : undefined
  const lost = Boolean(value && halls.length && (!chosen || state(chosen) !== 'free'))
  useEffect(() => {
    if (!lost) return
    setGone(Boolean(chosen && state(chosen) === 'busy'))
    onChange(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lost])

  if (!hall) return null
  const tables = tablesOf(hall)
  const seats = (n: number) => `${n} ${plural(n, text.seats)}`
  const pick = (item: PlanItem | null) => {
    setGone(false)
    if (!item?.id || state(item) !== 'free') return
    onChange(value?.id === item.id ? null : { id: item.id, label: item.label ?? '', hall: hall.name, seats: item.seats ?? 0 })
  }
  const look = {
    selected: chosen && hall.items.includes(chosen) ? chosen.key : null,
    busy: new Set(tables.filter((x) => state(x) === 'busy').map((x) => x.key)),
    pale: new Set(tables.filter((x) => state(x) === 'small').map((x) => x.key)),
  }

  return (
    <div className="field hall" id="hall">
      <span className="field__label">
        <Icon name="table" size={18} /> {text.title}
      </span>
      <p className="form-note">{at ? text.hint : text.needTime}</p>
      {preview && <p className="hall__preview" role="note">{text.preview}</p>}

      {halls.length > 1 && (
        <div className="chips hall__rooms" role="tablist" aria-label={text.title}>
          {halls.map((h) => (
            <button key={h.id} type="button" role="tab" aria-selected={h.id === hall.id} className={`chip ${h.id === hall.id ? 'is-active' : ''}`} onClick={() => setHallId(h.id)}>
              {h.name}
            </button>
          ))}
        </div>
      )}

      {!flat && (
        <div className={`hall__stage ${night ? 'is-night' : ''}`} ref={stage}>
          {near && (
            <HallCanvas
              key={hall.id}
              ref={controls}
              hall={hall}
              look={look}
              mode="pick"
              view={view}
              night={night}
              canPick={(item) => isTable(item) && state(item) === 'free'}
              onPick={pick}
              onFail={() => setFlat(true)}
              label={text.plan(hall.name)}
            />
          )}
          <div className="hall__tools">
            <button type="button" className="hall__tool hall__tool--wide" aria-pressed={view === 'top'} onClick={() => setView(view === '3d' ? 'top' : '3d')}>
              {view === '3d' ? text.viewTop : text.view3d}
            </button>
            <button type="button" className="hall__tool hall__tool--wide" aria-pressed={night} onClick={() => setNight(!night)}>
              {night ? text.day : text.evening}
            </button>
            <button type="button" className="hall__tool" aria-label={text.closer} title={text.closer} onClick={() => controls.current?.zoom(1.35)}>
              <Icon name="plus" size={18} />
            </button>
            <button type="button" className="hall__tool" aria-label={text.farther} title={text.farther} onClick={() => controls.current?.zoom(1 / 1.35)}>
              <Icon name="minus" size={18} />
            </button>
          </div>
          {view === '3d' && <span className="hall__tip">{text.turn}</span>}
        </div>
      )}

      <ul className="hall__legend" aria-hidden="true">
        <li><i className="hall__dot hall__dot--free" /> {text.free}</li>
        <li><i className="hall__dot hall__dot--busy" /> {text.busy}</li>
        <li><i className="hall__dot hall__dot--small" /> {text.small}</li>
        <li><i className="hall__dot hall__dot--chosen" /> {text.chosen}</li>
      </ul>

      <details className="hall__list" open={flat}>
        <summary>{text.list}</summary>
        <div className="chips">
          {tables.map((item) => (
            <button key={item.key} type="button" className={`chip ${value?.id === item.id ? 'is-active' : ''}`} aria-pressed={value?.id === item.id} disabled={state(item) !== 'free'} onClick={() => pick(item)}>
              {text.tableN(item.label ?? '')} · {seats(item.seats ?? 0)}
            </button>
          ))}
        </div>
      </details>

      {value && (
        <p className="hall__chosen" role="status">
          <Icon name="check" size={18} />
          <span>
            <b>{text.tableN(value.label)}</b> · {value.hall} · {seats(value.seats)}
          </span>
          <button type="button" className="hall__clear" aria-label={text.clear} title={text.clear} onClick={() => onChange(null)}>
            <Icon name="close" size={16} />
          </button>
        </p>
      )}
      {gone && !value && (
        <p className="form-error" role="alert">
          {text.gone}
        </p>
      )}
    </div>
  )
}
