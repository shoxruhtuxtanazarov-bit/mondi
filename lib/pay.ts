/**
 * Оплата по ссылке кафе — запасной режим, пока сервер не подключил ключи Payme и Click.
 *
 * Сервер в этом режиме про онлайн-оплату не знает: заказ уходит как «наличные», а в комментарий
 * ставится метка «[Click] …». По ней сайт показывает гостю кнопку оплаты, а панель — просьбу
 * проверить поступление в кабинете Click или Payme. Деньги сервер сам не отмечает.
 *
 * Как только /payments/methods ответит `true`, сайт перестаёт пользоваться этими ссылками:
 * оплату ведёт сервер (pay_url, статус «Оплачен»).
 */
import type { Locale } from './i18n'

export type LinkMethod = 'payme' | 'click'

/** Данные кассы кафе. Это не секреты: они видны в обычной ссылке на оплату. */
const CLICK = { service_id: '31990', merchant_id: '24283' }
const PAYME_MERCHANT = '65cf4b403c319dec9d8b3a8d'

export const LINK_NAME: Record<LinkMethod, string> = { click: 'Click', payme: 'Payme' }

/**
 * Где работает оплата по ссылке, пока сервер отвечает, что Payme и Click выключены:
 * 'all' — везде, 'no_delivery' — только самовывоз и «в кафе», 'off' — нигде (кнопки серые, «Скоро», как в ТЗ backend).
 * При доставке через Tez Yetkaz курьер берёт с гостя наличные, поэтому оплаченный по ссылке заказ оператор должен отметить сам.
 */
// Выключено 25.12.2026 по решению владельца: до подключения ключей на сервере Payme и Click стоят серыми со «Скоро».
export const LINK_PAY = 'off' as 'all' | 'no_delivery' | 'off'
export const linkPayFor = (type: string) => LINK_PAY === 'all' || (LINK_PAY === 'no_delivery' && type !== 'delivery')
export const canLinkPay = (method?: string | null): method is LinkMethod => method === 'payme' || method === 'click'

/** Ссылка на оплату суммы `amount` (сум) за заказ `order`. `back` — куда вернуть гостя. */
export function payLink(method: LinkMethod, amount: number, order: number | string, back: string, lang: Locale): string | null {
  const sum = Math.round(Number(amount))
  if (!Number.isFinite(sum) || sum <= 0) return null
  if (method === 'click') {
    const query = new URLSearchParams({ ...CLICK, amount: String(sum), transaction_param: String(order), return_url: back })
    return `https://my.click.uz/services/pay?${query}`
  }
  // Payme считает в тийинах; параметры чека передаются одной строкой в base64.
  return `https://checkout.paycom.uz/${btoa(`m=${PAYME_MERCHANT};ac.order_id=${order};a=${sum * 100};l=${lang};c=${encodeURI(back)}`)}`
}

/* ---------- метка в комментарии ---------- */

// Одна строка на двух языках: её читают оператор, курьер и сам гость.
const NOTE = 'Onlayn to‘lov · Оплата онлайн'
const MARK = /^\[(Click|Payme)\]\s*/
const MAX_COMMENT = 500

/** Комментарий заказа с меткой способа оплаты впереди. */
export function markComment(method: LinkMethod, comment: string) {
  const head = `[${LINK_NAME[method]}] ${NOTE}`
  const text = comment.trim()
  return (text ? `${head}\n${text}` : head).slice(0, MAX_COMMENT)
}

/** Разбирает комментарий: каким способом гость платит по ссылке и что он написал сам. */
export function readComment(comment?: string | null): { method: LinkMethod | null; text: string } {
  const raw = comment ?? ''
  const found = MARK.exec(raw)
  if (!found) return { method: null, text: raw }
  let text = raw.slice(found[0].length)
  if (text.startsWith(NOTE)) text = text.slice(NOTE.length)
  return { method: found[1].toLowerCase() as LinkMethod, text: text.replace(/^[\s·.—-]+/, '') }
}

/* ---------- память браузера ---------- */

// Запасной след на случай, если сервер обрежет комментарий, и отметка «гость уже уходил платить».
const KEY = 'mondi-pay-link'
// lang — на каком языке гость ушёл платить: Payme и Click возвращают его всегда на узбекскую страницу.
type Note = { method: LinkMethod; started?: number; lang?: Locale }

function notes(): Record<string, Note> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {}
  } catch {
    return {}
  }
}

function save(token: string, note: Note) {
  try {
    // Храним только последние заказы: старые ссылки никому не нужны.
    const rest = Object.entries(notes()).filter(([key]) => key !== token).slice(-9)
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...rest, [token, note]])))
  } catch {
    /* приватный режим */
  }
}

export const linkNote = (token: string): Note | null => notes()[token] ?? null
export const rememberLink = (token: string, method: LinkMethod) => save(token, { ...linkNote(token), method })
/** Гость нажал «Оплатить»: дальше не торопим его платить второй раз. */
export const markPayStarted = (token: string, method: LinkMethod, lang?: Locale) => save(token, { method, started: Date.now(), ...(lang ? { lang } : {}) })
/** Язык, на котором гость уходил платить. Читается один раз: дальше язык гость меняет сам. */
export function takePayLang(token: string): Locale | null {
  const note = linkNote(token)
  if (!note?.lang) return null
  save(token, { method: note.method, started: note.started })
  return note.lang
}
