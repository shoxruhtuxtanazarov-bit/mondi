'use client'

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { api, ApiError, errorText, formatMoment, isFinal, MY_RESERVATION_STATUS, ORDER_STATUS, rows, type Address, type Device, type Order, type Reservation } from '@/lib/api'
import { formatPrice, fullPhone } from '@/lib/format'
import { canLinkPay, markPayStarted } from '@/lib/pay'
import { useI18n } from './app'
import { Field } from './fields'
import { Modal } from './Modal'
import { RepeatButton, summary } from './orders'
import { addAddress, authed, getSession, loadProfile, login, logout, MAX_ADDRESSES, recentOrders, saveName, useAccount, type Session } from './session'
import { Icon, Segmented, type IconName } from './ui'

const AddressForm = dynamic(() => import('./AddressForm').then((m) => m.AddressForm), { ssr: false })

const TABS = ['orders', 'bookings', 'addresses', 'details'] as const
type Tab = (typeof TABS)[number]
const TAB_ICONS: Record<Tab, IconName> = { orders: 'bag', bookings: 'calendar', addresses: 'pin', details: 'user' }

/** Профиль гостя: заказы, брони, адреса, свои данные и устройства. */
export function Profile() {
  const { t } = useI18n()
  const session = useAccount()
  const [ready, setReady] = useState(false)
  const [tab, setTab] = useState<Tab>('orders')

  useEffect(() => {
    setReady(true)
    const wanted = new URLSearchParams(window.location.search).get('tab') as Tab
    if (TABS.includes(wanted)) setTab(wanted)
    // Открыли профиль без входа — сразу предлагаем войти.
    if (!getSession()) void login()
  }, [])

  const open = (next: Tab) => {
    setTab(next)
    window.history.replaceState(null, '', `?tab=${next}`)
  }

  // Вход хранится в браузере: до загрузки не знаем, гость это или нет.
  if (!ready) return <div className="profile profile--loading" aria-hidden="true" />

  return (
    <div className="profile">
      <header className="profile__card">
        <span className="profile__face" aria-hidden="true">
          {session?.name ? session.name.trim()[0].toUpperCase() : <Icon name="user" size={34} />}
        </span>
        <div>
          <h1>{session?.name || t.mine.title}</h1>
          <p>{session ? fullPhone(session.phone) : t.mine.lead}</p>
        </div>
        {!session && (
          <button type="button" className="btn btn--light btn--big" onClick={() => void login()}>
            {t.verify.enter}
          </button>
        )}
      </header>

      {session ? (
        <>
          <Segmented name="profile" value={tab} onChange={open} options={TABS.map((key) => ({ key, label: t.mine[key], icon: TAB_ICONS[key] }))} />
          {/* Вошёл другой человек — всё загружаем заново. */}
          <div key={session.phone}>
            {tab === 'orders' && <Orders />}
            {tab === 'bookings' && <Bookings />}
            {tab === 'addresses' && <Addresses list={session.addresses} />}
            {tab === 'details' && <Details session={session} />}
          </div>
        </>
      ) : (
        <DeviceOrders />
      )}
    </div>
  )
}

/* ---------- общее ---------- */

/** Список с сервера. Ошибку показываем, только если показать больше нечего или не вышло само действие. */
function useList<T>(path: string) {
  const { lang } = useI18n()
  const [list, setList] = useState<T[] | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    try {
      setList(rows<T>(await authed<unknown>(path)))
      setError('')
    } catch (err) {
      setError(errorText(err, lang))
    }
  }, [path, lang])
  useEffect(() => void load(), [load])
  const run = async (action: () => Promise<unknown>) => {
    try {
      await action()
      await load()
    } catch (err) {
      setError(errorText(err, lang))
    }
  }
  return { list, error, run }
}

const Problem = ({ text }: { text: string }) =>
  text && (
    <p className="form-error" role="alert">
      {text}
    </p>
  )

/** Действие, которое нельзя отменить: сначала переспрашиваем. */
function Sure({ label, yes, onYes }: { label: string; yes: string; onYes: () => void }) {
  const { t } = useI18n()
  const [asking, setAsking] = useState(false)
  if (!asking)
    return (
      <button type="button" className="link-btn link-btn--danger" onClick={() => setAsking(true)}>
        {label}
      </button>
    )
  return (
    <span className="confirm">
      <button type="button" className="btn btn--danger" onClick={() => (setAsking(false), onYes())}>
        {yes}
      </button>
      <button type="button" className="btn btn--quiet" onClick={() => setAsking(false)}>
        {t.mine.no}
      </button>
    </span>
  )
}

function Empty({ text, href, children }: { text: string; href: string; children: ReactNode }) {
  const { lang } = useI18n()
  return (
    <div className="mine__empty">
      <p>{text}</p>
      <Link href={`/${lang}${href}`} className="btn btn--primary">
        {children}
      </Link>
    </div>
  )
}

/* ---------- заказы ---------- */

function OrderCard({ order: o, children }: { order: Order; children?: ReactNode }) {
  const { t, lang } = useI18n()
  return (
    <li className="step">
      <header>
        <b>№ {o.id}</b>
        <span className={`tag tag--${o.status}`}>{ORDER_STATUS[lang][o.status]}</span>
        <small>{formatMoment(o.createdAt, lang)}</small>
      </header>
      <p>{summary(o)}</p>
      <strong>
        {formatPrice(o.total)} {t.currency}
      </strong>
      <footer>
        <Link className="btn btn--quiet" href={`/${lang}/order/${o.track_token}`}>
          {isFinal(o.status) ? t.mine.more : t.mine.track}
        </Link>
        {o.pay_url && /^https:\/\//.test(o.pay_url) && !isFinal(o.status) && (
          <a className="btn btn--primary" href={o.pay_url} onClick={() => canLinkPay(o.payment_method) && markPayStarted(o.track_token, o.payment_method, lang)}>
            {t.track.pay}
          </a>
        )}
        <RepeatButton order={o} />
        {children}
      </footer>
    </li>
  )
}

function Orders() {
  const { t } = useI18n()
  const { list, error, run } = useList<Order>('/orders/my')
  return (
    <>
      <Problem text={error} />
      {list?.length === 0 && (
        <Empty text={t.mine.noOrders} href="/menu">
          {t.cart.toMenu}
        </Empty>
      )}
      <ul className="mine__list">
        {list?.map((o) => (
          <OrderCard key={o.id} order={o}>
            {o.can_cancel && <Sure label={t.mine.cancel} yes={t.mine.yesCancel} onYes={() => run(() => authed(`/orders/my/${o.id}/cancel`, { method: 'POST', body: {} }))} />}
          </OrderCard>
        ))}
      </ul>
    </>
  )
}

/** Ссылка на отслеживание работает и без входа: показываем заказы, сделанные с этого устройства. */
function DeviceOrders() {
  const { t } = useI18n()
  const [orders, setOrders] = useState<Order[]>([])
  useEffect(() => {
    let live = true
    void Promise.allSettled(recentOrders().map((r) => api<Order>(`/orders/track/${encodeURIComponent(r.token)}`).then((o) => ({ ...o, track_token: r.token })))).then(
      (list) => live && setOrders(list.flatMap((x) => (x.status === 'fulfilled' ? [x.value] : []))),
    )
    return () => {
      live = false
    }
  }, [])
  if (!orders.length) return null
  return (
    <section>
      <h2 className="profile__sub">{t.mine.fromDevice}</h2>
      <ul className="mine__list">
        {orders.map((o) => (
          <OrderCard key={o.id} order={o} />
        ))}
      </ul>
    </section>
  )
}

/* ---------- брони ---------- */

function Bookings() {
  const { t, lang } = useI18n()
  const { list, error, run } = useList<Reservation>('/reservations/my')
  return (
    <>
      <Problem text={error} />
      {list?.length === 0 && (
        <Empty text={t.mine.noBookings} href="/booking">
          {t.hero.book}
        </Empty>
      )}
      <ul className="mine__list">
        {list?.map((r) => (
          <li className="step" key={r.id}>
            <header>
              <b>{formatMoment(r.reserved_at, lang)}</b>
              <span className={`tag tag--${r.status}`}>{MY_RESERVATION_STATUS[lang][r.status] ?? r.status}</span>
            </header>
            <p>
              {t.booking.guests}: {r.guests}
              {r.table_label && ` · ${r.table_label}`}
              {r.comment && ` · ${r.comment}`}
            </p>
            {(r.status === 'pending' || r.status === 'confirmed') && (
              <footer>
                <Sure label={t.mine.cancel} yes={t.mine.yesCancel} onYes={() => run(() => authed(`/reservations/my/${r.id}/cancel`, { method: 'POST', body: {} }))} />
              </footer>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

/* ---------- адреса ---------- */

function Addresses({ list }: { list: Address[] }) {
  const { t, lang } = useI18n()
  const [editing, setEditing] = useState<Address | 'new' | null>(null)
  const [error, setError] = useState('')
  const remove = async (id: number) => {
    setError('')
    try {
      await authed(`/customer/addresses/${id}`, { method: 'DELETE' })
      await loadProfile()
    } catch (err) {
      setError(errorText(err, lang))
    }
  }
  return (
    <>
      <Problem text={error} />
      <ul className="mine__list">
        {list.map((a) => (
          <li className="step address" key={a.id}>
            <header>
              <Icon name="pin" size={22} />
              <b>{a.title}</b>
            </header>
            <p>{a.address}</p>
            <footer>
              <button type="button" className="btn btn--quiet" onClick={() => setEditing(a)}>
                {t.mine.edit}
              </button>
              <Sure label={t.mine.remove} yes={t.mine.yesRemove} onYes={() => void remove(a.id)} />
            </footer>
          </li>
        ))}
        {list.length < MAX_ADDRESSES && (
          <li>
            <button type="button" className="address-new" onClick={() => setEditing('new')}>
              <Icon name="plus" size={24} />
              {list.length ? t.mine.newAddress : t.mine.firstAddress}
            </button>
          </li>
        )}
      </ul>
      {editing && (
        <Modal wide title={editing === 'new' ? t.mine.newAddress : t.mine.editAddress} closeLabel={t.cart.close} onClose={() => setEditing(null)}>
          <AddressForm
            value={editing === 'new' ? null : editing}
            taken={list.map((a) => a.title)}
            onSave={async (next) => {
              if (editing === 'new') await addAddress(next)
              else {
                await authed(`/customer/addresses/${editing.id}`, { method: 'PUT', body: next })
                await loadProfile()
              }
              setEditing(null)
            }}
          />
        </Modal>
      )}
    </>
  )
}

/* ---------- данные и устройства ---------- */

function Details({ session }: { session: Session }) {
  return (
    <div className="profile__details">
      <NameForm session={session} />
      <Devices />
    </div>
  )
}

function NameForm({ session }: { session: Session }) {
  const { t, lang } = useI18n()
  const [name, setName] = useState(session.name)
  const [state, setState] = useState<'' | 'busy' | 'saved'>('')
  const [error, setError] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (name.trim().length < 2) return setError(t.order.errors.name)
    setState('busy')
    try {
      await saveName(name.trim())
      setState('saved')
    } catch (err) {
      setError(errorText(err, lang))
      setState('')
    }
  }
  return (
    <form className="step" onSubmit={submit} noValidate>
      <div className="form-row">
        <Field label={t.order.name} error={error || false}>
          <input className="input" type="text" autoComplete="name" placeholder={t.order.namePh} value={name} maxLength={150} onChange={(e) => (setName(e.target.value), setError(''), setState(''))} />
        </Field>
        <div className="field">
          <span className="field__label">{t.order.phone}</span>
          <div className="input phone-ok">
            <Icon name="check" size={18} />
            <b>{fullPhone(session.phone)}</b>
          </div>
          <small className="field__hint">{t.mine.phoneHint}</small>
        </div>
      </div>
      <button className="btn btn--primary btn--big" disabled={state === 'busy' || (name.trim() === session.name && state !== 'saved')}>
        {state === 'saved' && <Icon name="check" size={20} />}
        {state === 'saved' ? t.mine.saved : t.mine.save}
      </button>
    </form>
  )
}

/** «Chrome, Android» из длинной подписи браузера. */
function deviceName(agent: string | null) {
  const ua = agent ?? ''
  const pick = (list: Array<[RegExp, string]>) => list.find(([pattern]) => pattern.test(ua))?.[1]
  const browser = pick([[/Telegram/i, 'Telegram'], [/Instagram/i, 'Instagram'], [/YaBrowser/i, 'Yandex'], [/Edg/i, 'Edge'], [/OPR|Opera/i, 'Opera'], [/SamsungBrowser/i, 'Samsung Internet'], [/Firefox|FxiOS/i, 'Firefox'], [/Chrome|CriOS/i, 'Chrome'], [/Safari/i, 'Safari']])
  const system = pick([[/iPhone/i, 'iPhone'], [/iPad/i, 'iPad'], [/Android/i, 'Android'], [/Windows/i, 'Windows'], [/Mac OS|Macintosh/i, 'Mac'], [/Linux/i, 'Linux']])
  return { name: [browser, system].filter(Boolean).join(', '), phone: /iPhone|Android|Mobile/i.test(ua) }
}

function Devices() {
  const { t, lang } = useI18n()
  const { list, error, run } = useList<Device>('/customer/sessions')
  const [failed, setFailed] = useState('')
  const everywhere = async () => {
    setFailed('')
    try {
      await logout(true)
    } catch (err) {
      // 401 — вход уже закрыт, просто выходим здесь.
      if (err instanceof ApiError && err.status === 401) await logout()
      else setFailed(errorText(err, lang))
    }
  }
  return (
    <section className="step devices">
      <h2>{t.mine.devices}</h2>
      <p>{t.mine.devicesLead}</p>
      <Problem text={failed || error} />
      <ul>
        {list?.map((d) => {
          const device = deviceName(d.user_agent)
          return (
            <li key={d.id}>
              <Icon name={device.phone ? 'phone' : 'laptop'} size={22} />
              <span>
                <b>{device.name || t.mine.unknownDevice}</b>
                <small>{d.current ? t.mine.thisDevice : `${t.mine.lastSeen} ${formatMoment(d.last_used_at ?? d.created_at, lang)}`}</small>
              </span>
              {!d.current && <Sure label={t.mine.kick} yes={t.mine.yesKick} onYes={() => run(() => authed(`/customer/sessions/${d.id}`, { method: 'DELETE' }))} />}
            </li>
          )
        })}
      </ul>
      <footer>
        <button type="button" className="btn btn--quiet" onClick={() => void logout()}>
          {t.mine.logout}
        </button>
        <Sure label={t.mine.logoutAll} yes={t.mine.yesLogoutAll} onYes={() => void everywhere()} />
      </footer>
    </section>
  )
}
