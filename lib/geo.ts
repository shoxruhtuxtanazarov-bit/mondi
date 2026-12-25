import { site } from './site'

export type Point = { lat: number; lng: number }

/** Шестой знак после запятой — около 10 см, точнее не бывает. */
export const toPoint = (lat: number, lng: number): Point => ({ lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 })

/** Расстояние между точками в метрах. */
export function distance(a: Point, b: Point) {
  const rad = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h))
}

// Дальше этого от кафе — почти наверняка ошибка (другой город): предупреждаем.
const FAR_M = 15_000
export const kmTooFar = (p: Point | null) => {
  const m = p ? distance(p, site.geo) : 0
  return m > FAR_M ? Math.round(m / 1000) : 0
}

export type Fix = Point & { accuracy: number }
export type GeoProblem = 'denied' | 'failed'

const GOOD_M = 15 // такой точности хватает, дальше не ждём
const OK_M = 60
const SETTLE_MS = 6_000 // точка уже сносная (до OK_M) — столько ещё ждём уточнения
const REFINE_MS = 12_000 // точка грубая — даём спутникам больше времени
const RETRY_MS = 8_000 // «нет сигнала» — вдруг появится
const LIMIT_MS = 60_000 // и никогда не дольше этого

/**
 * Определяет место гостя. Первый ответ телефона часто приходит по вышкам и ошибается на сотни метров,
 * а спутники подключаются через несколько секунд — поэтому собираем ответы и берём самый точный.
 * Возвращает функцию отмены.
 */
export function locate(onFix: (fix: Fix) => void, onEnd: (best: Fix | null, problem?: GeoProblem) => void) {
  if (!navigator.geolocation || !window.isSecureContext) {
    onEnd(null, 'failed')
    return () => {}
  }
  let best: Fix | null = null
  let ended = false
  let firstFix = 0
  // Отсчёт идёт от первого ответа, а не от нажатия: пока телефон спрашивает разрешение, гость думает сколько хочет.
  let deadline = Date.now() + LIMIT_MS
  const stop = () => {
    ended = true
    navigator.geolocation.clearWatch(watch)
    clearInterval(timer)
  }
  const finish = (problem?: GeoProblem) => {
    if (ended) return
    stop()
    onEnd(best, best ? undefined : problem)
  }
  const watch = navigator.geolocation.watchPosition(
    ({ coords }) => {
      if (ended) return
      if (!firstFix) {
        firstFix = Date.now()
        deadline = firstFix + REFINE_MS
      }
      if (!best || coords.accuracy < best.accuracy) {
        best = { ...toPoint(coords.latitude, coords.longitude), accuracy: coords.accuracy }
        onFix(best)
      }
      if (best.accuracy <= GOOD_M) finish()
    },
    (err) => {
      if (err.code === err.PERMISSION_DENIED) finish('denied')
      else if (err.code === err.TIMEOUT) finish('failed')
      else if (!best) deadline = Math.min(deadline, Date.now() + RETRY_MS)
    },
    { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
  )
  const timer = setInterval(() => {
    if (Date.now() > deadline || (best && best.accuracy <= OK_M && Date.now() - firstFix > SETTLE_MS)) finish('failed')
  }, 500)
  return stop
}
