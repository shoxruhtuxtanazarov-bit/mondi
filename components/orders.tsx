'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { motion } from 'motion/react'
import {
  api, ApiError, DELIVERY_STAGE, errorText, formatMoment, isFinal, isOnline, ORDER_STATUS, ORDER_TYPE, orderPath, PAYMENT, PAYMENT_STATUS, rows,
  type Order, type OrderStatus,
} from '@/lib/api'
import { formatPrice } from '@/lib/format'
import { canLinkPay, LINK_NAME, LINK_PAY, linkNote, markPayStarted, payLink, readComment, takePayLang } from '@/lib/pay'
import { site } from '@/lib/site'
import { useI18n } from './app'
import { useCart } from './cart'
import { loadLiveMenu } from './live'
import { OrderReview } from './Review'
import { authed, login } from './session'
import { EASE, Icon, type IconName } from './ui'

const STATUS_ICONS: Record<OrderStatus, IconName> = { pending: 'clock', preparing: 'flame', ready: 'bag', on_the_way: 'scooter', delivered: 'check', cancelled: 'close' }
const POLL_MS = 12_000
// Гость вернулся из Payme или Click: подтверждение идёт несколько секунд, поэтому первую минуту спрашиваем чаще.
const PAY_POLL_MS = 3_000
const PAY_WINDOW_MS = 60_000

/** «Повторить»: кладёт те же блюда в корзину по сегодняшней цене, пропуская то, чего нет. */
export function RepeatButton({ order, className = 'btn btn--quiet' }: { order: Order; className?: string }) {
  const { t } = useI18n()
  const cart = useCart()
  const [note, setNote] = useState('')
  const repeat = async () => {
    const menu = await loadLiveMenu(true)
    const here = order.items.filter((x) => menu?.get(x.menu_id)?.available ?? !menu)
    cart.addMany(here.map((x) => ({ id: x.menu_id, name: menu?.get(x.menu_id)?.name ?? x.name, price: menu?.get(x.menu_id)?.price ?? x.price, src: menu?.get(x.menu_id)?.src ?? null, qty: x.quantity })))
    setNote(here.length === order.items.length ? t.mine.repeated : here.length ? t.mine.repeatedPart : t.mine.repeatedNone)
  }
  return (
    <span className="repeat">
      <button type="button" className={className} onClick={repeat}>
        <Icon name="repeat" size={18} />
        {t.mine.repeat}
      </button>
      {note && <small role="status">{note}</small>}
    </span>
  )
}

export const summary = (order: Order) => order.items.map((x) => (x.quantity > 1 ? `${x.name} × ${x.quantity}` : x.name)).join(', ')

/* ---------- прошлые заказы в оформлении ---------- */

export function PastOrders() {
  const { t, lang } = useI18n()
  const [orders, setOrders] = useState<Order[]>([])
  useEffect(() => {
    let live = true
    authed<unknown>('/orders/my')
      .then((data) => live && setOrders(rows<Order>(data).slice(0, 3)))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  if (!orders.length) return null
  return (
    <div className="past">
      <h3>{t.mine.past}</h3>
      <ul>
        {orders.map((o) => (
          <li key={o.id}>
            <span>
              <b>{summary(o)}</b>
              <small>
                {formatMoment(o.createdAt, lang)} · {formatPrice(o.total)} {t.currency}
              </small>
            </span>
            <RepeatButton order={o} className="link-btn" />
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ---------- отслеживание ---------- */

export function OrderTrack({ token }: { token: string }) {
  const { t, lang } = useI18n()
  const [order, setOrder] = useState<Order | null>(null)
  const [problem, setProblem] = useState<'missing' | 'offline' | null>(null)
  const [cancelError, setCancelError] = useState('')
  const [asking, setAsking] = useState(false)
  const [checking, setChecking] = useState(false)
  const router = useRouter()
  const quick = useRef(false)

  useEffect(() => {
    const note = linkNote(token)
    // Оплата возвращает гостя на узбекскую страницу — открываем её на том языке, на котором он заказывал.
    const want = takePayLang(token)
    if (want && want !== lang) router.replace(`/${want}/order/${token}`)
    if (!note?.started || Date.now() - note.started > 30 * 60_000) return
    quick.current = true
    setChecking(true)
    const timer = setTimeout(() => {
      quick.current = false
      setChecking(false)
    }, PAY_WINDOW_MS)
    return () => clearTimeout(timer)
    // Язык читаем один раз: дальше гость переключает его сам.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const load = useCallback(async () => {
    try {
      const next = await api<Order>(`/orders/track/${encodeURIComponent(token)}`)
      setOrder(next)
      setProblem(null)
      // Чаще спрашиваем, только пока ждём деньги по онлайн-заказу.
      if (!isOnline(next.payment_method) || next.payment_status !== 'unpaid' || isFinal(next.status)) quick.current = false
      return isFinal(next.status)
    } catch (err) {
      const missing = err instanceof ApiError && err.status === 404
      setProblem(missing ? 'missing' : 'offline')
      return missing
    }
  }, [token])

  // Опрашиваем, пока заказ не завершён. На скрытой вкладке молчим, при возвращении — сразу обновляем.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let stopped = false
    const tick = async () => {
      clearTimeout(timer)
      if (document.hidden || stopped) return
      const final = await load()
      if (final) stopped = true
      if (!stopped) {
        clearTimeout(timer)
        timer = setTimeout(tick, quick.current ? PAY_POLL_MS : POLL_MS)
      }
    }
    void tick()
    document.addEventListener('visibilitychange', tick)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [load])

  if (problem === 'missing') {
    return (
      <div className="order order--empty">
        <h1>{t.track.missing}</h1>
        <p>{t.track.missingText}</p>
        <Link href={`/${lang}/profile`} className="btn btn--primary">
          {t.mine.title}
        </Link>
      </div>
    )
  }
  if (!order) {
    return (
      <div className="order order--loading" role="status">
        {problem === 'offline' && <p className="form-error">{errorText(null, lang)}</p>}
      </div>
    )
  }

  const path = orderPath(order.type)
  const at = path.indexOf(order.status)
  const cancelled = order.status === 'cancelled'
  const waitingPay = isOnline(order.payment_method) && order.payment_status === 'unpaid' && !isFinal(order.status)
  const refund = order.payment_status === 'refund_required' ? t.track.refundSoon : order.payment_status === 'refunded' ? t.track.refunded : ''
  const text = cancelled
    ? [order.cancel_reason || t.track.texts.cancelled, refund].filter(Boolean).join(' ')
    : waitingPay && order.status === 'pending'
      ? t.track.payWait
      : order.status === 'pending' && order.payment_status === 'paid'
        ? t.track.paidPending
        : order.type !== 'delivery' && order.status === 'ready'
          ? t.track.readyHere
          : t.track.texts[order.status]
  // Курьер и его этап приходят от Tez Yetkaz: курьера могут назначить ещё до «В пути», а могут и сменить.
  const courier = !isFinal(order.status) && (order.courier?.name || order.courier?.phone) ? order.courier : null
  const stage = !isFinal(order.status) && order.delivery && order.delivery.status !== 'delivered' && order.delivery.status !== 'cancelled' ? order.delivery : null
  const stageText = stage && ((lang === 'uz' && stage.label) || DELIVERY_STAGE[lang][stage.status] || stage.label || '')
  const eta = stage && Number(stage.eta_min) > 0 ? Math.round(Number(stage.eta_min)) : 0
  // «В пути» уже сказано заголовком: рядом с курьером оставляем только время.
  const repeats = order.status === 'on_the_way' && stage?.status === 'onway'
  // Оплата по ссылке кафе (lib/pay.ts): способ записан в комментарии, запасной след — в памяти браузера.
  const mark = readComment(order.comment)
  const note = linkNote(token)
  const byLink = LINK_PAY !== 'off' && !isOnline(order.payment_method) && !order.pay_url ? (mark.method ?? note?.method ?? null) : null
  const linked = byLink && order.payment_status === 'unpaid' && !isFinal(order.status) ? byLink : null
  const link = linked && payLink(linked, order.total, order.id, `${window.location.origin}/${lang}/order/${order.track_token}`, lang)

  const cancel = async () => {
    setAsking(false)
    setCancelError('')
    if (!(await login())) return
    try {
      await authed(`/orders/my/${order.id}/cancel`, { method: 'POST', body: {} })
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        if (await login(true)) void cancel()
        return
      }
      setCancelError(errorText(err, lang))
    }
    void load()
  }

  return (
    <div className="track">
      <header className={`track__head ${cancelled ? 'is-cancelled' : ''}`}>
        <p>
          {t.track.order} № {order.id} · {ORDER_TYPE[lang][order.type]}
        </p>
        <motion.h1 key={order.status} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }} aria-live="polite">
          {ORDER_STATUS[lang][order.status]}
        </motion.h1>
        <p className="track__text">{waitingPay && checking ? <span className="track__checking">{t.track.payChecking}</span> : text}</p>

        {!cancelled && (
          <ol className="track__path">
            {path.map((status, i) => (
              <li key={status} className={i < at || order.status === 'delivered' ? 'is-done' : i === at ? 'is-now' : ''} aria-current={i === at ? 'step' : undefined}>
                <span>
                  <Icon name={STATUS_ICONS[status]} size={22} />
                </span>
                <small>{status === 'pending' ? t.track.waiting : ORDER_STATUS[lang][status]}</small>
              </li>
            ))}
          </ol>
        )}

        {(courier || stageText) && (
          <div className="track__courier" data-stage={stage?.status}>
            <span>
              <small>{courier ? t.track.courier : t.track.delivery}</small>
              {courier && <b>{courier.name || courier.phone}</b>}
              {stageText && (!repeats || eta > 0) && (
                <em aria-live="polite">
                  <i aria-hidden="true" />
                  {[repeats ? '' : stageText, eta > 0 && t.order.eta(eta)].filter(Boolean).join(' · ')}
                </em>
              )}
            </span>
            {courier?.phone && (
              <a className="btn btn--light" href={`tel:${courier.phone.replace(/[^+\d]/g, '')}`}>
                <Icon name="phone" size={18} />
                {t.nav.call}
              </a>
            )}
          </div>
        )}
        {problem === 'offline' && <p className="track__offline">{t.track.offline}</p>}
      </header>

      {order.status === 'delivered' && <OrderReview orderId={order.id} />}

      <div className="track__grid">
        <section className="step">
          <h2>{t.order.yourOrder}</h2>
          <ul className="bill">
            {order.items.map((x) => (
              <li key={x.menu_id}>
                <span>
                  {x.name} <small>× {x.quantity}</small>
                </span>
                <span>{formatPrice(x.sum)}</span>
              </li>
            ))}
            {order.type === 'delivery' && (
              <li>
                <span>{t.track.delivery}</span>
                <span>{formatPrice(order.delivery_fee)}</span>
              </li>
            )}
            <li className="bill__total">
              <span>{t.cart.total}</span>
              <strong>
                {formatPrice(order.total)} <small>{t.currency}</small>
              </strong>
            </li>
          </ul>
          {order.pay_url && /^https:\/\//.test(order.pay_url) && (
            <a className="btn btn--primary btn--wide btn--big" href={order.pay_url} onClick={() => canLinkPay(order.payment_method) && markPayStarted(token, order.payment_method, lang)}>
              {t.track.pay}
            </a>
          )}
          {linked && link && (
            <div className="paylink" data-paylink={linked}>
              <a className="btn btn--primary btn--wide btn--big" href={link} onClick={() => markPayStarted(token, linked)}>
                {t.track.payVia(LINK_NAME[linked])}
              </a>
              <p>{note?.started ? t.track.payStarted : t.track.payLinkNote}</p>
            </div>
          )}
        </section>

        <section className="step">
          <h2>{t.order.step3}</h2>
          <dl className="facts">
            <div>
              <dt>{t.order.when}</dt>
              <dd>{order.scheduled_at ? formatMoment(order.scheduled_at, lang) : t.order.asap}</dd>
            </div>
            {order.address && (
              <div>
                <dt>{t.order.address}</dt>
                <dd>{order.address}</dd>
              </div>
            )}
            {order.type !== 'delivery' && (
              <div>
                <dt>{t.contacts.address}</dt>
                <dd>{site.address[lang]}</dd>
              </div>
            )}
            <div>
              <dt>{t.order.payment}</dt>
              <dd>
                {byLink ? LINK_NAME[byLink] : PAYMENT[lang][order.payment_method]}
                {byLink && link ? <small> · {t.track.payCheck}</small> : (isOnline(order.payment_method) || order.payment_status !== 'unpaid') && <small> · {PAYMENT_STATUS[lang][order.payment_status]}</small>}
              </dd>
            </div>
            {mark.text && (
              <div>
                <dt>{t.order.comment}</dt>
                <dd>{mark.text}</dd>
              </div>
            )}
          </dl>
          {cancelError && (
            <p className="form-error" role="alert">
              {cancelError}
            </p>
          )}
          <div className="track__actions">
            <a className="btn btn--quiet" href={site.phoneHref}>
              <Icon name="phone" size={18} />
              {t.track.callCafe}
            </a>
            {isFinal(order.status) && <RepeatButton order={order} />}
            {order.can_cancel &&
              (asking ? (
                <span className="confirm">
                  {t.mine.sure}
                  <button type="button" className="btn btn--danger" onClick={cancel}>
                    {t.mine.yesCancel}
                  </button>
                  <button type="button" className="btn btn--quiet" onClick={() => setAsking(false)}>
                    {t.mine.no}
                  </button>
                </span>
              ) : (
                <button type="button" className="link-btn link-btn--danger" onClick={() => setAsking(true)}>
                  {t.mine.cancelOrder}
                </button>
              ))}
          </div>
        </section>
      </div>

    </div>
  )
}
