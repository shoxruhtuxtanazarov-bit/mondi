'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'motion/react'
import { api, deliveryQuote, isOnline, ApiError, cafeIso, errorText, ORDER_TYPE, PAYMENT, PAYMENT_METHODS, rows, SITE_PAYMENTS, type Order, type OrderType, type PaymentMethod, type Quote } from '@/lib/api'
import { formatPrice } from '@/lib/format'
import { canLinkPay, linkPayFor, markComment, markPayStarted, payLink, readComment, rememberLink, type LinkMethod } from '@/lib/pay'
import { plural } from '@/lib/i18n'
import { track as countVisit } from '@/lib/track'
import { AddressFields, AddressTitle, checkAddress, Contact, type AddressDraft } from './account'
import { scrollToId, useI18n } from './app'
import { CartLines, useCart } from './cart'
import { DRAFT_KEY, Field, forgetAddress, Honeypot, loadCustomer, SlotPicker, type Slot } from './fields'
import { useOpenNow } from './Header'
import { useLiveMenu } from './live'
import { PastOrders } from './orders'
import { addAddress, authed, login, MAX_ADDRESSES, recentOrders, rememberOrder, useAccount, useCountdown, type Session } from './session'
import { closedErrorText, closedText, isClosedError, useOrdering } from './ordering'
import { Icon, Segmented, type IconName } from './ui'
import { CallInstead, useBotEnabled } from './Verify'

const TYPES: Array<{ key: OrderType; icon: IconName }> = [
  { key: 'delivery', icon: 'scooter' },
  { key: 'pickup', icon: 'bag' },
  { key: 'dine_in', icon: 'table' },
]
const PAYMENT_ICONS: Record<PaymentMethod, IconName> = { cash: 'cash', card_on_delivery: 'card', payme: 'phone', click: 'phone' }

// Черновик переживает перезагрузку вкладки: за кодом гость уходит в Telegram и возвращается.
// place — выбранный сохранённый адрес либо «новый»; null — гость ещё не выбирал.
type Draft = AddressDraft & { type: OrderType; place: number | 'new' | null; keep: boolean; timing: 'asap' | 'time'; slot: Slot; payment: PaymentMethod; comment: string }
const EMPTY: Draft = { type: 'delivery', place: null, title: '', address: '', point: null, keep: true, timing: 'asap', slot: { date: '', time: '', guests: 2 }, payment: 'cash', comment: '' }

function loadDraft(): Partial<Draft> {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_KEY) || '{}') || {}
  } catch {
    return {}
  }
}

/** Оформление заказа: способ получения → контакты → детали. Справа — состав заказа. */
export function OrderForm() {
  const { t, lang } = useI18n()
  const router = useRouter()
  const cart = useCart()
  const live = useLiveMenu()
  const open = useOpenNow()
  const bot = useBotEnabled()
  const session = useAccount()
  const [form, setForm] = useState<Draft>(EMPTY)
  const [loaded, setLoaded] = useState(false)
  // Чем можно платить в кафе (/payments/methods). При доставке список приходит вместе с ценой доставки.
  const [shop, setShop] = useState<PaymentMethod[]>(['cash', 'card_on_delivery'])
  const [quote, setQuote] = useState<{ key: string; data?: Quote; error?: string } | null>(null)
  const [trap, setTrap] = useState('')
  const [errors, setErrors] = useState<Record<string, boolean>>({})
  const [failure, setFailure] = useState('')
  const [sending, setSending] = useState(false)
  const [left, setLeft] = useState(false)
  const [wait, startWait] = useCountdown()
  const busy = useRef(false)

  const { type: wanted, address, point, slot, payment, comment } = form
  // Кафе может остановить часть услуг: выбранная закрыта — переходим на первую открытую.
  const ordering = useOrdering()
  const openTypes = TYPES.map((x) => x.key).filter((key) => ordering[key].is_open)
  const type = ordering[wanted].is_open ? wanted : (openTypes[0] ?? wanted)
  const shut = openTypes.length === 0
  const addresses = session?.addresses ?? []
  // Пока гость не выбрал сам, предлагаем первый сохранённый адрес.
  const place = form.place === 'new' ? undefined : (addresses.find((a) => a.id === form.place) ?? addresses[0])
  const canKeep = addresses.length < MAX_ADDRESSES
  const title = form.title || t.mine.addressTitles.find((x) => !addresses.some((a) => a.title === x)) || t.mine.addressTitles[0]
  // Ночью «как можно скорее» невозможно: кафе закрыто.
  const timing = open === false ? 'time' : form.timing
  const set = (patch: Partial<Draft>, ...fields: string[]) => {
    setForm((f) => ({ ...f, ...patch }))
    setFailure('')
    if (fields.length) setErrors((list) => ({ ...list, ...Object.fromEntries(fields.map((k) => [k, false])) }))
  }

  useEffect(() => {
    const known = loadCustomer()
    const draft = loadDraft()
    const saved: Draft = { ...EMPTY, address: known.address ?? '', point: known.point ?? null, ...draft }
    // Время из вчерашнего черновика уже не подходит — пусть форма предложит новое.
    if (saved.slot.date && saved.slot.time && new Date(cafeIso(saved.slot.date, saved.slot.time)).getTime() < Date.now() + 20 * 60_000) saved.slot = EMPTY.slot
    // Способ можно передать ссылкой: /order?method=pickup (кнопки на главной).
    const method = new URLSearchParams(window.location.search).get('method')
    if (method === 'delivery' || method === 'pickup' || method === 'dine_in') saved.type = method
    setForm(saved)
    setLoaded(true)
    api<Record<string, boolean>>('/payments/methods')
      .then((r) => {
        const list = PAYMENT_METHODS.filter((key) => r[key])
        if (list.length) setShop(list)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!loaded) return
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(form))
    } catch {
      /* приватный режим */
    }
  }, [form, loaded])

  // Цена доставки до выбранной точки. Спрашиваем, когда точка выбрана, а не пока гость двигает карту.
  const spot = type !== 'delivery' ? null : place ? { lat: place.lat, lng: place.lng } : point
  const spotKey = spot && Number.isFinite(spot.lat) && Number.isFinite(spot.lng) ? `${spot.lat},${spot.lng}` : ''
  useEffect(() => {
    if (!spotKey) return
    let off = false
    const [lat, lng] = spotKey.split(',').map(Number)
    const timer = setTimeout(() => {
      deliveryQuote(lat, lng).then(
        (data) => !off && setQuote({ key: spotKey, data }),
        // 400 — сюда не доставляем. Любая другая ошибка не мешает заказу: цену назовёт кафе.
        (err) => !off && setQuote({ key: spotKey, error: err instanceof ApiError && err.status === 400 ? errorText(err, lang) : undefined }),
      )
    }, 600)
    return () => {
      off = true
      clearTimeout(timer)
    }
  }, [spotKey, lang])
  const priced = quote && quote.key === spotKey ? quote : null
  const counting = Boolean(spotKey) && !priced
  // Ноль сервер отдаёт, пока цену назначает кафе: тогда она появится в заказе после оформления.
  const fee = priced?.data && priced.data.fee > 0 ? priced.data.fee : 0
  const rough = fee > 0 && priced?.data?.exact === false
  const total = cart.total + fee

  const allowed = type === 'delivery' && priced?.data?.methods?.length ? priced.data.methods : shop
  // Сайт предлагает не всё, что разрешает сервер (SITE_PAYMENTS). Если пересечения нет, верим серверу: иначе заказ не оформить.
  const offered = allowed.some((key) => SITE_PAYMENTS.includes(key)) ? SITE_PAYMENTS : PAYMENT_METHODS
  const methods = allowed.filter((key) => offered.includes(key))
  // Payme и Click, которые сервер ещё не включил, работают по ссылке кафе (lib/pay.ts): для сервера это заказ «наличными».
  const byLink = (key: PaymentMethod): key is LinkMethod => canLinkPay(key) && linkPayFor(type) && !methods.includes(key) && methods.includes('cash')
  const pay = methods.includes(payment) || byLink(payment) ? payment : methods[0]
  const { setPrices } = cart
  useEffect(() => {
    if (live) setPrices((id) => live.get(id)?.price)
  }, [live, setPrices])
  const gone = useMemo(() => (live ? cart.items.filter((x) => !live.get(x.id)?.available) : []), [live, cart.items])

  // Отчёт посещений: гость открыл оформление с блюдами в корзине. Один раз за открытие страницы.
  const begun = useRef(false)
  const filled = cart.ready && cart.items.length > 0
  useEffect(() => {
    if (!filled || begun.current) return
    begun.current = true
    countVisit({ type: 'checkout' })
  }, [filled])

  const finish = (order: Order, linked?: LinkMethod) => {
    rememberOrder(order)
    forgetAddress()
    try {
      sessionStorage.removeItem(DRAFT_KEY)
    } catch {
      /* приватный режим */
    }
    setLeft(true)
    cart.clear()
    const track = `/${lang}/order/${order.track_token}`
    if (order.pay_url && /^https:\/\//.test(order.pay_url)) {
      // Payme и Click возвращают гостя на узбекскую страницу заказа: запоминаем его язык и то, что он ушёл платить.
      if (canLinkPay(order.payment_method)) markPayStarted(order.track_token, order.payment_method, lang)
      window.history.replaceState(null, '', track)
      return window.location.assign(order.pay_url)
    }
    const link = linked && payLink(linked, order.total, order.id, window.location.origin + track, lang)
    if (!linked || !link) return router.push(track)
    // Сначала страница заказа попадает в историю: «назад» из Click вернёт гостя к заказу, а не к пустой форме.
    markPayStarted(order.track_token, linked)
    window.history.replaceState(null, '', track)
    window.location.assign(link)
  }

  const post = async (active: Session) => {
    if (busy.current) return
    busy.current = true
    setSending(true)
    setFailure('')
    let next: Session | null = null
    try {
      let saved = place
      if (type === 'delivery' && !saved && form.keep && canKeep && point) {
        // Адрес не сохранился — не повод терять заказ: отправим его как разовый.
        saved = await addAddress({ title: title.trim(), address: address.trim(), ...point }).catch((err) => {
          if (err instanceof ApiError && err.status === 401) throw err
          return undefined
        })
        if (saved) set({ place: saved.id, title: '' })
      }
      const linked = byLink(pay) ? pay : undefined
      const body = {
        type,
        items: cart.items.map((x) => ({ menu_id: x.id, quantity: x.qty })),
        ...(type !== 'delivery' ? {} : saved ? { address_id: saved.id } : point && { address: address.trim(), lat: point.lat, lng: point.lng }),
        ...(timing === 'time' ? { scheduled_at: cafeIso(slot.date, slot.time) } : {}),
        // По ссылке платят мимо сервера: для него это обычный заказ, способ записан в комментарии.
        payment_method: linked ? 'cash' : pay,
        ...(linked ? { comment: markComment(linked, comment) } : comment.trim() ? { comment: comment.trim() } : {}),
        website: trap,
      }
      const { order } = await authed<{ order: Order }>('/orders', { method: 'POST', body })
      // В отчёт посещений заказ уходит сразу: дальше гостя может унести на страницу оплаты.
      countVisit({ type: 'order' })
      if (linked) rememberLink(order.track_token, linked)
      finish(order, linked)
    } catch (err) {
      const e = err instanceof ApiError ? err : new ApiError(0, '')
      if (e.status === 401) {
        // Сессия закрыта: гость входит заново, и заказ уходит сам. Форма и корзина на месте.
        next = await login(true)
        if (next && place && next.phone !== active.phone) {
          // Вошёл другой человек: адрес прежнего гостя ему не подходит.
          next = null
          set({ place: null })
          setFailure(t.order.checkAddress)
        }
      } else if (e.status === 0 || e.status >= 500) {
        // Связь оборвалась, но заказ мог дойти. Проверяем, чтобы гость не заказал дважды.
        const mine = await authed<unknown>('/orders/my').then(rows<Order>).catch(() => [])
        const known = new Set(recentOrders().map((r) => r.token))
        const same = mine.find((o) => !known.has(o.track_token) && Date.now() - new Date(o.createdAt).getTime() < 5 * 60_000 && o.items_total === cart.total)
        if (same) finish(same, readComment(same.comment).method ?? undefined)
        else setFailure(errorText(e, lang))
      } else if (isClosedError(e)) {
        // Услугу остановили, пока гость заполнял форму: корзина остаётся, форма покажет, что открыто.
        setFailure(await closedErrorText(e, type, lang, t.paused))
      } else {
        if (e.retryAfter) startWait(e.retryAfter)
        setFailure(errorText(e, lang))
      }
    } finally {
      busy.current = false
      setSending(false)
    }
    if (next) void post(next)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (sending || wait > 0) return
    const found = {
      ...(type === 'delivery' && !place ? checkAddress({ title, address, point }) : {}),
      date: timing === 'time' && !slot.date,
      time: timing === 'time' && !slot.time,
    }
    setErrors(found)
    if (Object.values(found).some(Boolean)) {
      requestAnimationFrame(() => document.querySelector('.order-form .has-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
      return
    }
    if (gone.length) return scrollToId('order-items')
    if (type === 'delivery' && priced?.error) {
      setFailure(priced.error)
      return scrollToId('delivery-quote')
    }
    const guest = await login()
    if (guest) void post(guest)
  }

  // Корзина читается из браузера после загрузки — до этого не знаем, пуста ли она.
  if (!cart.ready || !loaded || left) return <div className="order order--loading" aria-hidden="true" />

  if (cart.items.length === 0) {
    return (
      <div className="order order--empty">
        <span className="drawer__plate" aria-hidden="true">
          <Icon name="bag" size={30} />
        </span>
        <h2>{t.cart.empty}</h2>
        <p>{t.cart.emptyText}</p>
        <Link href={`/${lang}/menu`} className="btn btn--primary">
          {t.cart.toMenu}
          <Icon name="arrow" size={18} />
        </Link>
        <Link href={`/${lang}/profile`} className="link-btn">
          {t.mine.title}
        </Link>
      </div>
    )
  }

  return (
    <>
      <form className="order order-form" onSubmit={submit} noValidate>
        <div className="order__main">
          <section className="step">
            <h2>
              <span>1</span>
              {t.order.step1}
            </h2>
            <Segmented name="method" value={type} onChange={(key) => (set({ type: key }), setErrors({}))} options={TYPES.map(({ key, icon }) => ({ key, label: ORDER_TYPE[lang][key], icon, disabled: !ordering[key].is_open }))} />
            {shut ? (
              <div className="paused paused--all" role="status" data-paused="all">
                <b>{t.paused.all}</b>
                <p>{t.paused.allText}</p>
              </div>
            ) : (
              TYPES.filter(({ key }) => !ordering[key].is_open).map(({ key }) => (
                <p key={key} className="paused" data-paused={key}>
                  <b>{ORDER_TYPE[lang][key]}:</b> {closedText(ordering[key], lang, t.paused)}
                </p>
              ))
            )}
            <p className="step__hint">
              {t.order.methodHints[type]}
              {type === 'dine_in' && (
                <>
                  {' '}
                  <Link href={`/${lang}/booking`}>{t.order.needTable}</Link>
                </>
              )}
            </p>

            {type === 'delivery' && (
              <div className="step__fields">
                {addresses.length > 0 ? (
                  <div className="places" role="radiogroup" aria-label={t.order.address}>
                    {addresses.map((a) => (
                      <button key={a.id} type="button" role="radio" aria-checked={place?.id === a.id} className={`place ${place?.id === a.id ? 'is-active' : ''}`} onClick={() => set({ place: a.id }, 'address', 'point')}>
                        <Icon name="pin" size={20} />
                        <span>
                          <b>{a.title}</b>
                          <small>{a.address}</small>
                        </span>
                      </button>
                    ))}
                    <button type="button" role="radio" aria-checked={!place} className={`place ${place ? '' : 'is-active'}`} onClick={() => set({ place: 'new' })}>
                      <Icon name="plus" size={20} />
                      <b>{t.mine.newAddress}</b>
                    </button>
                  </div>
                ) : (
                  !session && (
                    <button type="button" className="link-btn" onClick={() => void login()}>
                      <Icon name="user" size={18} />
                      {t.order.haveAddress}
                    </button>
                  )
                )}
                {!place && (
                  <>
                    <AddressFields value={form} errors={errors} onChange={(patch) => set({ ...patch, place: 'new' }, ...Object.keys(patch))} />
                    {canKeep && (
                      <label className="check">
                        <input type="checkbox" checked={form.keep} onChange={(e) => set({ keep: e.target.checked })} />
                        <span className="check__box" aria-hidden="true">
                          <Icon name="check" size={14} />
                        </span>
                        <span>{t.order.keepAddress}</span>
                      </label>
                    )}
                    {canKeep && form.keep && <AddressTitle value={title} onChange={(next) => set({ title: next })} />}
                  </>
                )}
                {priced?.error ? (
                  <p className="form-error" id="delivery-quote" role="alert">
                    {priced.error}
                  </p>
                ) : (
                  <p className={`quote${fee > 0 ? ' is-known' : ''}`} id="delivery-quote" aria-live="polite">
                    <Icon name="scooter" size={20} />
                    {counting ? (
                      <span>{t.order.feeCounting}</span>
                    ) : fee > 0 ? (
                      <span>
                        <b>
                          {t.order.feeIs(rough)} {formatPrice(fee)} {t.currency}
                        </b>
                        {(priced?.data?.eta || priced?.data?.km) && <small>{[priced.data.eta && t.order.eta(priced.data.eta), priced.data.km && t.order.km(priced.data.km)].filter(Boolean).join(' · ')}</small>}
                      </span>
                    ) : (
                      <span>{spotKey ? t.order.deliveryFee : t.order.feePick}</span>
                    )}
                  </p>
                )}
              </div>
            )}

            <div className="step__fields">
              <div className="field">
                <span className="field__label">{t.order.when}</span>
                {open === false ? (
                  <p className="form-note">{t.order.closedNow}</p>
                ) : (
                  <Segmented
                    name="timing"
                    value={timing}
                    onChange={(key) => set({ timing: key }, 'date', 'time')}
                    options={[
                      { key: 'asap', label: t.order.asap, icon: 'bolt' },
                      { key: 'time', label: t.order.atTime, icon: 'clock' },
                    ]}
                  />
                )}
              </div>
              {timing === 'time' && <SlotPicker value={slot} onChange={(next) => set({ slot: next }, 'date', 'time')} errors={errors} guests={false} maxDays={6} lead={25} />}
            </div>
          </section>

          <section className="step">
            <h2>
              <span>2</span>
              {t.order.step2}
            </h2>
            <Contact session={session} />
            {session && <PastOrders />}
          </section>

          <section className="step">
            <h2>
              <span>3</span>
              {t.order.step3}
            </h2>
            <div className="field">
              <span className="field__label">{t.order.payment}</span>
              {/* Показываем только способы из SITE_PAYMENTS (сейчас — наличные, Payme и Click). Payme и Click,
                  пока сервер их не включил, стоят серыми со «Скоро» (оплата по ссылке кафе выключена в lib/pay.ts).
                  Наличные и карту при получении показываем, только если сервер их разрешил. */}
              <div className="pays" role="radiogroup" aria-label={t.order.payment}>
                {offered.filter((key) => isOnline(key) || methods.includes(key)).map((key) => {
                  const on = methods.includes(key) || byLink(key)
                  return (
                    <button key={key} type="button" role="radio" aria-checked={pay === key} disabled={!on} data-pay={key} className={`pay${pay === key ? ' is-active' : ''}`} onClick={() => set({ payment: key })}>
                      <span className={`pay__mark pay__mark--${key}`} aria-hidden="true">{isOnline(key) ? PAYMENT[lang][key][0] : <Icon name={PAYMENT_ICONS[key]} size={22} />}</span>
                      <span className="pay__text">
                        <b>{PAYMENT[lang][key]}</b>
                        <small>{on ? t.order.payNote[key] : t.order.paySoon}</small>
                      </span>
                      <span className="pay__dot" aria-hidden="true" />
                    </button>
                  )
                })}
              </div>
            </div>
            <Field label={t.order.comment}>
              <textarea className="input" rows={2} placeholder={t.order.commentPh} value={comment} maxLength={500} onChange={(e) => set({ comment: e.target.value })} />
            </Field>
          </section>

          <Honeypot value={trap} onChange={setTrap} />
        </div>

        <aside className="order__side">
          <div className="summary" id="order-items">
            <header>
              <h2>{t.order.yourOrder}</h2>
              <span>
                {cart.count} {plural(cart.count, t.cart.items)}
              </span>
            </header>
            <div className="summary__list">
              <CartLines compact />
            </div>
            <Link href={`/${lang}/menu`} className="link-btn">
              <Icon name="plus" size={14} /> {t.cart.more}
            </Link>

            {gone.length > 0 && (
              <div className="gone" role="alert">
                <p>{t.order.gone(gone.map((x) => x.name).join(', '))}</p>
                <button type="button" className="btn btn--quiet" onClick={() => gone.forEach((x) => cart.setQty(x.id, 0))}>
                  {t.order.removeGone}
                </button>
              </div>
            )}

            {fee > 0 && (
              <dl className="summary__rows">
                <div>
                  <dt>{t.order.dishes}</dt>
                  <dd>{formatPrice(cart.total)}</dd>
                </div>
                <div>
                  <dt>{t.track.delivery}</dt>
                  <dd>
                    {rough && '≈ '}
                    {formatPrice(fee)}
                  </dd>
                </div>
              </dl>
            )}
            <div className="summary__total">
              <span>
                {t.cart.total}
                {type === 'delivery' && (fee === 0 || rough) && <small>{rough ? t.order.feeRough : t.cart.deliveryNote}</small>}
              </span>
              <strong>
                {rough && '≈ '}
                {formatPrice(total)} <small>{t.currency}</small>
              </strong>
            </div>

            <AnimatePresence>
              {failure && (
                <motion.p className="form-error" role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                  {failure}
                </motion.p>
              )}
            </AnimatePresence>

            {bot === false && !session ? (
              <CallInstead />
            ) : (
              <button type="submit" className="btn btn--primary btn--wide btn--big" disabled={sending || wait > 0 || gone.length > 0 || shut}>
                {shut ? t.paused.all : wait > 0 ? t.verify.wait(wait) : sending ? t.order.sending : session && isOnline(pay) ? t.order.payOnline : t.order.submit}
                {!shut && !sending && wait === 0 && <small>{session ? `${ORDER_TYPE[lang][type]} · ${rough ? '≈ ' : ''}${formatPrice(total)} ${t.currency}` : t.order.nextVerify}</small>}
              </button>
            )}
          </div>
        </aside>
      </form>

    </>
  )
}
