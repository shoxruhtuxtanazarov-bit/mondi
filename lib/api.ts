import type { Locale } from './i18n'
import { num } from './format'

/**
 * Клиент backend кафе. Браузер обращается к нему напрямую: backend считает запросы
 * по адресу гостя, и через общий прокси все гости делили бы один лимит.
 *
 * Адрес меняется переменной NEXT_PUBLIC_API_URL (например, для тестового стенда npm run mock).
 */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'https://dev.mondicafe.uz/api').replace(/\/+$/, '')

/** status 0 — до сервера не достучались: нет интернета или backend не отвечает. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfter = 0,
    /** Код причины из поля error: по нему панель отличает «за столом гости» от «стол забронирован». */
    public code = '',
  ) {
    super(message)
  }
}

type Box = Record<string, unknown>
const has = (o: Box, key: string) => o[key] !== undefined && o[key] !== null

/**
 * Приводит ответ к виду, которого ждёт сайт: backend пишет дату то createdAt, то created_at,
 * суммы отдаёт то числом, то строкой, а сумму строки заказа и итог может не прислать совсем.
 * Меняет объект на месте и возвращает его же.
 */
export function tidy<T>(value: T): T {
  if (Array.isArray(value)) {
    for (const x of value) tidy(x)
    return value
  }
  if (!value || typeof value !== 'object') return value
  const o = value as Box
  for (const key in o) tidy(o[key])
  // Сайт читает createdAt. Обратно ничего не дописываем: лишнее поле могло бы уйти на сервер при сохранении.
  for (const [camel, snake] of [['createdAt', 'created_at'], ['updatedAt', 'updated_at']]) {
    if (!has(o, camel) && has(o, snake)) o[camel] = o[snake]
  }
  // Строка заказа: блюдо и количество.
  if ('quantity' in o && ('menu_id' in o || 'price' in o)) {
    o.quantity = num(o.quantity, 1)
    o.price = num(o.price ?? o.unit_price)
    o.sum = num(o.sum ?? o.total ?? o.amount, (o.price as number) * (o.quantity as number))
  }
  // Заказ: в списках он приходит без блюд, поэтому узнаём его по оплате или ссылке отслеживания.
  if ('payment_status' in o || 'track_token' in o || ('payment_method' in o && 'status' in o)) {
    const lines = Array.isArray(o.items) ? (o.items as Box[]).reduce((n, x) => n + num(x?.sum), 0) : 0
    o.delivery_fee = num(o.delivery_fee)
    o.items_total = num(o.items_total, has(o, 'total') ? Math.max(0, num(o.total) - (o.delivery_fee as number)) : lines)
    o.total = num(o.total, (o.items_total as number) + (o.delivery_fee as number))
  }
  if ('guests' in o) o.guests = num(o.guests, 1)
  return value
}

export type RequestOptions = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; token?: string | null; signal?: AbortSignal }

export async function api<T>(path: string, { method = 'GET', body, token, signal }: RequestOptions = {}): Promise<T> {
  let res: Response
  // Фото блюда уходит как FormData: заголовок с границей частей браузер ставит сам.
  const form = body instanceof FormData
  try {
    const timeout = AbortSignal.timeout(form ? 90_000 : 20_000)
    res = await fetch(API_URL + path, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
  } catch {
    throw new ApiError(0, '')
  }
  const data = await res.json().catch(() => null)
  // Часть ответов backend обёрнута в { status: 200, message, data }, часть приходит как есть.
  if (res.ok) return tidy(typeof data?.status === 'number' && 'data' in data ? data.data : data) as T

  // message бывает строкой или списком строк.
  const raw = data?.message
  const message = Array.isArray(raw) ? raw.join('\n') : typeof raw === 'string' ? raw : ''
  const retry = Number(data?.retry_after) || Number(res.headers.get('Retry-After')) || 0
  throw new ApiError(res.status, message, res.status === 429 ? Math.max(1, Math.ceil(retry || 30)) : 0, typeof data?.error === 'string' ? data.error : '')
}

/** Список из ответа: сам массив либо { records } / { data } / { items } рядом с нумерацией страниц. */
export function rows<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[]
  if (data && typeof data === 'object') {
    const box = data as Record<string, unknown>
    for (const key of ['records', 'data', 'items', 'orders', 'reservations', 'customers', 'admins']) if (Array.isArray(box[key])) return box[key] as T[]
  }
  return []
}

export function pages(data: unknown): { total: number; count: number | null } {
  const box = (data ?? {}) as Record<string, unknown>
  const p = (box.pagination ?? box.meta ?? box) as Record<string, unknown>
  return { total: Math.max(1, Number(p.total_pages ?? p.totalPages ?? 1) || 1), count: Number(p.total_count ?? p.total ?? p.totalCount) || null }
}

/** Строка запроса без пустых значений. */
export function query(params: Record<string, string | number | null | undefined>) {
  const entries = Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
  return entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)]))}` : ''
}

// Backend отвечает по-узбекски. На русской версии частые ответы переводим, остальные показываем как есть.
const RU: Array<[RegExp, string]> = [
  [/urinishlar tugadi/i, 'Попытки закончились. Войдите с паролем ещё раз'],
  [/kirish muddati tugagan|login_token/i, 'Время входа вышло. Войдите с паролем ещё раз'],
  [/hali yuborilmagan/i, 'Код ещё не отправлен. Откройте Telegram-бот и отправьте свой номер'],
  [/yana (\d+) ta urinish/i, 'Неверный код. Осталось попыток: $1'],
  [/tizimga kir|qayta kiring/i, 'Войдите ещё раз'],
  [/cheklangan/i, 'Заказы с этого номера ограничены. Позвоните в кафе'],
  [/manzil.*\b10\b|\b10\b.*manzil/i, 'Можно сохранить не больше 10 адресов'],
  [/manzil topilmadi/i, 'Этого адреса уже нет. Выберите другой'],
  [/kod.*(eskirgan|muddati)/i, 'Код устарел. Запросите новый'],
  [/kod.*(noto.?g.?ri|xato)/i, 'Неверный код'],
  [/buyurtma topilmadi/i, 'Заказ не найден'],
  [/bron topilmadi/i, 'Бронь не найдена'],
  [/hududdan tashqari|hududidan tashqari/i, 'Сюда пока не доставляем: адрес вне зоны доставки'],
  [/narxini tez yetkaz/i, 'Цену доставки назначает Tez Yetkaz, изменить её нельзя'],
  [/faqat naqd/i, 'При доставке через Tez Yetkaz оплата только наличными'],
  [/20 ?km|juda uzoq|radius/i, 'Эта точка слишком далеко: доставляем не дальше 20 км от кафе'],
  [/yopiq/i, 'Кафе сейчас закрыто. Выберите «Ко времени»'],
  [/tugallanmagan/i, 'У вас уже есть три незавершённых заказа. Дождитесь их или позвоните нам'],
  [/mavjud emas|hozircha yo.?q/i, 'Одно из блюд закончилось. Уберите его из корзины'],
  [/bloklangan/i, 'Номер заблокирован. Позвоните в кафе'],
  [/juda ko.?p/i, 'Слишком много запросов. Подождите немного'],
  [/avtorizatsiyadan/i, 'Войдите заново'],
  [/joriy parol/i, 'Неверный текущий пароль'],
  [/parol.*noto.?g.?ri|noto.?g.?ri.*parol/i, 'Неверный телефон или пароль'],
]

export function errorText(error: unknown, lang: Locale): string {
  const e = error instanceof ApiError ? error : new ApiError(0, '')
  if (e.status === 0) return lang === 'ru' ? 'Нет связи с кафе. Проверьте интернет и попробуйте ещё раз.' : 'Kafe bilan aloqa yo‘q. Internetni tekshirib, qayta urinib ko‘ring.'
  if (!e.message || e.status >= 500) return lang === 'ru' ? 'Что-то пошло не так. Попробуйте ещё раз.' : 'Nimadir xato ketdi. Qayta urinib ko‘ring.'
  if (lang === 'uz') return e.message
  for (const [pattern, text] of RU) {
    const match = e.message.match(pattern)
    if (match) return text.replace('$1', match[1] ?? '')
  }
  return e.message
}

/* ---------- данные ---------- */

export type OrderType = 'delivery' | 'pickup' | 'dine_in'
export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'on_the_way' | 'delivered' | 'cancelled'
export type PaymentMethod = 'cash' | 'card_on_delivery' | 'payme' | 'click'
export type PaymentStatus = 'unpaid' | 'paid' | 'refund_required' | 'refunded'
/** seated — гость сидит за столом; completed — гость ушёл, стол свободен. */
export type ReservationStatus = 'pending' | 'confirmed' | 'seated' | 'completed' | 'cancelled' | 'no_show'

export const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'card_on_delivery', 'payme', 'click']
/**
 * Что из этого сайт предлагает гостю. С 25.12.2026 по решению владельца платят только наличными:
 * карта при получении не показывается, даже если сервер её разрешает. Payme и Click видны,
 * но стоят серыми со «Скоро», пока сервер их не включит (/payments/methods, расчёт доставки).
 * Чтобы вернуть способ, допишите его сюда.
 */
export const SITE_PAYMENTS: PaymentMethod[] = ['cash', 'payme', 'click']
export const isOnline = (method?: PaymentMethod) => method === 'payme' || method === 'click'
export const isFinal = (status: OrderStatus) => status === 'delivered' || status === 'cancelled'

/** Путь заказа по шагам. «В пути» бывает только у доставки. */
export const orderPath = (type: OrderType): OrderStatus[] =>
  type === 'delivery' ? ['pending', 'preparing', 'ready', 'on_the_way', 'delivered'] : ['pending', 'preparing', 'ready', 'delivered']

export type DeliveryStage = 'new' | 'assigned' | 'onway' | 'delivered' | 'cancelled'

/** Цена доставки до точки. methods — чем можно платить при доставке; null — сервер не сказал. */
export type Quote = { fee: number; exact: boolean; eta: number | null; km: number | null; methods: PaymentMethod[] | null }
const QUOTE_TTL = 5 * 60_000
const quotes = new Map<string, { at: number; answer: Promise<Quote> }>()
/** Ответ помним пять минут: сервер считает не больше 20 расчётов в минуту. */
export function deliveryQuote(lat: number, lng: number): Promise<Quote> {
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`
  const hit = quotes.get(key)
  if (hit && Date.now() - hit.at < QUOTE_TTL) return hit.answer
  const answer = api<Box | null>(`/orders/delivery-quote${query({ lat, lng })}`).then((r) => {
    const list = r?.payment_methods
    const eta = Number(r?.eta_min)
    const km = Number(r?.distance_km)
    return {
      fee: Math.max(0, num(r?.delivery_fee)),
      exact: r?.exact !== false,
      eta: eta > 0 ? Math.round(eta) : null,
      km: km > 0 ? km : null,
      methods: Array.isArray(list) ? PAYMENT_METHODS.filter((m) => list.includes(m)) : null,
    }
  })
  quotes.set(key, { at: Date.now(), answer })
  answer.catch(() => quotes.delete(key))
  return answer
}

export type OrderItem = { menu_id: number; name: string; price: number; quantity: number; sum: number }

export type Order = {
  id: number
  track_token: string
  type: OrderType
  status: OrderStatus
  status_label?: string
  items: OrderItem[]
  items_total: number
  delivery_fee: number
  total: number
  address: string | null
  lat: number | null
  lng: number | null
  scheduled_at: string | null
  comment: string | null
  payment_method: PaymentMethod
  payment_status: PaymentStatus
  pay_url: string | null
  can_cancel: boolean
  /** Курьера присылает Tez Yetkaz: его может не быть вовсе, а телефона — тем более. */
  courier: { name?: string | null; phone?: string | null } | null
  /** Этап у курьерской службы. Поля нет у самовывоза и пока заказ не ушёл в Tez Yetkaz. */
  delivery?: { status: DeliveryStage; label?: string | null; eta_min?: number | null } | null
  cancel_reason: string | null
  createdAt: string
}

export type Address = { id: number; title: string; address: string; lat: number; lng: number }
export type CustomerProfile = { id: number; phone: string; full_name: string | null; telegram_username?: string | null; addresses?: Address[] }
export type Device = { id: number | string; user_agent: string | null; last_used_at: string | null; created_at: string; current: boolean }

export type Reservation = {
  id: number
  status: ReservationStatus
  reserved_at: string
  guests: number
  comment: string | null
  table_label: string | null
  /** Стол с плана зала. Поля нет, пока backend не знает о залах. */
  table_id?: number | null
  table?: { id: number; label?: string | null; seats?: number | null; hall_id?: number; hall_name?: string } | null
  order_id: number | null
}

/* ---------- время ---------- */

/** Дата и время кафе → ISO с часовым поясом Ташкента (круглый год +05:00). */
export const cafeIso = (date: string, time: string) => `${date}T${time}:00+05:00`

/** ISO → «16 дек., 19:30» по времени кафе. */
export function formatMoment(iso: string | null | undefined, lang: Locale, withDate = true) {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return ''
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso))
  const get = (type: string) => p.find((x) => x.type === type)?.value ?? ''
  const time = `${get('hour')}:${get('minute')}`
  if (!withDate) return time
  const months =
    lang === 'ru'
      ? ['янв.', 'фев.', 'мар.', 'апр.', 'мая', 'июн.', 'июл.', 'авг.', 'сен.', 'окт.', 'ноя.', 'дек.']
      : ['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek']
  return `${get('day')} ${months[Number(get('month')) - 1]}, ${time}`
}

/* ---------- подписи ---------- */

type Labels<K extends string> = Record<Locale, Record<K, string>>

export const ORDER_STATUS: Labels<OrderStatus> = {
  ru: { pending: 'Ждёт подтверждения', preparing: 'Готовится', ready: 'Готов', on_the_way: 'В пути', delivered: 'Выполнен', cancelled: 'Отменён' },
  uz: { pending: 'Kutilmoqda', preparing: 'Tayyorlanmoqda', ready: 'Tayyor', on_the_way: 'Yo‘lda', delivered: 'Topshirildi', cancelled: 'Bekor qilindi' },
}
export const ORDER_TYPE: Labels<OrderType> = {
  ru: { delivery: 'Доставка', pickup: 'Самовывоз', dine_in: 'В кафе' },
  uz: { delivery: 'Yetkazib berish', pickup: 'Olib ketish', dine_in: 'Kafeda' },
}
export const PAYMENT: Labels<PaymentMethod> = {
  ru: { cash: 'Наличными', card_on_delivery: 'Картой при получении', payme: 'Payme', click: 'Click' },
  uz: { cash: 'Naqd pul', card_on_delivery: 'Olganda karta orqali', payme: 'Payme', click: 'Click' },
}
/** Этап у курьерской службы. По-узбекски сервер присылает готовую подпись, это запасные. */
export const DELIVERY_STAGE: Labels<DeliveryStage> = {
  ru: { new: 'Ищем курьера', assigned: 'Курьер едет в кафе', onway: 'Курьер едет к вам', delivered: 'Доставлено', cancelled: 'Доставка отменена' },
  uz: { new: 'Kuryer kutilmoqda', assigned: 'Kuryer kafega kelyapti', onway: 'Kuryer sizga yo‘lda', delivered: 'Yetkazildi', cancelled: 'Yetkazish bekor qilindi' },
}
export const PAYMENT_STATUS: Labels<PaymentStatus> = {
  ru: { unpaid: 'Не оплачен', paid: 'Оплачен', refund_required: 'Нужен возврат', refunded: 'Деньги возвращены' },
  uz: { unpaid: 'To‘lanmagan', paid: 'To‘landi', refund_required: 'Pulni qaytarish kerak', refunded: 'Pul qaytarildi' },
}
export const RESERVATION_STATUS: Labels<ReservationStatus> = {
  ru: { pending: 'Ждёт подтверждения', confirmed: 'Подтверждена', seated: 'Гость за столом', completed: 'Гость ушёл', cancelled: 'Отменена', no_show: 'Гость не пришёл' },
  uz: { pending: 'Kutilmoqda', confirmed: 'Tasdiqlandi', seated: 'Mehmon o‘tiribdi', completed: 'Mehmon ketdi', cancelled: 'Bekor qilindi', no_show: 'Mehmon kelmadi' },
}
/** Те же статусы словами для самого гостя («Мои брони»). */
export const MY_RESERVATION_STATUS: Labels<ReservationStatus> = {
  ru: { pending: 'Ждёт подтверждения', confirmed: 'Подтверждена', seated: 'Вы в кафе', completed: 'Визит завершён', cancelled: 'Отменена', no_show: 'Вы не пришли' },
  uz: { pending: 'Kutilmoqda', confirmed: 'Tasdiqlandi', seated: 'Siz kafedasiz', completed: 'Tashrif yakunlandi', cancelled: 'Bekor qilindi', no_show: 'Kelmadingiz' },
}
