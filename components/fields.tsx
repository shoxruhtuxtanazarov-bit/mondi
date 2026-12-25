'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { formatPhone, phoneDigits } from '@/lib/format'
import { site } from '@/lib/site'
import { useI18n } from './app'
import { EASE, Icon, Segmented } from './ui'

/* ---------- запоминаем гостя ---------- */

// Телефон подставляем в окно входа. Имя и адрес остались с прежней версии сайта:
// они помогут гостю заполнить профиль при первом входе.
const CUSTOMER_KEY = 'mondi-customer'
export type Customer = { name?: string; phone?: string; address?: string; point?: { lat: number; lng: number } | null }

export function loadCustomer(): Customer {
  try {
    return JSON.parse(localStorage.getItem(CUSTOMER_KEY) || '{}') || {}
  } catch {
    return {}
  }
}

// Черновик заказа: живёт до закрытия вкладки.
export const DRAFT_KEY = 'mondi-order-draft'

/** Адрес прежней версии сайта больше не нужен: гость сохранил его в профиле или ввёл другой. */
export function forgetAddress() {
  saveCustomer({ address: undefined, point: undefined })
}

export function forgetCustomer() {
  try {
    localStorage.removeItem(CUSTOMER_KEY)
    sessionStorage.removeItem(DRAFT_KEY)
  } catch {
    /* приватный режим */
  }
}

export function saveCustomer(patch: Customer) {
  try {
    localStorage.setItem(CUSTOMER_KEY, JSON.stringify({ ...loadCustomer(), ...patch }))
  } catch {
    /* приватный режим */
  }
}

/* ---------- время кафе ---------- */

/** Сегодняшняя дата и минуты от полуночи по времени кафе (Ташкент), где бы ни был гость. */
export function cafeNow() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: site.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00'
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) }
}

const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

const pad = (n: number) => String(n).padStart(2, '0')
const toTime = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`

// Столик можно занять с открытия и не позже чем за час до закрытия, шаг — полчаса.
const FIRST_SLOT = site.hours.open * 60
const LAST_SLOT = site.hours.close * 60 - 60
const PERIODS = [
  { key: 'morning', from: FIRST_SLOT, to: 12 * 60 },
  { key: 'day', from: 12 * 60, to: 17 * 60 },
  { key: 'evening', from: 17 * 60, to: LAST_SLOT + 30 },
] as const
type PeriodKey = (typeof PERIODS)[number]['key']
const periodOf = (minutes: number): PeriodKey => PERIODS.find((p) => minutes < p.to)?.key ?? 'evening'

const PERIOD_LABELS: Record<'ru' | 'uz', Record<PeriodKey, string>> = {
  ru: { morning: 'Утро', day: 'День', evening: 'Вечер' },
  uz: { morning: 'Tong', day: 'Kunduzi', evening: 'Kechqurun' },
}

export type Slot = { date: string; time: string; guests: number }

/** «2026-12-16» → «Завтра» / «ср, 16 декабря» */
export function useDateLabel() {
  const { t } = useI18n()
  return (date: string, today: string) => {
    if (date === today) return t.booking.today
    if (date === addDays(today, 1)) return t.booking.tomorrow
    const d = new Date(`${date}T00:00:00Z`)
    return `${t.booking.weekdays[d.getUTCDay()]}, ${d.getUTCDate()} ${t.booking.months[d.getUTCMonth()]}`
  }
}

const GUESTS = [1, 2, 3, 4, 5, 6, 8]
const MANY = 10
const MAX_GUESTS = 50

/**
 * Выбор дня, времени и числа гостей — для брони и для заказа ко времени.
 * maxDays — на сколько дней вперёд можно выбрать, lead — за сколько минут самое раннее.
 */
export function SlotPicker({
  value,
  onChange,
  errors,
  guests = true,
  maxDays = 30,
  lead = 35,
}: {
  value: Slot
  onChange: (next: Slot) => void
  errors?: { date?: boolean; time?: boolean }
  guests?: boolean
  maxDays?: number
  lead?: number
}) {
  const { t, lang } = useI18n()
  const label = useDateLabel()
  const [now, setNow] = useState<{ date: string; minutes: number } | null>(null)
  const [period, setPeriod] = useState<PeriodKey>('evening')

  // «Сегодня» знает только браузер гостя, поэтому дни считаем после загрузки страницы.
  useEffect(() => {
    const current = cafeNow()
    setNow(current)
    // Сразу предлагаем разумное: сегодня вечером, а если уже поздно — завтра.
    const earliest = Math.max(FIRST_SLOT, Math.ceil((current.minutes + lead) / 30) * 30)
    const lateToday = earliest > LAST_SLOT
    const date = lateToday ? addDays(current.date, 1) : current.date
    const preferred = lateToday ? 19 * 60 : Math.max(earliest, Math.min(19 * 60, LAST_SLOT))
    const [h, m] = value.time.split(':').map(Number)
    setPeriod(periodOf(value.time ? h * 60 + m : preferred))
    if (!value.date) onChange({ ...value, date, time: toTime(preferred) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const days = useMemo(() => (now ? Array.from({ length: 7 }, (_, i) => addDays(now.date, i)) : []), [now])
  const earliest = now && value.date === now.date ? now.minutes + lead : 0
  const active = PERIODS.find((p) => p.key === period) ?? PERIODS[2]
  const slots = []
  for (let m = active.from; m < active.to && m <= LAST_SLOT; m += 30) slots.push(m)
  const customDate = Boolean(value.date) && !days.includes(value.date)

  const pickDate = (date: string) => {
    // На сегодня прошедшее время недоступно — сбрасываем его, если оно уже позади.
    const [h, m] = value.time.split(':').map(Number)
    const passed = now && date === now.date && h * 60 + m < now.minutes + lead
    onChange({ ...value, date, time: passed ? '' : value.time })
  }

  return (
    <div className="slot">
      <div className={`field ${errors?.date ? 'has-error' : ''}`}>
        <span className="field__label">
          <Icon name="calendar" size={16} /> {t.booking.date}
        </span>
        <div className="chips chips--scroll">
          {days.length === 0 && Array.from({ length: 5 }, (_, i) => <span className="chip chip--skeleton" key={i} />)}
          {days.map((date) => {
            const d = new Date(`${date}T00:00:00Z`)
            const near = now && (date === now.date || date === addDays(now.date, 1))
            return (
              <button key={date} type="button" className={`chip chip--day ${value.date === date ? 'is-active' : ''}`} aria-pressed={value.date === date} onClick={() => pickDate(date)}>
                <small>{near ? label(date, now.date) : t.booking.weekdays[d.getUTCDay()]}</small>
                <b>{d.getUTCDate()}</b>
              </button>
            )
          })}
          {now && maxDays > 7 && (
            <label className={`chip chip--day chip--date ${customDate ? 'is-active' : ''}`}>
              <small>{customDate ? label(value.date, now.date) : t.booking.otherDate}</small>
              <b>
                <Icon name="calendar" size={18} />
              </b>
              <input type="date" min={now.date} max={addDays(now.date, maxDays - 1)} value={customDate ? value.date : ''} onChange={(e) => e.target.value && pickDate(e.target.value)} aria-label={t.booking.otherDate} />
            </label>
          )}
        </div>
      </div>

      <div className={`field ${errors?.time ? 'has-error' : ''}`}>
        <span className="field__label">
          <Icon name="clock" size={16} /> {t.booking.time}
        </span>
        <Segmented name="period" value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ key: p.key, label: PERIOD_LABELS[lang][p.key] }))} />
        <div className="chips chips--times">
          {slots.map((m) => {
            const time = toTime(m)
            return (
              <button key={m} type="button" className={`chip ${value.time === time ? 'is-active' : ''}`} aria-pressed={value.time === time} disabled={m < earliest} onClick={() => onChange({ ...value, time })}>
                {time}
              </button>
            )
          })}
        </div>
      </div>

      {guests && (
      <div className="field">
        <span className="field__label">
          <Icon name="users" size={16} /> {t.booking.guests}
        </span>
        <div className="chips chips--guests">
          {GUESTS.map((n) => (
            <button key={n} type="button" className={`chip ${value.guests === n ? 'is-active' : ''}`} aria-pressed={value.guests === n} onClick={() => onChange({ ...value, guests: n })}>
              {n}
            </button>
          ))}
          <button type="button" className={`chip ${value.guests >= MANY ? 'is-active' : ''}`} aria-pressed={value.guests >= MANY} onClick={() => onChange({ ...value, guests: Math.max(MANY, value.guests) })}>
            {MANY}+
          </button>
        </div>
        {value.guests >= MANY && (
          <div className="many">
            {t.booking.guestsMany}
            <span className="stepper stepper--small">
              <button type="button" disabled={value.guests <= MANY} onClick={() => onChange({ ...value, guests: value.guests - 1 })} aria-label={t.cart.decrease}>
                <Icon name="minus" size={16} />
              </button>
              <span aria-live="polite">{value.guests}</span>
              <button type="button" disabled={value.guests >= MAX_GUESTS} onClick={() => onChange({ ...value, guests: value.guests + 1 })} aria-label={t.cart.increase}>
                <Icon name="plus" size={16} />
              </button>
            </span>
          </div>
        )}
      </div>
      )}
    </div>
  )
}

/* ---------- поля ---------- */

export function Field({ label, error, children, hint }: { label: string; error?: string | false; children: ReactNode; hint?: string }) {
  return (
    <label className={`field ${error ? 'has-error' : ''}`}>
      <span className="field__label">{label}</span>
      {children}
      {error ? (
        <small className="field__error" role="alert">
          {error}
        </small>
      ) : (
        hint && <small className="field__hint">{hint}</small>
      )}
    </label>
  )
}

/** Телефон: «+998» уже стоит, гость вводит только 9 цифр, пробелы расставляются сами. */
export function PhoneInput({ value, onChange }: { value: string; onChange: (digits: string) => void }) {
  return (
    <span className="input input--phone">
      <span aria-hidden="true">+998</span>
      <input
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        placeholder="90 123 45 67"
        value={formatPhone(value)}
        onChange={(e) => onChange(phoneDigits(e.target.value))}
      />
    </span>
  )
}

/** Невидимое поле-ловушка: человек его не заполнит, а бот-спамер заполнит и выдаст себя. */
export function Honeypot({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="hp" aria-hidden="true">
      <label>
        Website
        <input type="text" name="website" tabIndex={-1} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
    </div>
  )
}

/* ---------- готово ---------- */

export function Done({ title, text, label, number, note, children }: { title: string; text: string; label: string; number: string; note?: string; children: ReactNode }) {
  return (
    <motion.div className="done" role="status" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, ease: EASE }}>
      <svg viewBox="0 0 80 80" width="88" height="88" aria-hidden="true">
        <motion.circle cx="40" cy="40" r="36" fill="none" stroke="currentColor" strokeWidth="2" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8, ease: 'easeInOut' }} />
        <motion.path d="M25 41l10 10 20-22" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.45, delay: 0.6 }} />
      </svg>
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="done__number">
        <span>{label}</span>
        <strong>{number}</strong>
        {note && <small>{note}</small>}
      </div>
      <div className="done__actions">{children}</div>
    </motion.div>
  )
}
