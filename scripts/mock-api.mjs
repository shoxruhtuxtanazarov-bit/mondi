// Тестовый стенд: ведёт себя как backend кафе по FRONTEND_TZ.md, но живёт в памяти.
// Нужен, чтобы проверять сайт и панель, не создавая настоящих заказов.
//
//   npm run mock       — стенд на http://localhost:4010/api
//   npm run dev:mock   — сайт, подключённый к стенду (http://localhost:5195)
//
// Код из «Telegram» всегда 12345. Номер, кончающийся на 00, «ещё не привязан к боту».
// Сотрудники (пароль у всех test1234):
//   +998900000001 SUPER_ADMIN · 02 ADMIN · 03 OPERATOR · 04 старый курьер (заблокирован)
// Супер-админ входит в два шага: после пароля нужен код из «Telegram» (тот же 12345), 5 неверных кодов — пароль заново.
//   POST /api/mock/super-bot { "linked": false } — номер супер-админа «ещё не привязан к боту»; { "linked": true } — привязан, код «пришёл».
//   RESEND_IN=3 — повторная отправка кода через 3 секунды вместо 60 (для проверок).
//
// Доставку ведёт «Tez Yetkaz»: подтверждённый заказ на доставку через секунду «уходит» к ним.
//   Комментарий заказа с «TY-FAIL» — первая отправка не удаётся; с «TY-CALL» — отмена до них не доходит.
//   POST /api/mock/ty/:id { "event": "courier" | "ready" | "on_the_way" | "delivered" | "cancel" } — ответ партнёра.
//   TY=off — Tez Yetkaz «не подключён»: цену доставки ставит кафе, курьеру можно платить картой.
//   NO_TOYS=1 — оформление есть, но своего фона и игрушек сервер ещё не знает (лишние поля → 400).
//   QUOTE=rough — цена доставки приблизительная (exact: false); QUOTE=off — адреса /orders/delivery-quote нет (старый сервер).
//   POST /api/mock/ty/:id понимает и «assigned» — курьер назначен и едет в кафе.
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import { Server } from 'socket.io'

const PORT = Number(process.env.PORT) || 4010
const CODE = '12345'
const PASSWORD = 'test1234'
const CAFE = { lat: 40.4897, lng: 68.7842 }
const snapshot = JSON.parse(readFileSync(new URL('../data/menu-snapshot.json', import.meta.url), 'utf8'))
const menu = snapshot.flatMap((c) => c.records.map((r) => ({ ...r, is_available: true, category_id: c.id, category: { id: c.id, name: c.name, sort: c.sort } })))
menu[1].is_available = false
// Скидка (ТЗ, A10): backend сам считает цену со скидкой и округляет вниз до 100 сум; заказ считается по ней же.
menu[0].discount = '20'
menu[5].discount = '15'
const finalPrice = (d) => {
  const price = Number(d.price)
  if (!Number.isFinite(price) || price <= 0) return null
  const k = Number(d.discount) || 0
  return k > 0 ? Math.floor((price * (100 - k)) / 100 / 100) * 100 : price
}
const dishView = (d) => ({ ...d, final_price: finalPrice(d) })
const categories = snapshot.map(({ id, name, sort, image }) => ({ id, name, sort, image }))
const photos = new Map() // имя → { type, data }
const asBool = (v) => v === true || v === 'true'
function dishFields(body) {
  const b = { ...dto(body, ['name', 'sort', 'image', 'price', 'discount', 'description', 'category_id', 'type', 'new', 'is_available', 'is_archived']) }
  for (const key of ['type', 'new', 'is_available', 'is_archived']) if (key in b) b[key] = asBool(b[key])
  if ('sort' in b) b.sort = Number(b.sort)
  if ('discount' in b) {
    b.discount = String(b.discount ?? '').trim()
    if (b.discount !== '' && !/^\d{1,2}$/.test(b.discount)) fail(400, ['discount: 0 dan 99 gacha butun son'])
  }
  if ('category_id' in b) {
    b.category_id = Number(b.category_id)
    const c = categories.find((x) => x.id === b.category_id) ?? fail(400, 'Turkum topilmadi')
    b.category = { id: c.id, name: c.name, sort: c.sort }
  }
  return b
}
const categoryFields = (body) => { const b = { ...dto(body, ['name', 'sort', 'image', 'is_archived']) }; if ('sort' in b) b.sort = Number(b.sort); if ('is_archived' in b) b.is_archived = asBool(b.is_archived); return b }
// Архив (ТЗ, B7): блюдо или категория не видны гостям, но данные и фото остаются. Архивная категория прячет и свои блюда.
const shelved = (d) => Boolean(categories.find((c) => c.id === d.category_id)?.is_archived)
const onSale = (d) => !d.is_archived && !shelved(d)
async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const raw = Buffer.concat(chunks)
  const type = req.headers['content-type'] ?? ''
  if (!type.startsWith('multipart/form-data')) return raw.length ? JSON.parse(raw.toString()) : {}
  const body = {}
  for (const [key, value] of await new Response(raw, { headers: { 'Content-Type': type } }).formData()) {
    if (typeof value === 'string') body[key] = value
    else {
      body[key] = `${token(8)}.jpg`
      photos.set(body[key], { type: value.type, data: Buffer.from(await value.arrayBuffer()) })
    }
  }
  return body
}

const id = ((n) => () => ++n)(150)
const token = (n = 24) => randomBytes(n).toString('hex')

// Вход супер-админа в два шага: ключ входа → { сотрудник, попытки, когда начат, когда отправлен код, отправлен ли }.
const RESEND_IN = Number(process.env.RESEND_IN) || 60
const superLogins = new Map()
let superBot = true
const maskPhone = (p) => `${p.slice(0, 6)}*****${p.slice(-2)}`
function superLogin(login_token) {
  const l = superLogins.get(login_token) ?? fail(400, ['login_token noto‘g‘ri'])
  if (Date.now() - l.at > 15 * 60_000) { superLogins.delete(login_token); fail(400, 'Kirish muddati tugagan. Parol bilan qaytadan kiring.') }
  return l
}
const twoFactor = (login_token) => {
  const l = superLogins.get(login_token)
  return { message: 'Telegram code required', two_factor: true, status: l.sent ? 'code_sent' : 'telegram_required', login_token, phone: maskPhone(l.staff.phone), expires_in: 300, resend_in: RESEND_IN, bot_url: 'https://t.me/mondi_test_bot?start=verify' }
}
function staffSession(s) {
  const t = `staff.${token()}`
  staffTokens.set(t, s)
  return { message: 'ok', tokens: { access_token: t }, admin: publicStaff(s) }
}
const now = () => new Date().toISOString()
const customers = []
const otps = new Map()
const tgLogins = new Map() // state → { site, until }
const tgCodes = new Map() // code → { state, who, until }
const customerTokens = new Map() // token → { id, customer, user_agent, created_at, last_used_at }
const staffTokens = new Map()
const orders = []
const reservations = []
const staff = ['SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'COURIER'].map((role, i) => ({
  // Старая учётка курьера осталась в списке заблокированной: войти под ней нельзя.
  id: i + 1, name: ['Супер админ', 'Админ Нодира', 'Оператор Мадина', 'Курьер Жасур'][i], phone: `+99890000000${i + 1}`, password: PASSWORD, role, is_active: role !== 'COURIER',
}))

class Fail extends Error {
  constructor(status, message, extra = {}) {
    super(String(message))
    Object.assign(this, { status, body: { message, ...extra } })
  }
}
const fail = (...args) => { throw new Fail(...args) }
/** Ответ не в JSON: пустой 204 или файл. */
class Raw { constructor(status, headers = {}, data = '') { Object.assign(this, { status, headers, data }) } }

// Как ValidationPipe на backend: лишнее поле — сразу 400.
function dto(body, allowed) {
  const extra = Object.keys(body).filter((k) => !allowed.includes(k))
  if (extra.length) fail(400, extra.map((k) => `property ${k} should not exist`))
  return body
}
const phone = (v) => {
  const d = String(v ?? '').replace(/\D/g, '').replace(/^998/, '')
  return d.length === 9 ? `+998${d}` : fail(400, ['Telefon raqam noto‘g‘ri'])
}
const text = (v, min, max, label) => (typeof v === 'string' && v.trim().length >= min && v.length <= max ? v.trim() : fail(400, [`${label}: ${min}–${max} belgi`]))
const bearer = (req) => (req.headers.authorization ?? '').replace(/^Bearer /, '')

const BLOCKED = 'Buyurtma berish imkoniyati cheklangan'
function customerOf(req) {
  const s = customerTokens.get(bearer(req)) ?? fail(401, 'Tizimga kiring')
  s.last_used_at = now()
  return s
}
const customerView = ({ id, phone, full_name, addresses = [], createdAt }) => ({ id, phone, full_name, phone_verified: true, telegram_username: null, addresses, created_at: createdAt })
const nameOf = (s, b) => (b.full_name === undefined ? (s.customer.full_name ?? fail(400, ['F.I.O.: 2–150 belgi'])) : text(b.full_name, 2, 150, 'F.I.O.'))
const closeSessions = (who) => { for (const [t, s] of customerTokens) if (who(t, s)) customerTokens.delete(t) }
function addressBody(body) {
  const b = dto(body, ['title', 'address', 'lat', 'lng'])
  if (typeof b.lat !== 'number' || typeof b.lng !== 'number') fail(400, ['Xaritadan joyni tanlang'])
  return { title: text(b.title, 1, 50, 'title'), address: text(b.address, 5, 500, 'Manzil'), lat: b.lat, lng: b.lng }
}
function staffOf(req, ...roles) {
  const s = staffTokens.get(bearer(req))
  if (!s || !s.is_active) fail(401, 'Avtorizatsiyadan o‘tilmagan')
  if (roles.length && !roles.includes(s.role)) fail(403, 'Ruxsat yo‘q')
  return s
}
const OFFICE = ['SUPER_ADMIN', 'ADMIN', 'OPERATOR']
const ADMINS = ['SUPER_ADMIN', 'ADMIN']
const publicStaff = (s) => ({ ...s, password: undefined })
/** Кто из сотрудников сделал действие: в ответах о брони. */
const actor = (s) => ({ id: s.id, name: s.name, role: s.role })
/** Гостю не показываем, кто из сотрудников занимался его бронью. */
const STAFF_ONLY = ['guests_came', 'source', 'created_by', 'seated_by', 'by_staff']
const forGuest = (r) => Object.fromEntries(Object.entries(r).filter(([key]) => !STAFF_ONLY.includes(key)))

const LABEL = { pending: 'Kutilmoqda', preparing: 'Tayyorlanmoqda', ready: 'Tayyor', on_the_way: 'Yo‘lda', delivered: 'Yetkazildi', cancelled: 'Bekor qilindi' }
const STAGE = { new: 'Kuryer kutilmoqda', assigned: 'Kuryer restoranga yo‘lda', onway: 'Kuryer sizga yo‘lda', delivered: 'Yetkazildi', cancelled: 'Bekor qilindi' }
const pathOf = (o) => (o.type === 'delivery' ? ['pending', 'preparing', 'ready', 'on_the_way', 'delivered'] : ['pending', 'preparing', 'ready', 'delivered'])
const done = (o) => ['delivered', 'cancelled'].includes(o.status)
const online = (o) => ['payme', 'click'].includes(o.payment_method)
function allowed(o) {
  if (done(o)) return []
  const next = pathOf(o)[pathOf(o).indexOf(o.status) + 1]
  return [...(next === 'preparing' && online(o) && o.payment_status !== 'paid' ? [] : [next]), 'cancelled']
}
const view = (o) => ({
  id: o.id, track_token: o.track_token, type: o.type, status: o.status, status_label: LABEL[o.status], items: o.items, items_total: o.items_total, delivery_fee: o.delivery_fee,
  total: o.items_total + o.delivery_fee, address: o.address, lat: o.lat, lng: o.lng, scheduled_at: o.scheduled_at, comment: o.comment, payment_method: o.payment_method,
  payment_status: o.payment_status, pay_url: online(o) && o.payment_status === 'unpaid' && !done(o) ? 'https://example.com/pay' : null, can_cancel: o.status === 'pending' && o.payment_status !== 'paid',
  // Курьера присылает Tez Yetkaz: имени или телефона может не быть.
  courier: !done(o) && o.dispatch?.courier_name ? { name: o.dispatch.courier_name, phone: o.dispatch.courier_phone ?? null } : null,
  delivery: o.dispatch?.partner_status ? { status: o.dispatch.partner_status, label: STAGE[o.dispatch.partner_status] ?? null, eta_min: o.dispatch.eta_min ?? null } : null, cancel_reason: o.cancel_reason, createdAt: o.createdAt,
})
const staffView = (o) => ({ ...view(o), source: o.source, customer_name: o.customer_name, customer_phone: o.customer_phone, dispatch: o.dispatch ?? null, history: o.history, allowed_statuses: allowed(o) })

// ---------- Tez Yetkaz ----------
const TY_ON = process.env.TY !== 'off'
/** Цена доставки до точки: Tez Yetkaz считает по расстоянию, без него доставку назначает кафе. */
function quote(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) fail(400, ['lat, lng: son bo‘lishi kerak'])
  const d = km(CAFE, { lat, lng })
  if (d > 20) fail(400, 'Manzil yetkazib berish hududidan tashqarida')
  const online = [...(process.env.PAYME ? ['payme'] : [])]
  if (!TY_ON) return { distance_km: null, eta_min: null, delivery_fee: 0, exact: true, payment_methods: ['cash', 'card_on_delivery', ...online] }
  return { distance_km: Math.round(d * 10) / 10, delivery_fee: 8000 + Math.round(d * 2) * 1000, eta_min: Math.round(18 + d * 4), exact: process.env.QUOTE !== 'rough', payment_methods: ['cash', ...online] }
}
/** Объект всякий раз новый: по этому рассылка событий видит, что он изменился. */
const setDispatch = (o, patch) => { o.dispatch = { status: 'queued', attempts: 0, next_attempt_at: null, sent_at: null, last_error: null, external_id: null, cancel_state: null, partner_status: null, eta_min: null, courier_name: null, courier_phone: null, last_callback_at: null, ...o.dispatch, ...patch } }
function dispatch(o) {
  if (!TY_ON) return setDispatch(o, { status: 'not_configured' })
  // Заказ ко времени уходит партнёру ближе к сроку: за 45 минут.
  const later = o.scheduled_at && !o.dispatch ? new Date(o.scheduled_at).getTime() - 45 * 60_000 : 0
  if (later > Date.now() + 60_000) return setDispatch(o, { status: 'queued', attempts: 0, last_error: null, next_attempt_at: new Date(later).toISOString() })
  setDispatch(o, { status: 'queued', last_error: null, next_attempt_at: now() })
  setTimeout(() => live(() => {
    if (o.dispatch?.status !== 'queued' || done(o)) return
    const attempts = o.dispatch.attempts + 1
    if (partnerPaused()) setDispatch(o, { status: 'failed', attempts, last_error: 'Tez Yetkaz pauzada: buyurtma qabul qilinmadi' })
    else if (/TY-FAIL/i.test(o.comment ?? '') && attempts === 1) setDispatch(o, { status: 'failed', attempts, last_error: 'Tez Yetkaz javob bermadi (timeout)' })
    else setDispatch(o, { status: 'sent', attempts, sent_at: now(), external_id: String(118000 + o.id), partner_status: 'new' })
  }), 1200)
}
function setStatus(o, status, by, note) {
  if (!allowed(o).includes(status)) fail(400, `«${LABEL[o.status]}» → «${LABEL[status] ?? status}» mumkin emas`)
  o.status = status
  if (status === 'cancelled') {
    o.cancel_reason = note || null
    if (o.payment_status === 'paid') o.payment_status = 'refund_required'
    if (o.dispatch?.status === 'queued') setDispatch(o, { status: 'cancelled' })
    else if (o.dispatch?.status === 'sent' && !o.by_partner) setDispatch(o, { cancel_state: /TY-CALL/i.test(o.comment ?? '') ? 'call_required' : 'done' })
  }
  // Подтверждённый заказ на доставку сразу уходит в Tez Yetkaz.
  if (status === 'preparing' && o.type === 'delivery' && !o.dispatch) dispatch(o)
  o.history.push({ id: id(), status, status_label: LABEL[status], changed_by: by, note: note ?? null, createdAt: now() })
}
function lines(items) {
  if (!Array.isArray(items) || !items.length || items.length > 50) fail(400, ['items: 1–50 ta'])
  return items.map((row) => {
    dto(row, ['menu_id', 'quantity'])
    const dish = menu.find((m) => m.id === row.menu_id && onSale(m)) ?? fail(400, 'Taom topilmadi')
    if (!dish.is_available) fail(400, `«${dish.name}» hozircha yo‘q`)
    if (!Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > 50) fail(400, ['quantity: 1–50'])
    const price = finalPrice(dish) ?? 0
    return { menu_id: dish.id, name: dish.name, price, quantity: row.quantity, sum: price * row.quantity }
  })
}
function makeOrder(customer, data) {
  const items = data.items
  const o = {
    id: id(), track_token: token(), source: 'site', status: 'pending', payment_status: 'unpaid', payment_method: 'cash', address: null, lat: null, lng: null, scheduled_at: null, comment: null,
    dispatch: null, cancel_reason: null, createdAt: now(), customer_name: customer.full_name, customer_phone: customer.phone, customer_id: customer.id,
    items_total: items.reduce((n, x) => n + x.sum, 0), delivery_fee: data.type === 'delivery' ? (TY_ON && Number.isFinite(data.lat) ? quote(data.lat, data.lng).delivery_fee : 10000) : 0, history: [{ id: id(), status: 'pending', status_label: LABEL.pending, changed_by: null, note: null, createdAt: now() }], ...data,
  }
  orders.unshift(o)
  return o
}
const minutesTo = (iso) => (new Date(iso) - Date.now()) / 60000
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 84)
const paged = (list, q, size = 20) => {
  const page = Number(q.get('page')) || 1
  // В таком конверте постраничные списки отдаёт и настоящий backend (/category/:id/page).
  return { status: 200, message: 'ok', data: { records: list.slice((page - 1) * size, page * size), pagination: { currentPage: page, total_pages: Math.max(1, Math.ceil(list.length / size)), total_count: list.length } } }
}
const between = (iso, q) => (!q.get('from') || iso.slice(0, 10) >= q.get('from')) && (!q.get('to') || iso.slice(0, 10) <= q.get('to'))
const inList = (value, list) => !list || list.split(',').includes(value)
const find = (list, value, message = 'Buyurtma topilmadi') => list.find((x) => x.id === Number(value)) ?? fail(404, message)


// ---------- оформление сайта (BACKEND_TZ_THEME.md). NO_THEME=1 — backend, где оформления ещё нет. ----------
const NO_THEME = Boolean(process.env.NO_THEME)
const themeOn = () => { if (NO_THEME) fail(404, 'Cannot GET /api/theme') }
// NO_TOYS=1 — backend, который хранит тему, но ещё не знает своего фона и игрушек (раздел 5 ТЗ): лишние поля → 400.
const NO_TOYS = Boolean(process.env.NO_TOYS)
const theme = { mode: 'auto', theme: null, effects: true, greeting_ru: null, greeting_uz: null, events: [], ...(NO_TOYS ? {} : { background: null, toys: [] }) }
const TOY_KINDS = ['bauble', 'bell', 'lantern', 'star', 'snowflake', 'gift', 'tree', 'snowman', 'candy', 'heart', 'balloon', 'flower', 'moon']
const hex = (v, label) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : fail(400, [`${label}: #rrggbb`]))
const num = (v, min, max, label) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fail(400, [`${label}: ${min}–${max}`]))
function themeExtra(b) {
  if (NO_TOYS) return {}
  let background = null
  if (b.background != null) {
    const g = dto(b.background, ['from', 'to'])
    background = { from: hex(g.from, 'background.from'), to: hex(g.to, 'background.to') }
  }
  if (!Array.isArray(b.toys ?? []) || (b.toys ?? []).length > 24) fail(400, ['toys: 24 tagacha'])
  const toys = (b.toys ?? []).map((raw, i) => {
    const t = dto(raw, ['kind', 'x', 'y', 'size', 'color'])
    if (!TOY_KINDS.includes(t.kind) && !(typeof t.kind === 'string' && /^[a-z0-9_]{1,20}$/.test(t.kind))) fail(400, [`toys[${i}].kind: a-z, 0-9, _ (1–20)`])
    return { kind: t.kind, x: num(t.x, 0, 100, `toys[${i}].x`), y: num(t.y, 0, 100, `toys[${i}].y`), size: num(t.size, 28, 200, `toys[${i}].size`), color: t.color == null ? null : hex(t.color, `toys[${i}].color`) }
  })
  return { background, toys }
}
const themeWord = (v, label) => (typeof v === 'string' && /^[a-z0-9_]{1,30}$/.test(v) ? v : fail(400, [`${label}: a-z, 0-9, _ (1–30)`]))
const greet = (v, label) => (v == null || v === '' ? null : typeof v === 'string' && v.trim().length <= 80 ? v.trim() : fail(400, [`${label}: 80 belgigacha`]))
const isoDay = (v, label) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : fail(400, [`${label}: YYYY-MM-DD`]))
function themeBody(body) {
  const b = dto(body, ['mode', 'theme', 'effects', 'greeting_ru', 'greeting_uz', 'events', ...(NO_TOYS ? [] : ['background', 'toys'])])
  if (!['auto', 'manual', 'off'].includes(b.mode)) fail(400, ['mode: auto | manual | off'])
  if (typeof b.effects !== 'boolean') fail(400, ['effects: boolean'])
  if (b.mode === 'manual' && b.theme == null) fail(400, ['theme: mode=manual uchun majburiy'])
  if (!Array.isArray(b.events ?? []) || (b.events ?? []).length > 30) fail(400, ['events: 30 tagacha'])
  return {
    mode: b.mode,
    theme: b.theme == null ? null : themeWord(b.theme, 'theme'),
    effects: b.effects,
    greeting_ru: greet(b.greeting_ru, 'greeting_ru'),
    greeting_uz: greet(b.greeting_uz, 'greeting_uz'),
    ...themeExtra(b),
    events: (b.events ?? []).map((raw, i) => {
      const e = dto(raw, ['theme', 'date_from', 'date_to', 'greeting_ru', 'greeting_uz'])
      const from = isoDay(e.date_from, `events[${i}].date_from`)
      const to = isoDay(e.date_to, `events[${i}].date_to`)
      if (from > to) fail(400, [`events[${i}]: date_from > date_to`])
      return { id: id(), theme: themeWord(e.theme, `events[${i}].theme`), date_from: from, date_to: to, greeting_ru: greet(e.greeting_ru, 'greeting_ru'), greeting_uz: greet(e.greeting_uz, 'greeting_uz') }
    }).sort((a, b) => a.date_from.localeCompare(b.date_from)),
  }
}

// ---------- залы и столы (BACKEND_TZ_HALLS.md). NO_HALLS=1 — стенд ведёт себя как backend, где залов ещё нет. ----------
const NO_HALLS = Boolean(process.env.NO_HALLS)
const halls = []
const KINDS = ['table', 'chair', 'armchair', 'sofa', 'wall', 'fence', 'door', 'window', 'column', 'stairs', 'reception', 'bar', 'showcase', 'shelf', 'appliance', 'tv', 'plant', 'lamp', 'carpet', 'stage', 'kids', 'zone']
const FLOORS = ['wood', 'parquet', 'tile', 'checker', 'stone', 'concrete', 'carpet', 'grass']
const WALLS = ['full', 'low', 'none']
// Вид и цвет предмета сервер не толкует: короткое слово латиницей или пусто.
const word = (v, label) => (v == null || v === '' ? null : typeof v === 'string' && /^[a-z0-9_]{1,20}$/.test(v) ? v : fail(400, [`${label}: a-z, 0-9, _ (1–20)`]))
const TABLE_HOLD_MIN = 120
const whole = (v, min, max, label) => (Number.isInteger(v) && v >= min && v <= max ? v : fail(400, [`${label}: ${min}–${max}`]))
const hallsOn = () => { if (NO_HALLS) fail(404, 'Cannot GET /api/halls') }
const hallView = (h) => ({ ...h, items: h.items.map((x) => ({ ...x, hall_id: h.id })) })
const hallList = (all) => halls.filter((h) => all || h.is_public).sort((a, b) => a.sort - b.sort || a.id - b.id).map(hallView)
function hallBody(body, old) {
  const b = dto(body, ['name', 'width', 'length', 'floor', 'walls', 'wall_color', 'is_public', 'sort'])
  const h = { ...old }
  if (!old || 'name' in b) h.name = text(b.name, 1, 60, 'name')
  if (!old || 'width' in b) h.width = whole(b.width, 200, 5000, 'width')
  if (!old || 'length' in b) h.length = whole(b.length, 200, 5000, 'length')
  if ('floor' in b) h.floor = FLOORS.includes(b.floor) ? b.floor : fail(400, [`floor: ${FLOORS.join(', ')}`])
  if ('walls' in b) h.walls = WALLS.includes(b.walls) ? b.walls : fail(400, [`walls: ${WALLS.join(', ')}`])
  if ('wall_color' in b) h.wall_color = word(b.wall_color, 'wall_color')
  if ('is_public' in b) h.is_public = typeof b.is_public === 'boolean' ? b.is_public : fail(400, ['is_public: boolean'])
  if ('sort' in b) h.sort = whole(b.sort, 0, 1000, 'sort')
  if (halls.some((x) => x.id !== h.id && x.name.toLowerCase() === h.name.toLowerCase())) fail(409, 'Bunday nomli zal bor')
  return h
}
function hallItems(hall, list) {
  if (!Array.isArray(list) || list.length > 300) fail(400, ['items: 0–300 ta'])
  const labels = new Set()
  // Повтор id — не ошибка: первый предмет остаётся оригиналом, следующие создаются как новые (ТЗ 8).
  const taken = new Set()
  return list.map((raw) => {
    const b = dto(raw, ['id', 'kind', 'x', 'y', 'width', 'depth', 'rotation', 'label', 'seats', 'shape', 'is_bookable', 'style', 'color', 'bare'])
    if (!KINDS.includes(b.kind)) fail(400, [`kind: ${KINDS.join(', ')}`])
    if (b.id !== undefined && !hall.items.some((x) => x.id === b.id)) fail(400, [`items.id ${b.id}: bu zalda bunday element yo‘q`])
    const table = b.kind === 'table'
    const own = b.id !== undefined && !taken.has(b.id) ? b.id : undefined
    if (own !== undefined) taken.add(own)
    // bare отдельно не хранится: у стола он уезжает в конец style («wood_bare»), в ответе его нет.
    const style = word(b.style, 'style')
    const bare = table && b.bare === true && !String(style ?? '').endsWith('_bare')
    const label = b.label == null || b.label === '' ? null : text(b.label, 1, 30, 'label')
    if (table) {
      if (!label) fail(400, ['Stol uchun label majburiy'])
      if (labels.has(label.toLowerCase())) fail(400, [`«${label}» stoli ikki marta kiritilgan`])
      labels.add(label.toLowerCase())
    }
    return {
      id: own ?? id(), kind: b.kind, x: whole(b.x, 0, hall.width, 'x'), y: whole(b.y, 0, hall.length, 'y'), width: whole(b.width, 10, 5000, 'width'), depth: whole(b.depth, 5, 5000, 'depth'),
      rotation: whole(b.rotation ?? 0, 0, 359, 'rotation'), label, seats: table ? whole(b.seats, 1, 30, 'seats') : null,
      shape: table ? (['round', 'rect'].includes(b.shape) ? b.shape : fail(400, ['shape: round, rect'])) : null, is_bookable: table ? b.is_bookable !== false : false,
      style: bare ? `${style ?? 'wood'}_bare` : style, color: word(b.color, 'color'),
    }
  })
}
const tableOf = (tableId) => { for (const h of halls) { const t = h.items.find((x) => x.id === tableId && x.kind === 'table'); if (t) return { hall: h, table: t } } return null }
// Стол держит бронь на своё время, а севший гость — ближайшие два часа от «сейчас», пока оператор не освободит стол.
const holds = (r, at) => r.table_id && (
  r.status === 'seated' ? new Date(at) - Date.now() < TABLE_HOLD_MIN * 60000
    : ['pending', 'confirmed'].includes(r.status) && Math.abs(new Date(r.reserved_at) - new Date(at)) < TABLE_HOLD_MIN * 60000)
const sitsAt = (tableId, except = 0) => reservations.find((r) => r.id !== except && r.table_id === tableId && r.status === 'seated')
const hhmm = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))
/** Проверки оператора (ТЗ, B4): за столом сидят — 409 TableSeated; рядом по времени бронь — 409 TableBooked, обходится force. */
function tableFree(tableId, at, force, except = 0) {
  if (sitsAt(tableId, except) && new Date(at) - Date.now() < TABLE_HOLD_MIN * 60000) fail(409, 'Stolda mehmon o‘tiribdi. Avval stolni bo‘shating.', { error: 'TableSeated' })
  const near = reservations.find((r) => r.id !== except && r.table_id === tableId && ['pending', 'confirmed'].includes(r.status) && Math.abs(new Date(r.reserved_at) - new Date(at)) < TABLE_HOLD_MIN * 60000)
  if (near && !force) fail(409, `Bu stolga soat ${hhmm(near.reserved_at)} ga bron bor`, { error: 'TableBooked' })
}
const busyTables = (at, except = 0) => [...new Set(reservations.filter((r) => r.id !== except && holds(r, at)).map((r) => r.table_id))]
/** Сажает бронь за стол (или снимает с него). Гостю доступны только открытые залы и столы, куда помещается компания. */
function seat(r, tableId, guest) {
  if (tableId === null) return Object.assign(r, { table_id: null, table: null })
  const found = Number.isInteger(tableId) ? tableOf(tableId) : null
  if (!found) fail(400, ['Stol topilmadi'])
  const { hall, table } = found
  if (guest && (!hall.is_public || !table.is_bookable)) fail(400, ['Bu stolni band qilib bo‘lmaydi'])
  if (guest && table.seats < r.guests) fail(400, [`Bu stol ${table.seats} kishilik`])
  if (busyTables(r.reserved_at, r.id).includes(table.id)) fail(409, 'Bu stol shu vaqtga band')
  return Object.assign(r, { table_id: table.id, table: { id: table.id, label: table.label, seats: table.seats, hall_id: hall.id, hall_name: hall.name }, table_label: `${hall.name} · ${table.label}` })
}
const unseat = (gone) => { for (const r of reservations) if (r.table_id && gone(r.table_id)) Object.assign(r, { table_id: null, table: null }) }

/* ---------- приём заказов и броней: каждую услугу можно на время остановить ---------- */

const SERVICES = ['delivery', 'pickup', 'dine_in', 'booking']
const ordering = Object.fromEntries(SERVICES.map((key) => [key, { is_open: true, reopen_at: null, message_uz: null, message_ru: null, updated_by: null, updated_at: null }]))
/** Пауза Tez Yetkaz: отдельный рычаг админа. is_open: null — из панели ещё не управляли. */
const partner = { connected: TY_ON, is_open: null, reopen_at: null, message_uz: null, message_ru: null, updated_by: null, updated_at: null }
const partnerPaused = () => partner.connected && partner.is_open === false
/** Время открытия пришло — услуга открывается сама, без сигнала в сокет. */
function reopenDue() {
  if (partnerPaused() && partner.reopen_at && Date.parse(partner.reopen_at) <= Date.now()) Object.assign(partner, { is_open: true, reopen_at: null, message_uz: null, message_ru: null })
  for (const key of SERVICES) {
    const s = ordering[key]
    if (!s.is_open && s.reopen_at && Date.parse(s.reopen_at) <= Date.now()) Object.assign(s, { is_open: true, reopen_at: null, message_uz: null, message_ru: null })
  }
}
const orderingView = (forStaff) => {
  reopenDue()
  return Object.fromEntries(SERVICES.map((key) => {
    const { updated_by, updated_at, ...open } = ordering[key]
    // Гостю доставка закрыта и при паузе Tez Yetkaz; сотруднику его рычаг виден отдельно, delivery не меняется.
    if (!forStaff && key === 'delivery' && open.is_open && partnerPaused()) return [key, { is_open: false, reopen_at: partner.reopen_at, message_uz: partner.message_uz, message_ru: partner.message_ru }]
    return [key, forStaff ? { ...open, updated_by, updated_at } : open]
  }))
}
/** Гость прислал заказ или бронь, а услуга остановлена. */
function mustBeOpen(key) {
  reopenDue()
  if (!ordering[key].is_open) fail(400, ordering[key].message_uz || 'Vaqtincha to‘xtatilgan', { error: 'OrderingClosed' })
  if (key === 'delivery' && partnerPaused()) fail(400, partner.message_uz || 'Vaqtincha to‘xtatilgan', { error: 'OrderingClosed' })
}
const partnerView = () => (reopenDue(), { ...partner })
function patchPartner(body, me) {
  const one = dto(body, ['is_open', 'reopen_at', 'message_uz', 'message_ru'])
  if (!partner.connected) fail(400, 'Tez Yetkaz ulanmagan')
  if (typeof one.is_open !== 'boolean') fail(400, ['is_open: true yoki false'])
  const at = one.is_open || one.reopen_at == null ? null : Date.parse(one.reopen_at)
  if (at !== null && (Number.isNaN(at) || at <= Date.now() || at > Date.now() + 30 * 86_400_000)) fail(400, ['reopen_at: kelajakda, 30 kundan oshmasin'])
  const reason = (v, label) => (v == null || v === '' ? null : typeof v === 'string' && v.length <= 200 ? v.trim() : fail(400, [`${label}: 200 belgigacha`]))
  const next = one.is_open ? { is_open: true, reopen_at: null, message_uz: null, message_ru: null } : { is_open: false, reopen_at: at === null ? null : new Date(at).toISOString(), message_uz: reason(one.message_uz, 'message_uz'), message_ru: reason(one.message_ru, 'message_ru') }
  // Стенд: причина «TY-REFUSE» — Tez Yetkaz «не принял» паузу, состояние прежнее.
  if (/TY-REFUSE/i.test(next.message_uz ?? '')) fail(502, 'Tez Yetkaz pauzani qabul qilmadi (timeout)', { error: 'PartnerPauseFailed' })
  Object.assign(partner, next, { updated_by: actor(me), updated_at: now() })
  io.to('office').emit('ordering:updated', {})
  return partnerView()
}
function patchOrdering(body, me) {
  const b = dto(body, SERVICES)
  const next = {}
  for (const key of SERVICES) {
    if (b[key] === undefined) continue
    const one = dto(b[key], ['is_open', 'reopen_at', 'message_uz', 'message_ru'])
    if (typeof one.is_open !== 'boolean') fail(400, [`${key}.is_open: true yoki false`])
    if (one.is_open) { next[key] = { is_open: true, reopen_at: null, message_uz: null, message_ru: null }; continue }
    const at = one.reopen_at == null ? null : Date.parse(one.reopen_at)
    if (at !== null && (Number.isNaN(at) || at <= Date.now() || at > Date.now() + 30 * 86_400_000)) fail(400, [`${key}.reopen_at: kelajakda, 30 kundan oshmasin`])
    const reason = (v, label) => (v == null || v === '' ? null : typeof v === 'string' && v.length <= 200 ? v.trim() : fail(400, [`${label}: 200 belgigacha`]))
    next[key] = { is_open: false, reopen_at: at === null ? null : new Date(at).toISOString(), message_uz: reason(one.message_uz, 'message_uz'), message_ru: reason(one.message_ru, 'message_ru') }
  }
  // Проверили всё — только теперь меняем: запрос либо проходит целиком, либо не меняет ничего.
  // Tez Yetkaz этот запрос не трогает: у него свой адрес.
  for (const key of Object.keys(next)) Object.assign(ordering[key], next[key], { updated_by: actor(me), updated_at: now() })
  if (Object.keys(next).length) io.to('office').emit('ordering:updated', {})
  return orderingView(true)
}

/* ---------- отзывы и официанты ---------- */

const COMMENTS_PER_MINUTE = 6
const comments = []
const employees = []
const aboutCafe = (x) => x.target_type === 'restaurant'
const aboutWaiter = (employeeId) => (x) => x.target_type === 'employee' && x.target_id === employeeId
const cafeDate = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date(iso))
/** Понедельник недели, в которую попадает день. */
const weekStart = (day) => {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}
function inSpan(iso, span, value) {
  if (!span) return true
  const day = cafeDate(iso)
  if (span === 'day') return /^\d{4}-\d{2}-\d{2}$/.test(value) ? day === value : fail(400, ['Sana: YYYY-MM-DD'])
  if (span === 'week') return /^\d{4}-\d{2}-\d{2}$/.test(value) ? weekStart(day) === weekStart(value) : fail(400, ['Sana: YYYY-MM-DD'])
  if (span === 'month') return /^\d{4}-\d{2}$/.test(value) ? day.startsWith(value) : fail(400, ['Oy: YYYY-MM'])
  if (span === 'year') return /^\d{4}$/.test(value) ? day.startsWith(value) : fail(400, ['Yil: YYYY'])
  return fail(404, 'Not found')
}
/** Как на сервере: средняя оценка строкой с двумя знаками, отзывы от старых к новым. */
function commentList(mine, span, value) {
  const list = comments.filter((x) => mine(x) && inSpan(x.createdAt, span, value))
  const totalRating = list.reduce((sum, x) => sum + x.rating, 0)
  return { totalComments: list.length, totalRating, avgRating: list.length ? (totalRating / list.length).toFixed(2) : 0, comments: list }
}
function waiterView(e, span, value) {
  const { totalComments, avgRating } = commentList(aboutWaiter(e.id), span, value)
  return { ...e, totalComments, avgRating }
}
function employeeBody(body, isNew) {
  const b = dto(body, ['full_name', 'phone_number', 'role', 'birthday'])
  const out = {}
  if (isNew || b.full_name !== undefined) out.full_name = text(b.full_name, 2, 100, 'full_name')
  if (isNew || b.phone_number !== undefined) out.phone_number = /^\+998\d{9}$/.test(b.phone_number ?? '') ? b.phone_number : fail(400, ['phone_number: +998XXXXXXXXX'])
  if (isNew || b.role !== undefined) out.role = text(b.role ?? 'ofitsiant', 2, 50, 'role')
  if (b.birthday !== undefined) out.birthday = b.birthday === null || /^\d{4}-\d{2}-\d{2}$/.test(b.birthday) ? b.birthday : fail(400, ['birthday: YYYY-MM-DD'])
  else if (isNew) out.birthday = null
  return out
}

// Дни и периоды отчётов: даты считаются по Ташкенту.
const addDays = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const daysBetween = (from, to) => Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86_400_000) + 1
const cafeHour = (iso) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', hourCycle: 'h23' }).format(new Date(iso)))
function period(q, fallbackDays) {
  const today = cafeDate(now())
  const from = q.get('from') || addDays(today, 1 - fallbackDays)
  const to = q.get('to') || today
  if (![from, to].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d))) || from > to) fail(400, 'Sana noto‘g‘ri')
  const days = daysBetween(from, to)
  if (days > 366) fail(400, 'Davr 1 yildan oshmasin')
  return { from, to, days, list: Array.from({ length: days }, (_, i) => addDays(from, i)), before: { from: addDays(from, -days), to: addDays(from, -1) } }
}
const within = (iso, p) => { const d = cafeDate(iso); return d >= p.from && d <= p.to }
const round1 = (n) => Math.round(n * 10) / 10
const share = (part, whole) => (whole ? round1((part / whole) * 100) : 0)

// Посещения сайта (ТЗ, A9 и B11). Одна запись — один визит: человек мог прийти несколько раз.
const visits = new Map() // session_id → { visitor, device, lang, start, last, pages, dishes, carts, checkout, order }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function saveVisit(b) {
  dto(b, ['visitor_id', 'session_id', 'device', 'lang', 'events', 'source', 'campaign', 'referrer'])
  const bad = []
  if (!UUID.test(b.visitor_id ?? '')) bad.push('visitor_id must be a UUID')
  if (!UUID.test(b.session_id ?? '')) bad.push('session_id must be a UUID')
  if (!['mobile', 'tablet', 'desktop'].includes(b.device)) bad.push('device: mobile, tablet, desktop')
  if (!['uz', 'ru'].includes(b.lang)) bad.push('lang: uz, ru')
  if (!Array.isArray(b.events) || b.events.length < 1 || b.events.length > 20) bad.push('events: 1–20 ta')
  if (bad.length) fail(400, bad)
  for (const e of b.events) {
    dto(e, ['type', 'menu_id'])
    if (!['page', 'dish', 'cart', 'checkout', 'order'].includes(e.type)) fail(400, ['type: page, dish, cart, checkout, order'])
    if ((e.type === 'dish' || e.type === 'cart') !== Number.isInteger(e.menu_id)) fail(400, [`menu_id: ${e.type}`])
  }
  let v = visits.get(b.session_id)
  if (!v) visits.set(b.session_id, (v = { source: b.source || (/instagram/.test(b.referrer ?? '') ? 'instagram' : /google/.test(b.referrer ?? '') ? 'google' : b.referrer === undefined ? 'unknown' : 'direct'), campaign: b.campaign || null, visitor: b.visitor_id, device: b.device, lang: b.lang, start: now(), last: now(), pages: 0, dishes: new Set(), carts: new Set(), checkout: false, order: false }))
  v.last = now()
  for (const e of b.events) {
    if (e.type === 'page') v.pages += 1
    else if (e.type === 'dish') v.dishes.add(e.menu_id)
    else if (e.type === 'cart') v.carts.add(e.menu_id)
    else v[e.type] = true
  }
}
function visitSources(list, byCampaign) {
  const found = new Map()
  for (const v of list) {
    if (byCampaign && !v.campaign) continue
    const key = byCampaign ? `${v.source}/${v.campaign}` : v.source
    if (!found.has(key)) found.set(key, [])
    found.get(key).push(v)
  }
  return [...found.values()].map((all) => {
    const ordered = all.filter((v) => v.order).length
    return { source: all[0].source, ...(byCampaign ? { campaign: all[0].campaign } : {}), visitors: new Set(all.map((v) => v.visitor)).size, sessions: all.length, cart_sessions: all.filter((v) => v.carts.size > 0).length, order_sessions: ordered, conversion_percent: share(ordered, all.length) }
  }).sort((a, b) => b.sessions - a.sessions)
}
function visitStats(q) {
  const p = period(q, 30)
  const all = [...visits.values()]
  const sum = (range) => {
    const list = all.filter((v) => within(v.start, range))
    const people = new Set(list.map((v) => v.visitor))
    const ordered = list.filter((v) => v.order).length
    return { list, people, summary: { visitors: people.size, sessions: list.length, page_views: list.reduce((n, v) => n + v.pages, 0), order_sessions: ordered, conversion_percent: share(ordered, list.length) } }
  }
  const cur = sum(p)
  const old = new Set(all.filter((v) => cafeDate(v.start) < p.from).map((v) => v.visitor))
  const step = (name, test) => { const n = cur.list.filter(test).length; return { step: name, sessions: n, percent: share(n, cur.list.length) } }
  const seen = new Map()
  for (const v of cur.list) {
    for (const idOf of v.dishes) { const row = seen.get(idOf) ?? seen.set(idOf, { views: 0, carts: 0, both: 0 }).get(idOf); row.views += 1; if (v.carts.has(idOf)) row.both += 1 }
    for (const idOf of v.carts) (seen.get(idOf) ?? seen.set(idOf, { views: 0, carts: 0, both: 0 }).get(idOf)).carts += 1
  }
  return {
    online_now: all.filter((v) => Date.now() - new Date(v.last) < 5 * 60_000).length,
    summary: { ...cur.summary, returning_visitors: [...cur.people].filter((x) => old.has(x)).length },
    previous: sum(p.before).summary,
    funnel: [step('visit', () => true), step('dish', (v) => v.dishes.size > 0), step('cart', (v) => v.carts.size > 0), step('checkout', (v) => v.checkout), step('order', (v) => v.order)],
    daily: p.list.map((date) => { const day = cur.list.filter((v) => cafeDate(v.start) === date); return { date, visitors: new Set(day.map((v) => v.visitor)).size, sessions: day.length, order_sessions: day.filter((v) => v.order).length } }),
    hours: Array.from({ length: 24 }, (_, hour) => ({ hour, sessions: cur.list.filter((v) => cafeHour(v.start) === hour).length })),
    dishes: [...seen].map(([menu_id, r]) => ({ menu_id, name: menu.find((d) => d.id === menu_id)?.name ?? `#${menu_id}`, views: r.views, carts: r.carts, cart_percent: share(r.both, r.views), attention: r.views >= 20 && share(r.both, r.views) < 5 }))
      .sort((a, b) => b.views - a.views || b.carts - a.carts).slice(0, 50),
    devices: ['mobile', 'tablet', 'desktop'].map((device) => ({ device, sessions: cur.list.filter((v) => v.device === device).length })),
    sources: visitSources(cur.list, false),
    campaigns: visitSources(cur.list, true),
    langs: ['uz', 'ru'].map((lang) => ({ lang, sessions: cur.list.filter((v) => v.lang === lang).length })),
  }
}

// Расширенный отчёт (ТЗ, B3): сравнение с прошлым периодом, дни, часы, блюда, скорость и гости.
const STAGES = [['accept', 5], ['prepare', 25], ['courier_wait', 10], ['delivery', 30], ['pickup_wait', null], ['full', null]]
const stamp = (o, status) => o.history.find((h) => h.status === status)?.createdAt
function stageMinutes(o) {
  const at = (status) => (stamp(o, status) ? new Date(stamp(o, status)).getTime() : null)
  const gap = (a, b) => (a !== null && b !== null && b >= a ? (b - a) / 60_000 : null)
  const made = new Date(o.createdAt).getTime()
  const accepted = at('preparing') ?? at('ready')
  const ship = o.type === 'delivery'
  return { accept: gap(made, accepted), prepare: gap(at('preparing'), at('ready')), courier_wait: ship ? gap(at('ready'), at('on_the_way')) : null, delivery: ship ? gap(at('on_the_way'), at('delivered')) : null, pickup_wait: o.type === 'pickup' ? gap(at('ready'), at('delivered')) : null, full: gap(made, at('delivered')) }
}
function analytics(q) {
  const p = period(q, 1)
  const type = q.get('type')
  if (type && !['delivery', 'pickup', 'dine_in'].includes(type)) fail(400, 'type: delivery, pickup, dine_in')
  const pool = orders.filter((o) => !type || o.type === type)
  const sum = (range) => {
    const list = pool.filter((o) => within(o.createdAt, range))
    const ok = list.filter((o) => o.status === 'delivered')
    const revenue = ok.reduce((n, o) => n + o.items_total, 0)
    return { list, ok, summary: { orders_total: list.length, delivered_count: ok.length, cancelled_count: list.filter((o) => o.status === 'cancelled').length, items_revenue: revenue, average_check: ok.length ? Math.round(revenue / ok.length) : 0 } }
  }
  const cur = sum(p)
  const dishes = new Map()
  for (const o of cur.ok) for (const x of o.items) {
    const row = dishes.get(x.menu_id) ?? dishes.set(x.menu_id, { menu_id: x.menu_id, name: x.name, quantity: 0, orders: 0, revenue: 0 }).get(x.menu_id)
    row.quantity += x.quantity; row.orders += 1; row.revenue += x.sum
  }
  const timed = cur.list.filter((o) => !o.scheduled_at).map(stageMinutes)
  const firstOrder = new Map()
  for (const o of orders) if (!firstOrder.has(o.customer_id) || o.createdAt < firstOrder.get(o.customer_id)) firstOrder.set(o.customer_id, o.createdAt)
  const people = [...new Set(cur.list.map((o) => o.customer_id))]
  const fresh = people.filter((x) => within(firstOrder.get(x), p)).length
  return {
    from: new Date(`${p.from}T00:00:00+05:00`).toISOString(), to: new Date(`${addDays(p.to, 1)}T00:00:00+05:00`).toISOString(), type: type || null,
    summary: cur.summary, previous: sum(p.before).summary,
    daily: p.list.map((date) => { const day = cur.list.filter((o) => cafeDate(o.createdAt) === date); return { date, orders: day.length, delivered: day.filter((o) => o.status === 'delivered').length, cancelled: day.filter((o) => o.status === 'cancelled').length, items_revenue: day.filter((o) => o.status === 'delivered').reduce((n, o) => n + o.items_total, 0) } }),
    hours: Array.from({ length: 24 }, (_, hour) => ({ hour, orders: cur.list.filter((o) => cafeHour(o.createdAt) === hour).length })),
    weekdays: Array.from({ length: 7 }, (_, i) => ({ weekday: i + 1, orders: cur.list.filter((o) => ((new Date(`${cafeDate(o.createdAt)}T00:00:00Z`).getUTCDay() + 6) % 7) === i).length })),
    top_dishes: [...dishes.values()].sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue).slice(0, 20),
    speed: STAGES.map(([stage, norm_min]) => {
      const mins = timed.map((t) => t[stage]).filter((n) => n !== null).sort((a, b) => a - b)
      const median = mins.length ? (mins.length % 2 ? mins[(mins.length - 1) / 2] : (mins[mins.length / 2 - 1] + mins[mins.length / 2]) / 2) : null
      return { stage, count: mins.length, median_min: median === null ? null : round1(median), avg_min: mins.length ? round1(mins.reduce((n, x) => n + x, 0) / mins.length) : null, norm_min, late_count: norm_min === null ? 0 : mins.filter((n) => n > norm_min).length }
    }),
    customers: { total: people.length, new: fresh, returning: people.length - fresh },
  }
}
// Гости (ТЗ 10, B12): кто, что, как и откуда заказывал. spent и revenue — блюда в выполненных заказах, без доставки.
function customerReport(q) {
  const p = period(q, 30)
  const type = q.get('type')
  if (type && !['delivery', 'pickup', 'dine_in'].includes(type)) fail(400, 'type: delivery, pickup, dine_in')
  const sort = q.get('sort') || 'spent'
  if (!['spent', 'orders', 'last'].includes(sort)) fail(400, 'sort: spent, orders, last')
  const list = orders.filter((o) => within(o.createdAt, p) && (!type || o.type === type))
  const alive = list.filter((o) => o.status !== 'cancelled')
  const done = (o) => o.status === 'delivered'
  const group = (key) => {
    const map = new Map()
    for (const o of list) { const row = map.get(o[key]) ?? map.set(o[key], { key: o[key], orders: 0, revenue: 0 }).get(o[key]); row.orders += 1; if (done(o)) row.revenue += o.items_total }
    return [...map.values()].sort((a, b) => b.orders - a.orders)
  }
  // Точки в пределах ~500 м считаются одним местом.
  const cell = (o) => `${Math.round(o.lat / 0.0045)}:${Math.round(o.lng / 0.006)}`
  const places = new Map()
  for (const o of alive) {
    if (o.type !== 'delivery' || !Number.isFinite(o.lat)) continue
    const row = places.get(cell(o)) ?? places.set(cell(o), { lat: o.lat, lng: o.lng, address: o.address, orders: 0, people: new Set(), revenue: 0 }).get(cell(o))
    row.orders += 1; row.people.add(o.customer_id); if (done(o)) row.revenue += o.items_total
  }
  const people = new Map()
  for (const o of list) {
    const row = people.get(o.customer_id) ?? people.set(o.customer_id, { customer_id: o.customer_id ?? null, full_name: o.customer_name ?? null, phone: o.customer_phone, list: [] }).get(o.customer_id)
    row.list.push(o)
  }
  const most = (values) => { const n = new Map(); for (const v of values) n.set(v, (n.get(v) ?? 0) + 1); return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null }
  const needle = (q.get('q') ?? '').trim().toLowerCase()
  const records = [...people.values()].map((x) => {
    const ok = x.list.filter(done)
    const spent = ok.reduce((n, o) => n + o.items_total, 0)
    const dishes = new Map()
    for (const o of x.list.filter((o) => o.status !== 'cancelled')) for (const i of o.items) dishes.set(i.name, (dishes.get(i.name) ?? 0) + i.quantity)
    const times = x.list.map((o) => o.createdAt).sort()
    const count = (k) => x.list.filter((o) => o.type === k).length
    return {
      customer_id: x.customer_id, full_name: x.full_name, phone: x.phone, orders: x.list.length, delivered: ok.length, cancelled: x.list.filter((o) => o.status === 'cancelled').length,
      spent, average_check: ok.length ? Math.round(spent / ok.length) : 0, types: { delivery: count('delivery'), pickup: count('pickup'), dine_in: count('dine_in') },
      payment_method: most(x.list.map((o) => o.payment_method)), last_address: x.list.find((o) => o.address)?.address ?? null,
      first_order_at: times[0], last_order_at: times.at(-1),
      top_dishes: [...dishes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, quantity]) => ({ name, quantity })),
    }
  }).filter((r) => !needle || `${r.full_name ?? ''} ${r.phone}`.toLowerCase().includes(needle))
    .sort((a, b) => (sort === 'orders' ? b.orders - a.orders : sort === 'last' ? b.last_order_at.localeCompare(a.last_order_at) : b.spent - a.spent) || b.orders - a.orders)
  const page = paged(records, q, 10)
  // Верхние блоки от поиска q не зависят.
  page.data = { types: group('type'), payments: group('payment_method'), places: [...places.values()].sort((a, b) => b.orders - a.orders).slice(0, 20).map(({ people: who, ...x }) => ({ ...x, customers: who.size })), ...page.data }
  return page
}

// Пришедшие в кафе (ТЗ 10, B13): столы, которые оператор отметил «Гость за столом» или «Гость пришёл».
// Прошлые дни на стенде придуманы, сегодняшний день считается по настоящим броням стенда.
const pastVisits = []
{
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let back = 1; back <= 45; back++) {
    if (back % 9 === 0) continue // день без гостей: в отчёте он всё равно должен быть
    const date = addDays(cafeDate(now()), -back)
    for (let i = 0, n = 3 + Math.floor(rnd() * 9); i < n; i++) pastVisits.push({ rough: back > 5, date, hour: 9 + Math.floor(rnd() * 13), guests: 1 + Math.floor(rnd() * 6), booking: rnd() < 0.25, no_show: rnd() < 0.06 })
  }
}
function guestReport(q) {
  const p = period(q, 30)
  const rowsOf = (range) => [
    ...pastVisits.filter((v) => v.date >= range.from && v.date <= range.to),
    ...reservations.filter((r) => ['seated', 'completed', 'no_show'].includes(r.status) && within(r.reserved_at, range))
      .map((r) => ({ date: cafeDate(r.reserved_at), hour: cafeHour(r.reserved_at), guests: r.guests_came ?? r.guests, rough: r.guests_came == null, booking: !(r.walk_in ?? (r.source === 'staff' && r.status === 'seated')), no_show: r.status === 'no_show' })),
  ]
  const sum = (list) => {
    const came = list.filter((v) => !v.no_show)
    const g = (l) => l.reduce((n, v) => n + v.guests, 0)
    const booked = came.filter((v) => v.booking)
    const walk = came.filter((v) => !v.booking)
    return { parties: came.length, guests: g(came), booking: booked.length, booking_guests: g(booked), walk_in: walk.length, walk_in_guests: g(walk), no_show: list.length - came.length, estimated: came.filter((v) => v.rough).length }
  }
  const cur = rowsOf(p)
  const daily = p.list.map((date) => ({ date, ...sum(cur.filter((v) => v.date === date)), pickup_orders: orders.filter((o) => o.type === 'pickup' && o.status === 'delivered' && cafeDate(o.createdAt) === date).length, dine_in_orders: orders.filter((o) => o.type === 'dine_in' && o.status === 'delivered' && cafeDate(o.createdAt) === date).length }))
  const total = sum(cur)
  const best = [...daily].sort((a, b) => b.guests - a.guests)[0]
  return {
    summary: { ...total, average_guests_per_day: round1(total.guests / p.days), best_day: best?.guests ? { date: best.date, guests: best.guests } : null },
    previous: sum(rowsOf(p.before)),
    daily,
    hours: Array.from({ length: 24 }, (_, hour) => { const at = cur.filter((v) => !v.no_show && v.hour === hour); return { hour, parties: at.length, guests: at.reduce((n, v) => n + v.guests, 0) } }),
  }
}
// Файл для Excel: в начале знак BOM, иначе Excel портит кириллицу. Имени, телефона и адреса гостя в файле нет.
function exportCsv(q) {
  const p = period(q, 1)
  const kind = q.get('kind')
  if (!['orders', 'dishes'].includes(kind)) fail(400, 'kind: orders, dishes')
  const type = q.get('type')
  const list = orders.filter((o) => within(o.createdAt, p) && (!type || o.type === type))
  const cell = (v) => (/[";\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))
  let rows
  if (kind === 'orders') {
    rows = [['Raqam', 'Sana', 'Vaqt', 'Turi', 'Holati', 'To‘lov', 'Taomlar', 'Yetkazish', 'Jami'], ...list.map((o) => [o.id, cafeDate(o.createdAt), hhmm(o.createdAt), o.type, LABEL[o.status], o.payment_method, o.items_total, o.delivery_fee, o.items_total + o.delivery_fee])]
  } else {
    const dishes = new Map()
    for (const o of list.filter((x) => x.status === 'delivered')) for (const x of o.items) {
      const row = dishes.get(x.menu_id) ?? dishes.set(x.menu_id, [x.name, 0, 0, 0]).get(x.menu_id)
      row[1] += x.quantity; row[2] += 1; row[3] += x.sum
    }
    rows = [['Taom', 'Soni', 'Buyurtmalar', 'Tushum'], ...[...dishes.values()].sort((a, b) => b[1] - a[1])]
  }
  return new Raw(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="mondi-${kind}-${p.from}_${p.to}.csv"` }, '\uFEFF' + rows.map((r) => r.map(cell).join(';')).join('\r\n'))
}

const routes = [
  ['POST', '/visits', (c) => { saveVisit(c.body); return new Raw(204) }],
  ['GET', '/staff/visits/stats', (c) => { staffOf(c.req, ...ADMINS); return visitStats(c.q) }],
  ['GET', '/staff/orders/analytics', (c) => { staffOf(c.req, ...ADMINS); return analytics(c.q) }],
  ['GET', '/staff/orders/export', (c) => { staffOf(c.req, ...ADMINS); return exportCsv(c.q) }],
  ['GET', '/staff/orders/analytics/customers', (c) => { staffOf(c.req, ...ADMINS); return customerReport(c.q) }],
  ['GET', '/staff/orders/analytics/guests', (c) => { staffOf(c.req, ...ADMINS); return guestReport(c.q) }],
  ['GET', '/menu', () => menu.filter(onSale).map(dishView)],
  ['GET', '/category', () => categories.filter((c) => !c.is_archived)],
  ['GET', '/menu/archive', (c) => { staffOf(c.req, ...ADMINS); return { categories: categories.filter((x) => x.is_archived), menu: menu.filter((d) => !onSale(d)).map(dishView) } }],
  // Меню правит форма с фото (multipart): так же её присылала прежняя админка.
  ['POST', '/menu', (c) => {
    staffOf(c.req, ...ADMINS)
    const dish = { id: Math.max(...menu.map((d) => d.id)) + 1, is_available: true, ...dishFields(c.body) }
    if (!dish.name || !dish.image) fail(400, ['name va image majburiy'])
    menu.push(dish)
    return dishView(dish)
  }],
  ['PUT', '/menu/:id', (c) => { staffOf(c.req, ...ADMINS); return dishView(Object.assign(find(menu, c.p.id), dishFields(c.body))) }],
  ['DELETE', '/menu/:id', (c) => { staffOf(c.req, ...ADMINS); menu.splice(menu.indexOf(find(menu, c.p.id, 'Topilmadi')), 1); return { message: 'ok' } }],
  ['POST', '/category', (c) => { staffOf(c.req, ...ADMINS); const x = { id: Math.max(...categories.map((d) => d.id)) + 1, ...categoryFields(c.body) }; if (!x.name || !x.image) fail(400, ['name va image majburiy']); categories.push(x); return x }],
  ['PUT', '/category/:id', (c) => { staffOf(c.req, ...ADMINS); return Object.assign(find(categories, c.p.id, 'Topilmadi'), categoryFields(c.body)) }],
  ['DELETE', '/category/:id', (c) => { staffOf(c.req, ...ADMINS); categories.splice(categories.indexOf(find(categories, c.p.id, 'Topilmadi')), 1); return { message: 'ok' } }],

  // NO_TG_LOGIN=1 — backend, где входа одной кнопкой ещё нет: на сайте остаётся только код.
  ['GET', '/customer/telegram', () => (process.env.NO_BOT ? { enabled: false, bot_url: null, login_enabled: false } : { enabled: true, bot_url: 'https://t.me/mondi_test_bot?start=verify', login_enabled: !process.env.NO_TG_LOGIN })],
  // Вход через Telegram (ТЗ 10, A1). Настоящий Telegram стенд заменяет своей страницей с кнопками «Разрешить» и «Отклонить».
  ['POST', '/customer/telegram/start', (c) => {
    if (process.env.NO_TG_LOGIN) fail(503, 'Telegram orqali kirish vaqtincha ishlamayapti')
    dto(c.body, [])
    const state = `mjp${token()}`
    const site = c.req.headers.origin ?? 'http://localhost:5195'
    tgLogins.set(state, { site, until: Date.now() + 900_000, code: null })
    return { url: `http://localhost:${PORT}/api/mock/telegram?state=${state}`, state, expires_in: 900 }
  }],
  ['GET', '/mock/telegram', (c) => {
    const state = c.q.get('state') ?? ''
    const ask = tgLogins.get(state)
    if (!ask || ask.until < Date.now()) return new Raw(400, { 'Content-Type': 'text/html; charset=utf-8' }, '<h1>Havola eskirgan</h1>')
    const back = `${ask.site}/auth/telegram`
    const link = (who) => { const code = `tg${token()}`; tgCodes.set(code, { state, who, until: Date.now() + 300_000 }); return `${back}?code=${code}&state=${state}` }
    const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Telegram (стенд)</title>
<body style="font:17px system-ui;max-width:420px;margin:60px auto;padding:0 20px;display:grid;gap:14px">
<h1 style="font-size:22px">Telegram (тестовый стенд)</h1><p>Mondi Cafe просит подтвердить, что это вы.</p>
<a data-allow="known" href="${link('known')}">Разрешить (гость с именем)</a>
<a data-allow="new" href="${link('new')}">Разрешить (новый гость без имени)</a>
<a data-allow="bad" href="${back}?code=tg-wrong&state=${state}">Разрешить, но код испорчен (400)</a>
<a data-allow="foreign" href="${back}?code=${'x'}&state=mjp-foreign">Чужая ссылка (метка не совпадает)</a>
<a data-deny href="${back}?error=access_denied&state=${state}">Отклонить</a></body>`
    return new Raw(200, { 'Content-Type': 'text/html; charset=utf-8' }, html)
  }],
  ['POST', '/customer/telegram/finish', (c) => {
    const { code, state } = dto(c.body, ['code', 'state'])
    const ask = tgLogins.get(state)
    const got = tgCodes.get(code)
    // Код одноразовый: второй раз тем же кодом не войти.
    tgCodes.delete(code)
    if (!ask || ask.until < Date.now() || !got || got.state !== state || got.until < Date.now()) fail(400, 'Telegram orqali kirish muddati tugagan. Qaytadan urinib ko‘ring.')
    tgLogins.delete(state)
    const number = got.who === 'known' ? '+998901112233' : '+998907770011'
    let customer = customers.find((x) => x.phone === number)
    if (!customer) customers.push((customer = { id: id(), phone: number, full_name: null, is_blocked: false, createdAt: now() }))
    if (customer.is_blocked) fail(403, BLOCKED)
    const t = `cust.${token()}`
    customerTokens.set(t, { id: id(), customer, user_agent: c.req.headers['user-agent'] ?? null, created_at: now(), last_used_at: now() })
    return { customer_token: t, expires_in: 2592000, customer: { id: customer.id, phone: number, full_name: customer.full_name }, telegram_name: got.who === 'known' ? 'Ali' : 'Sardor Telegram' }
  }],
  ['POST', '/customer/otp/request', (c) => {
    const number = phone(dto(c.body, ['phone']).phone)
    const last = otps.get(number)
    if (last && Date.now() - last.at < 60000) fail(429, 'Juda ko‘p so‘rov', { retry_after: Math.ceil(60 - (Date.now() - last.at) / 1000) })
    otps.set(number, { at: Date.now(), tries: 5 })
    const linked = !number.endsWith('00')
    return { status: linked ? 'sent' : 'telegram_required', expires_in: linked ? 300 : 600, bot_url: 'https://t.me/mondi_test_bot?start=verify' }
  }],
  ['POST', '/customer/otp/verify', (c) => {
    const { phone: raw, code } = dto(c.body, ['phone', 'code'])
    const number = phone(raw)
    const otp = otps.get(number) ?? fail(400, 'Avval kod so‘rang')
    if (otp.tries <= 0) fail(400, 'Kod muddati tugagan, yangi kod so‘rang')
    if (code !== CODE) { otp.tries -= 1; fail(400, `Kod noto‘g‘ri. Yana ${otp.tries} ta urinish qoldi`) }
    otps.delete(number)
    let customer = customers.find((x) => x.phone === number)
    if (!customer) customers.push((customer = { id: id(), phone: number, full_name: null, is_blocked: false, createdAt: now() }))
    if (customer.is_blocked) fail(403, BLOCKED)
    const t = `cust.${token()}`
    customerTokens.set(t, { id: id(), customer, user_agent: c.req.headers['user-agent'] ?? null, created_at: now(), last_used_at: now() })
    return { customer_token: t, expires_in: 2592000, customer: { id: customer.id, phone: number, full_name: customer.full_name } }
  }],
  ['GET', '/customer/me', (c) => customerView(customerOf(c.req).customer)],
  ['PUT', '/customer/me', (c) => { const s = customerOf(c.req); s.customer.full_name = text(dto(c.body, ['full_name']).full_name, 2, 150, 'F.I.O.'); return customerView(s.customer) }],
  ['POST', '/customer/session/refresh', (c) => {
    const s = customerOf(c.req)
    dto(c.body, [])
    const t = `cust.${token()}`
    customerTokens.delete(bearer(c.req))
    customerTokens.set(t, s)
    return { customer_token: t, expires_in: 2592000 }
  }],
  ['GET', '/customer/sessions', (c) => { const s = customerOf(c.req); return [...customerTokens.values()].filter((x) => x.customer === s.customer).map(({ customer, ...x }) => ({ ...x, current: x.id === s.id && Boolean(customer) })) }],
  ['DELETE', '/customer/sessions/:id', (c) => { const s = customerOf(c.req); closeSessions((t, x) => x.customer === s.customer && x.id === Number(c.p.id)); return { message: 'ok' } }],
  ['POST', '/customer/logout', (c) => { const s = customerOf(c.req); const { all } = dto(c.body, ['all']); closeSessions((t, x) => (all ? x.customer === s.customer : x === s)); return { message: 'ok' } }],
  ['POST', '/customer/addresses', (c) => {
    const { customer } = customerOf(c.req)
    const a = { id: id(), ...addressBody(c.body) }
    if ((customer.addresses ??= []).length >= 10) fail(400, 'Ko‘pi bilan 10 ta manzil saqlash mumkin')
    customer.addresses.push(a)
    return a
  }],
  ['PUT', '/customer/addresses/:id', (c) => Object.assign(find(customerOf(c.req).customer.addresses ?? [], c.p.id, 'Manzil topilmadi'), addressBody(c.body))],
  ['DELETE', '/customer/addresses/:id', (c) => { const { customer } = customerOf(c.req); const a = find(customer.addresses ?? [], c.p.id, 'Manzil topilmadi'); customer.addresses = customer.addresses.filter((x) => x !== a); return { message: 'ok' } }],
  ['GET', '/orders/delivery-quote', (c) => (process.env.QUOTE === 'off' ? fail(404, 'Cannot GET /api/orders/delivery-quote') : quote(Number(c.q.get('lat') ?? NaN), Number(c.q.get('lng') ?? NaN)))],
  ['GET', '/payments/methods', () => ({ cash: true, card_on_delivery: true, payme: Boolean(process.env.PAYME), click: false })],

  ['POST', '/orders', (c) => {
    const s = customerOf(c.req)
    if (s.customer.is_blocked) fail(403, BLOCKED)
    const b = dto(c.body, ['type', 'items', 'full_name', 'address_id', 'address', 'lat', 'lng', 'scheduled_at', 'payment_method', 'comment', 'website'])
    if (!['delivery', 'pickup', 'dine_in'].includes(b.type)) fail(400, ['type noto‘g‘ri'])
    if (!['cash', 'card_on_delivery', 'payme', 'click'].includes(b.payment_method)) fail(400, ['payment_method noto‘g‘ri'])
    mustBeOpen(b.type)
    const name = nameOf(s, b)
    if ('address_id' in b) {
      if (b.type !== 'delivery' || 'address' in b || 'lat' in b) fail(400, ['address_id bilan address yuborilmaydi'])
      const { address, lat, lng } = find(s.customer.addresses ?? [], b.address_id, 'Manzil topilmadi')
      Object.assign(b, { address, lat, lng })
    }
    if (b.type === 'delivery') {
      text(b.address, 5, 500, 'Manzil')
      if (typeof b.lat !== 'number' || typeof b.lng !== 'number') fail(400, ['Xaritadan joyni tanlang'])
      if (km(CAFE, b) > 20) fail(400, 'Manzil juda uzoq: 20 km dan oshmasligi kerak')
    } else if ('address' in b || 'lat' in b) fail(400, ['Manzil faqat yetkazib berishda'])
    if (b.scheduled_at && (minutesTo(b.scheduled_at) < 20 || minutesTo(b.scheduled_at) > 7 * 1440)) fail(400, 'Vaqt: kamida 20 daqiqa keyin, ko‘pi bilan 7 kun')
    if (orders.filter((o) => o.customer_id === s.customer.id && !done(o)).length >= 3) fail(429, 'Sizda 3 ta tugallanmagan buyurtma bor', { retry_after: 60 })
    const items = lines(b.items)
    s.customer.full_name = name
    const { type, address = null, lat = null, lng = null, scheduled_at = null, payment_method, comment = null } = b
    return { message: 'Order created', order: view(makeOrder(s.customer, { type, address, lat, lng, scheduled_at, payment_method, comment, items })) }
  }],
  ['GET', '/orders/track/:token', (c) => view(orders.find((o) => o.track_token === c.p.token) ?? fail(404, 'Buyurtma topilmadi'))],
  ['GET', '/orders/my', (c) => { const s = customerOf(c.req); return orders.filter((o) => o.customer_id === s.customer.id).slice(0, 50).map(view) }],
  ['POST', '/orders/my/:id/cancel', (c) => {
    const s = customerOf(c.req)
    dto(c.body, ['reason'])
    const o = find(orders.filter((x) => x.customer_id === s.customer.id), c.p.id)
    if (!view(o).can_cancel) fail(400, 'Buyurtmani endi bekor qilib bo‘lmaydi')
    setStatus(o, 'cancelled', null, c.body.reason)
    return { message: 'ok', order: view(o) }
  }],

  ['POST', '/reservations', (c) => {
    const s = customerOf(c.req)
    if (s.customer.is_blocked) fail(403, BLOCKED)
    const b = dto(c.body, ['full_name', 'reserved_at', 'guests', 'comment', 'items', 'website', ...(NO_HALLS ? [] : ['table_id'])])
    // Блюда к брони зависят от самой брони, а не от «заказа в зале».
    mustBeOpen('booking')
    const name = nameOf(s, b)
    if (!/:(00|30):00/.test(b.reserved_at ?? '') || minutesTo(b.reserved_at) < 30 || minutesTo(b.reserved_at) > 30 * 1440) fail(400, 'Vaqt noto‘g‘ri')
    if (!Number.isInteger(b.guests) || b.guests < 1 || b.guests > 50) fail(400, ['guests: 1–50'])
    const items = b.items ? lines(b.items) : null
    // Стол проверяем до создания предзаказа: занят — ничего не создаём.
    const place = b.table_id == null ? {} : seat({ id: 0, reserved_at: b.reserved_at, guests: b.guests }, b.table_id, true)
    s.customer.full_name = name
    const order = items && makeOrder(s.customer, { type: 'dine_in', items, scheduled_at: b.reserved_at })
    const r = { id: id(), status: 'pending', reserved_at: b.reserved_at, guests: b.guests, comment: b.comment ?? null, table_id: place.table_id ?? null, table: place.table ?? null, table_label: place.table_label ?? null, staff_note: null, order_id: order?.id ?? null, source: 'site', created_by: null, seated_by: null, customer_id: s.customer.id, customer_name: name, customer_phone: s.customer.phone, createdAt: now() }
    reservations.unshift(r)
    return { message: 'Reservation created', reservation: forGuest(r) }
  }],
  ['GET', '/reservations/my', (c) => { const s = customerOf(c.req); return reservations.filter((r) => r.customer_id === s.customer.id).map(forGuest) }],
  ['POST', '/reservations/my/:id/cancel', (c) => { const s = customerOf(c.req); const r = find(reservations.filter((x) => x.customer_id === s.customer.id), c.p.id, 'Bron topilmadi'); r.status = 'cancelled'; return { message: 'ok', reservation: forGuest(r) } }],
  ['GET', '/reservations', (c) => { staffOf(c.req, ...OFFICE); return paged(reservations.filter((r) => inList(r.status, c.q.get('status')) && between(r.reserved_at, c.q)).sort((a, b) => a.reserved_at.localeCompare(b.reserved_at)), c.q, Math.min(100, Number(c.q.get('limit')) || 20)) }],
  // Оператор сам занимает стол: без времени — гость уже сел, со временем — бронь по телефону (сразу подтверждена).
  ['POST', '/reservations/staff', (c) => {
    hallsOn()
    const me = staffOf(c.req, ...OFFICE)
    const b = dto(c.body, ['table_id', 'reserved_at', 'guests', 'full_name', 'phone', 'staff_note', 'force'])
    const found = Number.isInteger(b.table_id) ? tableOf(b.table_id) : null
    if (!found) fail(400, ['table_id: stol topilmadi'])
    if (b.reserved_at !== undefined && Number.isNaN(Date.parse(b.reserved_at))) fail(400, ['reserved_at: ISO 8601'])
    if (b.guests !== undefined && (!Number.isInteger(b.guests) || b.guests < 1 || b.guests > 50)) fail(400, ['guests: 1–50'])
    const at = b.reserved_at ?? now()
    tableFree(found.table.id, at, b.force === true)
    const r = { id: id(), walk_in: !b.reserved_at, status: b.reserved_at ? 'confirmed' : 'seated', reserved_at: at, guests: b.guests ?? found.table.seats, guests_came: b.reserved_at ? null : (b.guests ?? null), comment: null, table_id: null, table: null, table_label: null, staff_note: b.staff_note ?? null, order_id: null, source: 'staff', created_by: actor(me), seated_by: b.reserved_at ? null : actor(me), customer_id: null, customer_name: b.full_name ?? 'Mehmon', customer_phone: b.phone ? phone(b.phone) : '', by_staff: true }
    Object.assign(r, { table_id: found.table.id, table: { id: found.table.id, label: found.table.label, seats: found.table.seats, hall_id: found.hall.id, hall_name: found.hall.name }, table_label: `${found.hall.name} · ${found.table.label}` })
    reservations.unshift(r)
    return { message: 'Reservation created', reservation: r }
  }],
  ['PATCH', '/reservations/:id', (c) => {
    const me = staffOf(c.req, ...OFFICE)
    const r = find(reservations, c.p.id, 'Bron topilmadi')
    const { table_id, force, ...rest } = dto(c.body, ['status', 'guests_came', 'table_label', 'staff_note', 'force', ...(NO_HALLS ? [] : ['table_id'])])
    if (rest.status && !['pending', 'confirmed', 'seated', 'completed', 'cancelled', 'no_show'].includes(rest.status)) fail(400, ['status noto‘g‘ri'])
    if (table_id !== undefined) seat(r, table_id, false)
    // Гость пришёл: за его столом не должен сидеть кто-то другой.
    if (rest.status === 'seated' && r.table_id && sitsAt(r.table_id, r.id)) fail(409, 'Stolda mehmon o‘tiribdi. Avval stolni bo‘shating.', { error: 'TableSeated' })
    void force
    if (rest.guests_came !== undefined && (!Number.isInteger(rest.guests_came) || rest.guests_came < 1 || rest.guests_came > 50)) fail(400, ['guests_came: 1–50'])
    if (rest.guests_came !== undefined && !['seated', 'completed'].includes(rest.status ?? r.status)) fail(400, 'Odam soni faqat mehmon kelganda belgilanadi')
    if (rest.status === 'seated' && r.status !== 'seated') r.seated_by = actor(me)
    return Object.assign(r, rest)
  }],

  ['GET', '/ordering', () => orderingView(false)],
  ['GET', '/staff/ordering', (c) => (staffOf(c.req, ...OFFICE), orderingView(true))],
  ['PATCH', '/staff/ordering', (c) => patchOrdering(c.body, staffOf(c.req, ...OFFICE))],
  ['GET', '/staff/ordering/tez-yetkaz', (c) => (staffOf(c.req, ...OFFICE), partnerView())],
  ['PATCH', '/staff/ordering/tez-yetkaz', (c) => patchPartner(c.body, staffOf(c.req, ...ADMINS))],

  // Отзывы о кафе и об официантах. Оставить отзыв может любой, читать и удалять — админ.
  ['POST', '/comments', (c) => {
    const b = dto(c.body, ['target_type', 'target_id', 'full_name', 'comment', 'rating'])
    if (!['restaurant', 'employee'].includes(b.target_type)) fail(400, ['target_type: restaurant yoki employee'])
    if (b.target_type === 'employee') find(employees, b.target_id, 'Xodim topilmadi')
    if (!Number.isInteger(b.rating) || b.rating < 1 || b.rating > 5) fail(400, ['rating: 1–5'])
    if (typeof b.comment !== 'string' || b.comment.length > 255) fail(400, ['comment: 255 belgigacha'])
    if (b.full_name !== undefined && (typeof b.full_name !== 'string' || b.full_name.length > 100)) fail(400, ['full_name: 100 belgigacha'])
    const minute = Date.now() - 60_000
    if (comments.filter((x) => Date.parse(x.createdAt) > minute).length >= COMMENTS_PER_MINUTE) fail(429, 'Juda ko‘p so‘rov. Birozdan so‘ng urinib ko‘ring.')
    const made = { id: id(), target_type: b.target_type, target_id: b.target_type === 'employee' ? b.target_id : null, full_name: b.full_name?.trim() || 'Anonymous', comment: b.comment.trim(), rating: b.rating, createdAt: now() }
    comments.push(made)
    return { message: 'Comment created', comment: made }
  }],
  ['GET', '/comments/comment', (c) => (staffOf(c.req, ...ADMINS), commentList(aboutCafe))],
  ['GET', '/comments/comment-:span/:value', (c) => (staffOf(c.req, ...ADMINS), commentList(aboutCafe, c.p.span, c.p.value))],
  ['GET', '/comments/employee/:id', (c) => (staffOf(c.req, ...ADMINS), commentList(aboutWaiter(find(employees, c.p.id, 'Xodim topilmadi').id)))],
  ['GET', '/comments/employee-:span/:id/:value', (c) => (staffOf(c.req, ...ADMINS), commentList(aboutWaiter(find(employees, c.p.id, 'Xodim topilmadi').id), c.p.span, c.p.value))],
  ['DELETE', '/comments/:id', (c) => {
    staffOf(c.req, ...ADMINS)
    comments.splice(comments.indexOf(find(comments, c.p.id, 'Izoh topilmadi')), 1)
    return { message: 'Comment deleted' }
  }],
  // Список официантов открыт: его читает планшет, чтобы гость выбрал, кого оценить.
  ['GET', '/employee', () => employees.map((e) => waiterView(e))],
  ['GET', '/employee/:span/:value', (c) => {
    staffOf(c.req, ...ADMINS)
    return employees.filter((e) => comments.some((x) => aboutWaiter(e.id)(x) && inSpan(x.createdAt, c.p.span, c.p.value))).map((e) => waiterView(e, c.p.span, c.p.value))
  }],
  ['POST', '/employee', (c) => {
    staffOf(c.req, ...ADMINS)
    const made = { id: id(), ...employeeBody(c.body, true) }
    employees.push(made)
    return waiterView(made)
  }],
  ['PUT', '/employee/:id', (c) => {
    staffOf(c.req, ...ADMINS)
    return waiterView(Object.assign(find(employees, c.p.id, 'Xodim topilmadi'), employeeBody(c.body, false)))
  }],
  // Вместе с официантом пропадают и все его оценки.
  ['DELETE', '/employee/:id', (c) => {
    staffOf(c.req, ...ADMINS)
    const gone = find(employees, c.p.id, 'Xodim topilmadi')
    employees.splice(employees.indexOf(gone), 1)
    for (let i = comments.length - 1; i >= 0; i--) if (aboutWaiter(gone.id)(comments[i])) comments.splice(i, 1)
    return { message: 'Employee deleted' }
  }],

  ['GET', '/theme', () => (themeOn(), theme)],
  ['GET', '/staff/theme', (c) => (themeOn(), staffOf(c.req, ...ADMINS), theme)],
  // Оформление сохраняется целиком одним запросом, как зал.
  ['PUT', '/staff/theme', (c) => (themeOn(), staffOf(c.req, ...ADMINS), Object.assign(theme, themeBody(c.body)))],

  ['GET', '/halls', () => (hallsOn(), hallList(false))],
  ['GET', '/halls/busy', (c) => {
    hallsOn()
    const at = c.q.get('at')
    if (!at || Number.isNaN(Date.parse(at))) fail(400, ['at: ISO 8601'])
    return { table_ids: busyTables(at, Number(c.q.get('except')) || 0) }
  }],
  ['GET', '/staff/halls', (c) => (hallsOn(), staffOf(c.req, ...OFFICE), hallList(true))],
  ['POST', '/staff/halls', (c) => {
    hallsOn()
    staffOf(c.req, ...ADMINS)
    if (halls.length >= 20) fail(400, ['Zallar soni 20 tadan oshmasin'])
    const { items = [], ...meta } = dto(c.body, ['name', 'width', 'length', 'floor', 'walls', 'wall_color', 'is_public', 'sort', 'items'])
    const h = { id: id(), floor: 'wood', walls: 'full', wall_color: null, is_public: true, sort: Math.max(0, ...halls.map((x) => x.sort)) + 1, ...hallBody(meta), items: [] }
    h.items = hallItems(h, items)
    halls.push(h)
    return hallView(h)
  }],
  // Зал сохраняется целиком одним запросом: размеры, название и всё, что в нём стоит.
  ['PUT', '/staff/halls/:id', (c) => {
    hallsOn()
    staffOf(c.req, ...ADMINS)
    const h = find(halls, c.p.id, 'Zal topilmadi')
    const { items, ...meta } = dto(c.body, ['name', 'width', 'length', 'floor', 'walls', 'wall_color', 'is_public', 'sort', 'items'])
    const next = hallBody(meta, h)
    next.items = hallItems({ ...next, items: h.items }, items)
    Object.assign(h, next)
    unseat((tableId) => !halls.some((x) => x.items.some((i) => i.id === tableId && i.kind === 'table')))
    return hallView(h)
  }],
  ['DELETE', '/staff/halls/:id', (c) => {
    hallsOn()
    staffOf(c.req, ...ADMINS)
    const h = find(halls, c.p.id, 'Zal topilmadi')
    halls.splice(halls.indexOf(h), 1)
    unseat((tableId) => h.items.some((x) => x.id === tableId))
    return { message: 'ok' }
  }],

  ['POST', '/admin/login', (c) => {
    const { phone: raw, password } = dto(c.body, ['phone', 'password'])
    const s = staff.find((x) => x.phone === phone(raw) && x.password === password) ?? fail(400, 'Telefon yoki parol noto‘g‘ri')
    if (!s.is_active) fail(403, 'Akkaunt bloklangan')
    if (s.role !== 'SUPER_ADMIN') return staffSession(s)
    const login_token = randomBytes(32).toString('base64url')
    superLogins.set(login_token, { staff: s, tries: 0, at: Date.now(), sentAt: Date.now(), sent: superBot })
    return twoFactor(login_token)
  }],
  ['POST', '/admin/login/verify', (c) => {
    const { login_token, code } = dto(c.body, ['login_token', 'code'])
    const l = superLogin(login_token)
    if (!l.sent) fail(400, 'Kod hali yuborilmagan. Botni ochib, raqamingizni yuboring.')
    if (code !== CODE) {
      l.tries += 1
      if (l.tries >= 5) { superLogins.delete(login_token); fail(400, 'Urinishlar tugadi. Parol bilan qaytadan kiring.') }
      fail(400, `Kod noto‘g‘ri. Yana ${5 - l.tries} ta urinish qoldi.`)
    }
    superLogins.delete(login_token)
    return staffSession(l.staff)
  }],
  ['POST', '/admin/login/resend', (c) => {
    const { login_token } = dto(c.body, ['login_token'])
    const l = superLogin(login_token)
    const left = Math.ceil(RESEND_IN - (Date.now() - l.sentAt) / 1000)
    if (left > 0) fail(429, 'Juda ko‘p so‘rov', { retry_after: left })
    l.sentAt = Date.now()
    l.sent = superBot
    return twoFactor(login_token)
  }],
  ['POST', '/mock/super-bot', (c) => {
    superBot = c.body?.linked !== false
    // Привязал номер — код «приходит» сам, как у настоящего бота.
    if (superBot) for (const l of superLogins.values()) l.sent = true
    return { linked: superBot }
  }],
  ['POST', '/admin/logout', (c) => { expire((t) => t === bearer(c.req)); return { message: 'ok' } }],
  ['GET', '/admin/me', (c) => publicStaff(staffOf(c.req))],
  ['GET', '/admin', (c) => { const me = staffOf(c.req, ...ADMINS); return staff.filter((s) => me.role === 'SUPER_ADMIN' || s.id === me.id || ['OPERATOR', 'COURIER'].includes(s.role)).map(publicStaff) }],
  ['POST', '/admin', (c) => {
    const me = staffOf(c.req, ...ADMINS)
    const b = dto(c.body, ['name', 'phone', 'password', 'role'])
    if (!OFFICE.includes(b.role)) fail(400, ['role must be one of the following values: SUPER_ADMIN, ADMIN, OPERATOR'])
    if (me.role === 'ADMIN' && b.role !== 'OPERATOR') fail(403, 'Ruxsat yo‘q')
    if (!/^(?=.*\p{L})(?=.*\d).{8,}$/u.test(b.password ?? '')) fail(400, ['Parol: kamida 8 belgi, harf va raqam'])
    const s = { id: id(), ...b, phone: phone(b.phone), is_active: true }
    staff.push(s)
    return publicStaff(s)
  }],
  ['PUT', '/admin/:id', (c) => {
    const me = staffOf(c.req, ...ADMINS)
    const { current_password, ...b } = dto(c.body, ['name', 'phone', 'password', 'is_active', 'current_password'])
    if ((b.phone || b.password) && current_password !== me.password) fail(400, 'Joriy parol noto‘g‘ri')
    if (b.phone) b.phone = phone(b.phone)
    const s = Object.assign(find(staff, c.p.id, 'Topilmadi'), b)
    if (b.password || b.phone || b.is_active === false) expire((t, x) => x === s && t !== bearer(c.req))
    return publicStaff(s)
  }],
  ['DELETE', '/admin/:id', (c) => { staffOf(c.req, ...ADMINS); const [s] = staff.splice(staff.indexOf(find(staff, c.p.id, 'Topilmadi')), 1); expire((t, x) => x === s); return { message: 'ok' } }],

  ['GET', '/staff/orders/active', (c) => { staffOf(c.req, ...OFFICE); return orders.filter((o) => !done(o)).map(staffView) }],
  ['GET', '/staff/orders/stats', (c) => {
    staffOf(c.req, ...ADMINS)
    const list = orders.filter((o) => between(o.createdAt, c.q))
    const ok = list.filter((o) => o.status === 'delivered')
    // Новый отчёт (ТЗ, B3): деньги за блюда и за доставку раздельно, способы оплаты и расчёт с Tez Yetkaz.
    const sum = (rows) => ({ count: rows.length, items_revenue: rows.reduce((n, o) => n + o.items_total, 0), delivery_fees: rows.reduce((n, o) => n + o.delivery_fee, 0), total: rows.reduce((n, o) => n + o.items_total + o.delivery_fee, 0) })
    const viaTy = (o) => o.type === 'delivery' && o.dispatch?.status === 'sent'
    const all = sum(ok)
    const cash = sum(ok.filter((o) => viaTy(o) && o.payment_method === 'cash'))
    const prepaid = sum(ok.filter((o) => viaTy(o) && online(o)))
    const back = list.filter((o) => o.payment_status === 'refund_required')
    return {
      orders_total: list.length, delivered_count: ok.length, cancelled_count: list.filter((o) => o.status === 'cancelled').length,
      revenue: all.total, items_revenue: all.items_revenue, delivery_fees: all.delivery_fees,
      payments: ['cash', 'card_on_delivery', 'payme', 'click'].map((method) => ({ method, ...sum(ok.filter((o) => o.payment_method === method)), held_by_courier: method === 'cash' ? cash.total : 0 })),
      tez_yetkaz: { cash, prepaid, they_owe: cash.items_revenue, we_owe: prepaid.delivery_fees, balance: cash.items_revenue - prepaid.delivery_fees },
      refund_required: { count: back.length, total: back.reduce((n, o) => n + o.items_total + o.delivery_fee, 0) },
      breakdown: ['delivery', 'pickup', 'dine_in'].map((type) => ({ type, count: list.filter((o) => o.type === type).length, total: ok.filter((o) => o.type === type).reduce((n, o) => n + view(o).total, 0) })),
    }
  }],
  ['GET', '/staff/orders', (c) => { staffOf(c.req, ...OFFICE); const q = c.q; return paged(orders.filter((o) => inList(o.status, q.get('status')) && inList(o.type, q.get('type')) && between(o.createdAt, q) && (!q.get('phone') || o.customer_phone.includes(q.get('phone')))).map(staffView), q) }],
  ['GET', '/staff/orders/:id', (c) => { staffOf(c.req, ...OFFICE); return staffView(find(orders, c.p.id)) }],
  ['PATCH', '/staff/orders/:id/status', (c) => { const me = staffOf(c.req, ...OFFICE); const b = dto(c.body, ['status', 'note']); const o = find(orders, c.p.id); setStatus(o, b.status, me.name, b.note); return staffView(o) }],
  ['PATCH', '/staff/orders/:id', (c) => {
    staffOf(c.req, ...OFFICE)
    const b = dto(c.body, ['delivery_fee', 'payment_method'])
    const o = find(orders, c.p.id)
    if (o.dispatch) fail(400, 'Tez Yetkazga yuborilgan buyurtmani o‘zgartirib bo‘lmaydi')
    if ('delivery_fee' in b && (o.type !== 'delivery' || o.payment_status === 'paid')) fail(400, 'Yetkazish narxini o‘zgartirib bo‘lmaydi')
    if ('delivery_fee' in b && TY_ON) fail(400, 'Yetkazish narxini Tez Yetkaz belgilaydi')
    if (b.payment_method === 'card_on_delivery' && o.type === 'delivery' && TY_ON) fail(400, 'Yetkazib berishda faqat naqd to‘lov mumkin')
    return staffView(Object.assign(o, b))
  }],
  ['POST', '/staff/orders/:id/dispatch', (c) => {
    staffOf(c.req, ...OFFICE)
    dto(c.body, [])
    const o = find(orders, c.p.id)
    if (o.type !== 'delivery' || !['preparing', 'ready'].includes(o.status)) fail(400, 'Buyurtma tayyorlanayotgan yoki tayyor bo‘lishi kerak')
    if (['queued', 'sending', 'sent'].includes(o.dispatch?.status)) fail(409, 'Buyurtma allaqachon yuborilgan')
    dispatch(o)
    return staffView(o)
  }],
  // Стенд: «ответ» Tez Yetkaz по заказу.
  ['POST', '/mock/ty/:id', (c) => {
    const o = find(orders, c.p.id)
    const { event } = dto(c.body, ['event'])
    if (o.dispatch?.status !== 'sent') fail(400, 'Buyurtma Tez Yetkazda emas')
    if (event === 'courier' || event === 'assigned') setDispatch(o, { courier_name: 'Jasur', courier_phone: '+998901234567', partner_status: 'assigned', eta_min: 18, last_callback_at: now() })
    else if (event === 'cancel') { o.by_partner = true; setStatus(o, 'cancelled', 'Tez Yetkaz', 'Tez Yetkaz bekor qildi'); setDispatch(o, { partner_status: 'cancelled', eta_min: null, last_callback_at: now() }) }
    // «Готов» партнёр не присылает: с «Готовится» заказ у него сразу уходит «В пути».
    else { if (event === 'on_the_way' && o.status === 'preparing') o.status = 'ready'; setStatus(o, event, 'Tez Yetkaz'); setDispatch(o, { last_callback_at: now(), ...(event === 'on_the_way' ? { partner_status: 'onway', eta_min: 12 } : event === 'delivered' ? { partner_status: 'delivered', eta_min: null } : {}) }) }
    return staffView(o)
  }],

  ['GET', '/customer', (c) => { staffOf(c.req, ...OFFICE); const q = (c.q.get('q') ?? '').toLowerCase(); return paged(customers.filter((x) => `${x.phone} ${x.full_name ?? ''}`.toLowerCase().includes(q)), c.q) }],
  // История гостя (ТЗ 9, B5): заказы и брони одним списком, новые сверху, по 10.
  ['GET', '/customer/:id/history', (c) => {
    staffOf(c.req, ...OFFICE)
    const who = find(customers, c.p.id, 'Mijoz topilmadi')
    const kind = c.q.get('kind')
    if (kind && !['delivery', 'pickup', 'dine_in', 'booking'].includes(kind)) fail(400, ['kind: delivery, pickup, dine_in, booking'])
    const own = orders.filter((o) => o.customer_id === who.id)
    // Бронь, которую оператор добавил по телефону, тоже попадает сюда, если номер гостя записан.
    const booked = reservations.filter((r) => r.customer_id === who.id || (r.customer_phone && r.customer_phone === who.phone))
    const all = [
      ...own.map((o) => ({ kind: o.type, id: o.id, status: o.status, created_at: o.createdAt, planned_at: o.scheduled_at ?? null, total: o.items_total + o.delivery_fee, payment_status: o.payment_status, cancel_reason: o.cancel_reason ?? null, guests: null, table_label: null, linked_id: reservations.find((r) => r.order_id === o.id)?.id ?? null })),
      ...booked.map((r) => ({ kind: 'booking', id: r.id, status: r.status, created_at: r.createdAt, planned_at: r.reserved_at, guests: r.guests, table_label: r.table_label ?? null, linked_id: r.order_id ?? null, total: null, payment_status: null, cancel_reason: r.cancel_reason ?? null })),
    ].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
    const count = (k) => all.filter((x) => x.kind === k).length
    const page = paged(kind ? all.filter((x) => x.kind === kind) : all, c.q, 10)
    // Числа в summary от фильтра не зависят; spent — только выполненные заказы.
    page.data = { summary: { all: all.length, delivery: count('delivery'), pickup: count('pickup'), dine_in: count('dine_in'), booking: count('booking'), spent: own.filter((o) => o.status === 'delivered').reduce((n, o) => n + o.items_total + o.delivery_fee, 0) }, ...page.data }
    return page
  }],
  ['PUT', '/customer/:id/block', (c) => { staffOf(c.req, ...ADMINS); const b = dto(c.body, ['is_blocked', 'reason']); if (b.is_blocked) closeSessions((t, x) => x.customer.id === Number(c.p.id)); return Object.assign(find(customers, c.p.id, 'Topilmadi'), { is_blocked: b.is_blocked, block_reason: b.is_blocked ? (b.reason ?? null) : null }) }],
]

// Немного заказов для панели: новые, неоплаченный онлайн, готовый к выдаче, принятый Tez Yetkaz и не отправленный туда.
const ali = { id: id(), phone: '+998901112233', full_name: 'Али Валиев', is_blocked: false, createdAt: now() }
customers.push(ali)
const some = (...list) => lines(list.map(([i, quantity]) => ({ menu_id: menu[i].id, quantity })))
makeOrder(ali, { type: 'delivery', items: some([4, 2], [30, 1]), address: '4-микрорайон, дом 12, кв. 5', lat: 40.495, lng: 68.79, comment: 'Без лука' })
makeOrder(ali, { type: 'pickup', items: some([60, 1]), status: 'ready' })
makeOrder(ali, { type: 'delivery', items: some([80, 3]), address: 'ул. Навои, 7', lat: 40.486, lng: 68.78, payment_method: 'payme' })
setDispatch(makeOrder(ali, { type: 'delivery', items: some([100, 1]), address: 'ул. Гагарина, 3', lat: 40.488, lng: 68.782, status: 'preparing' }), { status: 'failed', attempts: 3, last_error: 'Tez Yetkaz javob bermadi (timeout)' })

const lola = { id: id(), phone: '+998935557788', full_name: 'Лола Каримова', is_blocked: false, createdAt: now() }
customers.push(lola)
const ago = (min) => new Date(Date.now() - min * 60000).toISOString()
makeOrder(lola, { type: 'delivery', items: some([12, 1], [45, 2], [70, 1], [90, 1], [110, 2]), address: 'ул. Мустакиллик, 21, подъезд 2, этаж 4', lat: 40.5071, lng: 68.7702, status: 'ready', comment: 'Домофон не работает, позвоните', createdAt: ago(25), dispatch: null })
setDispatch(orders[0], { status: 'sent', attempts: 1, sent_at: ago(20), external_id: String(118000 + orders[0].id), partner_status: 'assigned', eta_min: 18, courier_name: 'Jasur', courier_phone: '+998901234567', last_callback_at: ago(3) })
// Заказ ко времени: подтверждён, но в Tez Yetkaz уйдёт позже.
const later = makeOrder(lola, { type: 'delivery', items: some([52, 2]), address: 'ул. Бобура, 15', lat: 40.492, lng: 68.775, status: 'preparing', scheduled_at: new Date(Date.now() + 3 * 3600000).toISOString(), createdAt: ago(8) })
setDispatch(later, { status: 'queued', attempts: 0, next_attempt_at: new Date(Date.now() + 135 * 60000).toISOString() })
makeOrder(lola, { type: 'dine_in', items: some([20, 2]), createdAt: ago(14) })
const past = makeOrder(lola, { type: 'delivery', items: some([33, 1]), address: 'ул. Навои, 40', lat: 40.5, lng: 68.78, status: 'delivered', createdAt: ago(130) })
setDispatch(past, { status: 'sent', attempts: 1, sent_at: ago(125), external_id: String(118000 + past.id), partner_status: 'delivered', courier_name: 'Jasur', courier_phone: '+998901234567' })
past.history.push({ id: id(), status: 'delivered', changed_by: 'Tez Yetkaz', note: null, createdAt: ago(90) })
for (const [h, status, guests, who] of [[5, 'pending', 4, ali], [29, 'pending', 8, lola], [30, 'confirmed', 2, ali]]) {
  const at = new Date(Math.ceil((Date.now() + h * 3600000) / 1800000) * 1800000).toISOString()
  reservations.push({ id: id(), status, reserved_at: at, guests, comment: guests > 5 ? 'День рождения, нужен торт' : null, table_label: status === 'confirmed' ? 'Стол 3' : null, staff_note: null, order_id: null, source: 'site', created_by: null, seated_by: null, customer_id: who.id, customer_name: who.full_name, customer_phone: who.phone, createdAt: now() })
}

// Прошлые заказы и посещения стенда: чтобы графикам, скорости и воронке было что показать.
{
  let seed = 20261226
  // Свой генератор с постоянным зерном: стенд после каждого запуска показывает одни и те же данные.
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 }
  const pick = (n) => Math.floor(rnd() * n)
  const guests = [ali, lola, ...['Тимур', 'Камила', 'Sardor', 'Aziza', 'Мадина', 'Jasur'].map((full_name, i) => { const g = { id: id(), phone: `+99890700000${i}`, full_name, is_blocked: false, createdAt: ago((60 - i * 7) * 1440) }; customers.push(g); return g })]
  const popular = [0, 5, 12, 20, 33, 45, 52, 60, 70, 80, 90, 110]
  for (let day = 44; day >= 1; day -= 1) {
    for (let n = 0; n < 1 + pick(day % 7 < 2 ? 5 : 3); n += 1) {
      const start = Date.now() - day * 86_400_000 - pick(600) * 60_000
      const at = (min) => new Date(start + min * 60_000).toISOString()
      const type = ['delivery', 'delivery', 'pickup', 'dine_in'][pick(4)]
      const who = guests[day > 30 ? pick(4) : pick(guests.length)]
      const o = makeOrder(who, { type, items: some([popular[pick(popular.length)], 1 + pick(2)], [popular[pick(popular.length)], 1]), createdAt: at(0), ...(type === 'delivery' ? { address: 'ул. Навои, 7', lat: 40.486, lng: 68.78 } : {}) })
      orders.push(orders.shift()) // старые заказы — в конец списка
      o.history[0].createdAt = at(0)
      const step = (status, min) => { o.status = status; o.history.push({ id: id(), status, status_label: LABEL[status], changed_by: 'Оператор Мадина', note: null, createdAt: at(min) }) }
      if (pick(9) === 0) { step('cancelled', 6); o.cancel_reason = 'Mijoz bekor qildi'; continue }
      const accept = 2 + pick(pick(6) === 0 ? 14 : 5)
      const cook = accept + 12 + pick(22)
      step('preparing', accept)
      step('ready', cook)
      if (type === 'delivery') { step('on_the_way', cook + 3 + pick(12)); step('delivered', cook + 22 + pick(25)) } else step('delivered', cook + 4 + pick(type === 'pickup' ? 25 : 8))
      if (pick(3) === 0) o.payment_method = 'payme'
    }
  }
  const uuid = () => { const h = Array.from({ length: 32 }, () => pick(16).toString(16)).join(''); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20)}` }
  const people = Array.from({ length: 260 }, uuid)
  const looked = [0, 5, 12, 20, 33, 45, 52, 60, 70, 80, 90, 110, 130, 150].map((i) => menu[i].id)
  for (let day = 59; day >= 0; day -= 1) {
    for (let n = 0; n < 8 + pick(14); n += 1) {
      const start = new Date(Date.now() - day * 86_400_000 - (day ? pick(840) : 10 + pick(300)) * 60_000).toISOString()
      const source = ['instagram', 'instagram', 'instagram', 'direct', 'google', 'telegram_bot'][(day + n) % 6]
      const v = { source, campaign: source === 'instagram' && n % 4 === 0 ? 'yangi-yil' : null, visitor: people[pick(day > 30 ? 120 : people.length)], device: ['mobile', 'mobile', 'mobile', 'desktop', 'desktop', 'tablet'][pick(6)], lang: pick(5) ? 'uz' : 'ru', start, last: start, pages: 1 + pick(9), dishes: new Set(), carts: new Set(), checkout: false, order: false }
      for (let k = pick(4); k > 0; k -= 1) v.dishes.add(looked[pick(looked.length)])
      // Первые два блюда смотрят часто, а берут редко: на них отчёт ставит жёлтую отметку.
      if (pick(3) === 0) v.dishes.add(looked[pick(2)])
      for (const dish of v.dishes) if (dish !== looked[0] && dish !== looked[1] && pick(4) === 0) v.carts.add(dish)
      if (pick(14) === 0) v.carts.add(looked[2 + pick(6)])
      v.checkout = v.carts.size > 0 && pick(3) > 0
      v.order = v.checkout && pick(3) > 0
      visits.set(uuid(), v)
    }
  }
  // Двое на сайте прямо сейчас.
  for (const v of [...visits.values()].slice(-2)) v.last = now()
}

// Отзывы стенда: о кафе и о трёх официантах, за сегодня, за месяц и за прошлые месяцы.
{
  const waiter = (full_name, phone_number, birthday = null) => { const e = { id: id(), full_name, phone_number, role: 'ofitsiant', birthday }; employees.push(e); return e }
  const daler = waiter('Daler', '+998901112233', '2000-01-31')
  const farangiz = waiter('Фарангиз', '+998902223344')
  waiter('Yangi xodim', '+998903334455')
  const say = (hoursAgo, rating, comment = '', full_name = 'Anonymous', who = null) =>
    comments.push({ id: id(), target_type: who ? 'employee' : 'restaurant', target_id: who?.id ?? null, full_name, comment, rating, createdAt: new Date(Date.now() - hoursAgo * 3600_000).toISOString() })
  say(24 * 70, 4, 'Вкусно, но долго ждали кофе', 'Тимур')
  say(24 * 40, 5, 'Juda mazali', 'Ali')
  say(24 * 9, 2, 'Роллы привезли холодными', 'Камила')
  say(24 * 3, 5, '', '')
  say(30, 5, 'Лучшие вафли в городе! <b>Спасибо</b>', 'Лола')
  say(2, 3, 'Музыка громкая', 'Anonymous')
  say(24 * 45, 5, 'Очень внимательный', 'Сардор', daler)
  say(24 * 5, 4, '', 'Anonymous', daler)
  say(5, 5, 'Rahmat, Daler!', 'Aziza', daler)
  say(24 * 2, 5, 'Быстро и вежливо', 'Мадина', farangiz)
}

// Залы для стенда: основной, терраса и кухня (кухню гости не видят).
{
  const it = (kind, x, y, width, depth, more = {}) => ({ id: id(), kind, x, y, width, depth, rotation: 0, label: null, seats: null, shape: null, is_bookable: false, style: null, color: null, ...more })
  const t = (label, x, y, seats, shape = 'rect', width = seats > 4 ? 160 : 80, depth = 80, more = {}) => it('table', x, y, shape === 'round' ? Math.max(width, 90) : width, shape === 'round' ? Math.max(width, 90) : depth, { label, seats, shape, is_bookable: true, ...more })
  halls.push({
    id: id(), name: 'Основной зал', sort: 1, width: 1200, length: 800, floor: 'parquet', walls: 'full', wall_color: null, is_public: true,
    items: [
      it('door', 600, 800, 160, 14, { rotation: 180, style: 'double' }), it('window', 170, 0, 160, 14), it('window', 430, 0, 160, 14), it('window', 690, 0, 160, 14), it('window', 0, 420, 200, 14, { rotation: 270 }),
      it('reception', 640, 640, 180, 60, { rotation: 180 }), it('bar', 1010, 110, 320, 70), it('shelf', 1010, 25, 320, 40), it('carpet', 330, 330, 420, 300),
      t('1', 170, 170, 2, 'round'), t('2', 430, 170, 4), t('3', 690, 170, 4), t('4', 170, 420, 4, 'round', 110, 110, { style: 'marble' }), t('5', 440, 420, 6), t('6', 740, 420, 6),
      t('7', 1040, 400, 8, 'rect', 220, 90, { rotation: 90, style: 'dark', color: 'orange' }), t('8', 190, 660, 2), t('VIP', 960, 690, 6, 'round', 130, 130, { is_bookable: false, style: 'marble', color: 'purple' }),
      it('sofa', 60, 420, 220, 80, { rotation: 270 }), it('plant', 50, 50, 60, 60, { style: 'palm' }), it('plant', 1150, 750, 60, 60), it('plant', 50, 750, 70, 70, { style: 'flowers' }), it('column', 600, 400, 50, 50),
      it('fence', 900, 595, 310, 8, { style: 'rope' }), it('fence', 745, 690, 180, 8, { rotation: 90, style: 'rope' }), it('zone', 960, 695, 410, 190, { label: 'VIP-зона', color: 'purple' }), it('stage', 400, 700, 240, 160),
      it('lamp', 60, 570, 45, 45), it('lamp', 440, 420, 50, 50, { style: 'pendant' }), it('lamp', 740, 420, 50, 50, { style: 'pendant' }), it('lamp', 960, 690, 50, 50, { style: 'pendant', color: 'pink' }), it('tv', 1150, 560, 140, 30, { rotation: 90 }),
    ],
  })
  halls.push({
    id: id(), name: 'Терраса', sort: 2, width: 900, length: 600, floor: 'wood', walls: 'low', wall_color: null, is_public: true,
    items: [
      t('T1', 180, 160, 4, 'round', 100, 100, { color: 'green' }), t('T2', 450, 160, 4, 'round', 100, 100, { color: 'green' }), t('T3', 720, 160, 4, 'round', 100, 100, { color: 'green' }), t('T4', 300, 420, 6, 'rect', 160, 80, { color: 'green' }), t('T5', 620, 420, 6, 'rect', 160, 80, { color: 'green' }),
      it('plant', 50, 550, 80, 80, { style: 'tree' }), it('plant', 850, 550, 80, 80, { style: 'tree' }), it('plant', 50, 50, 70, 70, { style: 'flowers' }), it('plant', 850, 50, 70, 70, { style: 'flowers' }),
      it('fence', 450, 290, 420, 8, { style: 'planter' }), it('door', 0, 300, 100, 14, { rotation: 270, style: 'arch' }), it('lamp', 315, 60, 45, 45), it('lamp', 585, 60, 45, 45), it('armchair', 800, 420, 80, 80, { rotation: 90, color: 'beige' }),
    ],
  })
  halls.push({
    id: id(), name: 'Кухня', sort: 3, width: 600, length: 400, floor: 'tile', walls: 'full', wall_color: 'gray', is_public: false,
    items: [
      it('door', 600, 300, 90, 14, { rotation: 90 }), it('appliance', 60, 45, 90, 70, { style: 'fridge' }), it('appliance', 170, 45, 120, 70), it('appliance', 300, 45, 120, 70), it('appliance', 430, 45, 120, 70, { style: 'sink' }),
      it('appliance', 300, 220, 300, 70, { style: 'worktop' }), it('shelf', 45, 250, 200, 40, { rotation: 270 }), it('appliance', 150, 355, 160, 70, { rotation: 180, style: 'coffee' }), it('zone', 470, 320, 220, 130, { label: 'Выдача', color: 'orange' }),
    ],
  })
  // Подтверждённая бронь стенда сидит за столом 3: на её время он занят.
  const sitting = reservations.find((r) => r.status === 'confirmed')
  const tableId = (label) => halls[0].items.find((x) => x.label === label).id
  if (sitting) seat(sitting, tableId('3'), false)
  // Для плана зала в панели: за столом 1 уже сидят, стол 2 забронирован через час, стол 5 — на вечер.
  const put = (label, status, minutes, guests, who, by = null, sat = null) => {
    const at = status === 'seated' ? new Date(Date.now() + minutes * 60000).toISOString() : new Date(Math.ceil((Date.now() + minutes * 60000) / 1800000) * 1800000).toISOString()
    const r = { id: id(), status, reserved_at: at, guests, comment: null, table_id: null, table: null, table_label: null, staff_note: null, order_id: null, customer_id: who?.id ?? null, customer_name: who?.full_name ?? 'Mehmon', customer_phone: who?.phone ?? '', by_staff: !who, source: who ? 'site' : 'staff', created_by: by && actor(by), seated_by: sat && actor(sat) }
    reservations.push(r)
    seat(r, tableId(label), false)
  }
  // Стол 1: бронь добавил оператор, посадил админ. Стол 6: старая запись сотрудника, без имени.
  put('1', 'seated', -40, 2, null, staff[2], staff[1])
  put('6', 'confirmed', 200, 4, null)
  put('2', 'confirmed', 60, 4, ali)
  if (new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10)) put('5', 'confirmed', 300, 6, lola)
}

// ---------- сокет (ТЗ, B8): сравниваем заказы и брони до и после запроса и рассылаем отличия ----------
const copyState = () => ({
  orders: new Map(orders.map((o) => [o.id, { ...o }])),
  reservations: new Map(reservations.map((r) => [r.id, { ...r }])),
})
/** Изменение не из запроса (таймер Tez Yetkaz): рассылаем его так же. */
function live(change) {
  const before = copyState()
  change()
  announce(before)
}
function announce(before) {
  const office = io.to('office')
  for (const o of orders) {
    const old = before.orders.get(o.id)
    const unpaid = online(o) && o.payment_status !== 'paid'
    const sent = (was, d) => d && was?.status !== d.status
    const reason = !old ? (unpaid ? 'awaiting_payment' : 'created')
      : old.status !== o.status ? (o.status !== 'cancelled' ? 'status' : o.by_partner ? 'partner_cancelled' : 'cancelled')
      : old.payment_status !== o.payment_status ? 'paid'
      : sent(old.dispatch, o.dispatch) && o.dispatch.status === 'failed' ? 'dispatch_failed'
      : sent(old.dispatch, o.dispatch) && o.dispatch.status === 'sent' ? 'dispatch_sent'
      : old.dispatch?.courier_name !== o.dispatch?.courier_name ? 'courier'
      : old.delivery_fee !== o.delivery_fee || old.payment_method !== o.payment_method ? 'edited'
      : old.dispatch !== o.dispatch ? 'status' : null
    if (!reason) continue
    const { id, status, type, source, payment_method, payment_status, customer_name, scheduled_at } = o
    office.emit(reason === 'created' || reason === 'paid' ? 'order:new' : 'order:updated', { id, status, type, source, total: o.items_total + o.delivery_fee, payment_method, payment_status, customer_name, scheduled_at, reason })
  }
  for (const x of reservations) {
    const old = before.reservations.get(x.id)
    const { id, status, reserved_at, guests, customer_name, table_id, source = 'site' } = x
    // Стол, занятый самим оператором, приходит как обновление: звонить не о чем.
    if (!old || old.status !== status) office.emit(old || x.by_staff ? 'reservation:updated' : 'reservation:new', { id, status, reserved_at, guests, customer_name, table_id, source })
  }
}
/** Вышел, сменили пароль или заблокировали — токен больше не действует, соединение закрываем. */
function expire(who) {
  for (const [t, s] of staffTokens) if (who(t, s)) staffTokens.delete(t)
  for (const socket of io.sockets.values()) {
    if (staffTokens.has(socket.handshake.auth.token)) continue
    socket.emit('session:expired')
    socket.disconnect(true)
  }
}

const server = http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`)
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization')
    if (req.method === 'OPTIONS') return res.writeHead(204).end()
    const reply = (status, body) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
    try {
      const photo = photos.get(decodeURIComponent(url.pathname.slice(1)))
      if (photo) return res.writeHead(200, { 'Content-Type': photo.type }).end(photo.data)
      const body = await readBody(req)
      const path = url.pathname.replace(/^\/api/, '')
      for (const [method, pattern, handler] of routes) {
        if (method !== req.method) continue
        const match = path.match(new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`))
        if (!match || (match.groups?.id && !/^\d+$/.test(match.groups.id))) continue
        if (method !== 'GET') console.log(method, path, JSON.stringify(body).replace(/("(?:current_)?password":")[^"]*/g, '$1***'))
        const before = method === 'GET' ? null : copyState()
        const answer = handler({ req, body, p: match.groups ?? {}, q: url.searchParams })
        if (before) announce(before)
        if (answer instanceof Raw) return res.writeHead(answer.status, answer.headers).end(answer.data)
        return reply(method === 'POST' ? 201 : 200, answer)
      }
      fail(404, `Cannot ${req.method} ${url.pathname}`)
    } catch (err) {
      if (!(err instanceof Fail)) console.error(err)
      reply(err.status ?? 500, { statusCode: err.status ?? 500, error: 'Error', ...(err.body ?? { message: 'Internal server error' }), path: url.pathname, timestamp: now() })
    }
  })
  .listen(PORT, () => console.log(`Стенд: http://localhost:${PORT}/api`))

const io = new Server(server, { cors: { origin: true, credentials: true } }).of('/staff')
io.use((socket, next) => next(staffTokens.get(socket.handshake.auth.token)?.is_active ? undefined : new Error('unauthorized')))
io.on('connection', (socket) => {
  const s = staffTokens.get(socket.handshake.auth.token)
  socket.join('office')
  // Не больше пяти соединений на сотрудника: шестое вытесняет самое старое.
  const same = [...io.sockets.values()].filter((x) => staffTokens.get(x.handshake.auth.token) === s)
  if (same.length > 5) same[0].disconnect(true)
  socket.emit('ready', { id: s.id, role: s.role })
})
