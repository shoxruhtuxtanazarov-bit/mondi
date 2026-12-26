import { API_URL } from './api'

/**
 * Счётчик посещений (ТЗ, A9). Уходит только то, что человек делал на сайте: открыл страницу,
 * открыл блюдо, положил в корзину, начал оформлять, заказал. Ни телефона, ни имени, ни адреса.
 */
type SiteEvent = { type: 'page' | 'checkout' | 'order' } | { type: 'dish' | 'cart'; menu_id: number }
const SESSION_MS = 30 * 60_000
const queue: SiteEvent[] = []
let timer: ReturnType<typeof setTimeout> | undefined

const local = (host: string) => /^(localhost|127\.0\.0\.1|\[::1\]|.*\.localhost|.*\.test)$/i.test(host)
/**
 * С компьютера разработчика на настоящий сервер ничего не шлём: иначе проверки сайта
 * попадут в живой отчёт кафе. На тестовый стенд шлём всегда — там это и проверяется.
 */
function allowed() {
  if (location.pathname.startsWith('/panel')) return false
  try {
    if (local(new URL(API_URL, location.href).hostname)) return true
  } catch {
    return false
  }
  return process.env.NODE_ENV === 'production' && !local(location.hostname)
}

function ids() {
  let visitor = localStorage.getItem('mondi-visitor')
  if (!visitor) localStorage.setItem('mondi-visitor', (visitor = crypto.randomUUID()))
  const [old, at] = (localStorage.getItem('mondi-session') ?? '').split('|')
  const session = old && Date.now() - Number(at) < SESSION_MS ? old : crypto.randomUUID()
  localStorage.setItem('mondi-session', `${session}|${Date.now()}`)
  return { visitor_id: visitor, session_id: session }
}

function flush() {
  clearTimeout(timer)
  timer = undefined
  const events = queue.splice(0, 20)
  if (!events.length) return
  try {
    const w = Math.min(screen.width, screen.height)
    void fetch(`${API_URL}/visits`, {
      method: 'POST',
      keepalive: true, // дойдёт, даже если страницу закрывают
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...ids(),
        device: w < 600 ? 'mobile' : matchMedia('(pointer: coarse)').matches ? 'tablet' : 'desktop',
        lang: document.documentElement.lang === 'ru' ? 'ru' : 'uz',
        events,
      }),
    }).catch(() => {})
  } catch {
    // Хранилище закрыто или старый браузер: не считаем, сайт работает дальше.
  }
  // В очереди было больше 20 действий — остаток уйдёт следующим запросом.
  if (queue.length) timer = setTimeout(flush, 3000)
}

/** Ошибки гостю не показываем и повторно не шлём: счётчик не должен мешать сайту. */
export function track(event: SiteEvent) {
  if (typeof window === 'undefined' || !allowed()) return
  queue.push(event)
  if (event.type === 'order' || queue.length >= 20) flush()
  else timer ??= setTimeout(flush, 3000)
}

if (typeof window !== 'undefined') addEventListener('pagehide', flush)
