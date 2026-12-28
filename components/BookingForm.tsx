'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'motion/react'
import { ApiError, cafeIso, errorText, type Reservation } from '@/lib/api'
import { formatPrice } from '@/lib/format'
import { plural } from '@/lib/i18n'
import { Contact } from './account'
import { useI18n } from './app'
import { useCart } from './cart'
import { cafeNow, Done, Field, Honeypot, SlotPicker, useDateLabel, type Slot } from './fields'
import { HallPicker, type PickedTable } from './HallPicker'
import { useLiveMenu } from './live'
import { closedErrorText, closedText, isClosedError, useOrdering } from './ordering'
import { authed, login, useAccount, useCountdown } from './session'
import { Icon } from './ui'
import { CallInstead, useBotEnabled } from './Verify'

const BOOKING_DRAFT = 'mondi-booking-draft'

/** Бронь столика: день, время, гости. Имя и телефон — из профиля. По желанию — блюда из корзины к приходу. */
export function BookingForm() {
  const { t, lang } = useI18n()
  const cart = useCart()
  const live = useLiveMenu()
  const bot = useBotEnabled()
  const session = useAccount()
  const dateLabel = useDateLabel()
  const [slot, setSlot] = useState<Slot>({ date: '', time: '', guests: 2 })
  const [comment, setComment] = useState('')
  const [table, setTable] = useState<PickedTable | null>(null)
  const [preorder, setPreorder] = useState(true)
  const [trap, setTrap] = useState('')
  const [errors, setErrors] = useState<Record<string, boolean>>({})
  const [failure, setFailure] = useState('')
  const [sending, setSending] = useState(false)
  const [booked, setBooked] = useState<Reservation | null>(null)
  const [today, setToday] = useState('')
  const [wait, startWait] = useCountdown()
  const busy = useRef(false)

  // Черновик брони живёт до закрытия вкладки: за входом гость уходит в Telegram и возвращается на эту же страницу.
  const restored = useRef(false)
  useEffect(() => {
    const day = cafeNow().date
    setToday(day)
    try {
      const d = JSON.parse(sessionStorage.getItem(BOOKING_DRAFT) || 'null') as { slot?: Slot; comment?: string; table?: PickedTable | null; preorder?: boolean } | null
      if (d?.slot?.date && d.slot.date >= day) {
        setSlot(d.slot)
        setComment(d.comment ?? '')
        setTable(d.table ?? null)
        setPreorder(d.preorder !== false)
      }
    } catch {
      /* приватный режим */
    }
    restored.current = true
  }, [])
  useEffect(() => {
    if (!restored.current || !slot.date) return
    try {
      if (booked) sessionStorage.removeItem(BOOKING_DRAFT)
      else sessionStorage.setItem(BOOKING_DRAFT, JSON.stringify({ slot, comment, table, preorder }))
    } catch {
      /* приватный режим */
    }
  }, [slot, comment, table, preorder, booked])

  // То, что закончилось, к приходу не приготовят: в предзаказ берём только доступное.
  const food = cart.items.filter((x) => live?.get(x.id)?.available !== false)
  const withFood = preorder && food.length > 0
  // Бронь можно остановить отдельно от заказов; блюда к брони зависят от неё же, а не от «в зале».
  const ordering = useOrdering()
  const closed = !ordering.booking.is_open
  const foodCount = food.reduce((n, x) => n + x.qty, 0)
  const post = async () => {
    if (busy.current) return
    busy.current = true
    setSending(true)
    setFailure('')
    let again = false
    try {
      const { reservation } = await authed<{ reservation: Reservation }>('/reservations', {
        method: 'POST',
        body: {
          reserved_at: cafeIso(slot.date, slot.time),
          guests: slot.guests,
          ...(table ? { table_id: table.id } : {}),
          ...(comment.trim() ? { comment: comment.trim() } : {}),
          ...(withFood ? { items: food.map((x) => ({ menu_id: x.id, quantity: x.qty })) } : {}),
          website: trap,
        },
      })
      if (withFood) food.forEach((x) => cart.setQty(x.id, 0))
      setBooked(reservation)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        // Сессия закрыта: гость входит заново, и бронь уходит сама.
        again = Boolean(await login(true))
      } else if (isClosedError(err)) {
        // Бронь остановили, пока гость заполнял форму.
        setFailure(await closedErrorText(err as ApiError, 'booking', lang, t.paused))
      } else {
        if (err instanceof ApiError && err.retryAfter) startWait(err.retryAfter)
        // Стол успели занять: снимаем выбор, план покажет его занятым.
        if (err instanceof ApiError && err.status === 409) setTable(null)
        setFailure(errorText(err, lang))
      }
    } finally {
      busy.current = false
      setSending(false)
    }
    if (again) void post()
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (sending || wait > 0) return
    const found = { date: !slot.date, time: !slot.time }
    setErrors(found)
    if (Object.values(found).some(Boolean)) {
      requestAnimationFrame(() => document.querySelector('.booking-form .has-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
      return
    }
    if (await login()) void post()
  }

  if (booked) {
    return (
      <div className="booking-form booking-form--done">
        <Done title={t.booking.done.title} text={t.booking.done.text} label={t.booking.done.number} number={`№ ${booked.id}`} note={today && t.booking.summary(dateLabel(slot.date, today), slot.time, slot.guests) + (booked.table_label ? ` · ${booked.table_label}` : '')}>
          <Link className="btn btn--primary" href={`/${lang}/profile?tab=bookings`}>
            {t.booking.done.mine}
          </Link>
          <button
            type="button"
            className="btn btn--quiet"
            onClick={() => {
              setBooked(null)
              setComment('')
              setTable(null)
            }}
          >
            {t.booking.done.again}
          </button>
        </Done>
      </div>
    )
  }

  return (
    <>
      <form className="booking-form" onSubmit={submit} noValidate>
        <SlotPicker
          value={slot}
          onChange={(next) => {
            setSlot(next)
            setFailure('')
            setErrors((list) => ({ ...list, date: false, time: false }))
          }}
          errors={errors}
        />

        <HallPicker date={slot.date} time={slot.time} guests={slot.guests} value={table} onChange={setTable} />

        <Contact session={session} />

        <Field label={t.booking.comment}>
          <textarea className="input" rows={2} placeholder={t.booking.commentPh} value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} />
        </Field>

        {food.length > 0 ? (
          <label className="check">
            <input type="checkbox" checked={preorder} onChange={(e) => setPreorder(e.target.checked)} />
            <span className="check__box" aria-hidden="true">
              <Icon name="check" size={14} />
            </span>
            <span>
              {t.booking.preorder}
              <small>
                {foodCount} {plural(foodCount, t.cart.items)} · {formatPrice(food.reduce((n, x) => n + x.qty * x.price, 0))} {t.currency}
              </small>
            </span>
          </label>
        ) : (
          <p className="form-note">
            {t.booking.preorderEmpty}{' '}
            <Link href={`/${lang}/menu`}>
              {t.nav.menu} <Icon name="arrow" size={14} />
            </Link>
          </p>
        )}

        <Honeypot value={trap} onChange={setTrap} />

        {closed && (
          <div className="paused paused--all" role="status" data-paused="booking">
            <b>{t.paused.booking}</b>
            <p>{closedText(ordering.booking, lang, t.paused)}</p>
          </div>
        )}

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
          <button type="submit" className="btn btn--primary btn--wide btn--big" disabled={sending || wait > 0 || closed}>
            {closed ? t.paused.booking : wait > 0 ? t.verify.wait(wait) : sending ? t.booking.sending : t.booking.submit}
            {!closed && !sending && wait === 0 && slot.date && slot.time && today && <small>{t.booking.summary(dateLabel(slot.date, today), slot.time, slot.guests)}</small>}
          </button>
        )}
      </form>

    </>
  )
}
