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

/** Откуда пришли: метка из ссылки (utm) и домен прошлого сайта. Полный адрес не берём, в нём может быть личное. */
type From = { source?: string; campaign?: string; referrer: string }
let arrival: From | null = null

function readArrival(): From {
  const q = new URLSearchParams(location.search)
  const tag = (name: string) => q.get(name)?.trim().slice(0, 60) || undefined
  let referrer = ''
  try {
    referrer = document.referrer ? new URL(document.referrer).hostname.slice(0, 255) : ''
  } catch {
    // Непонятный адрес: считаем, что его нет.
  }
  // Метку из адреса убираем: иначе гость скопирует ссылку другу, и друг посчитается как пришедший из рекламы.
  if (q.has('utm_source') || q.has('utm_campaign')) setTimeout(dropTags, 1000)
  return { source: tag('utm_source'), campaign: tag('utm_campaign'), referrer }
}
function dropTags() {
  const url = new URL(location.href)
  for (const name of [...url.searchParams.keys()]) if (name.startsWith('utm_')) url.searchParams.delete(name)
  history.replaceState(null, '', url.pathname + url.search + url.hash)
}

function ids() {
  let visitor = localStorage.getItem('mondi-visitor')
  if (!visitor) localStorage.setItem('mondi-visitor', (visitor = crypto.randomUUID()))
  const [old, at] = (localStorage.getItem('mondi-session') ?? '').split('|')
  const came = arrival ?? { referrer: '' }
  let kept: (From & { session?: string }) | null = null
  try {
    kept = JSON.parse(localStorage.getItem('mondi-from') || 'null')
  } catch {
    // Запись испорчена: заведём новую.
  }
  // Пришли по другой рекламной ссылке — это новый визит, даже если прошлый ещё не остыл.
  const other = Boolean(came.source) && (came.source !== kept?.source || came.campaign !== kept?.campaign)
  const session = old && !other && Date.now() - Number(at) < SESSION_MS ? old : crypto.randomUUID()
  // Источник у визита один: где начали, то и помним до его конца.
  const from: From = kept && kept.session === session ? { source: kept.source, campaign: kept.campaign, referrer: kept.referrer } : came
  localStorage.setItem('mondi-from', JSON.stringify({ ...from, session }))
  localStorage.setItem('mondi-session', `${session}|${Date.now()}`)
  // Метка сработала один раз: через полчаса на той же открытой странице это уже просто возвращение.
  arrival = { referrer: '' }
  return { visitor_id: visitor, session_id: session, ...from }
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
  arrival ??= readArrival()
  queue.push(event)
  if (event.type === 'order' || queue.length >= 20) flush()
  else timer ??= setTimeout(flush, 3000)
}

if (typeof window !== 'undefined') addEventListener('pagehide', flush)
