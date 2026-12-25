'use client'

import { useEffect, useId, useState } from 'react'
import { api, ApiError, errorText } from '@/lib/api'
import { useI18n } from './app'
import { loadCustomer } from './fields'
import { Modal } from './Modal'
import { getSession } from './session'
import { Icon } from './ui'

const KEY = 'mondi-reviewed'
const COMMENT_MAX = 255
const NAME_MAX = 100

/** Заказы, за которые гость уже поставил оценку: второй раз не спрашиваем. */
function reviewed(): number[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(list) ? list.filter((x) => Number.isInteger(x)) : []
  } catch {
    return []
  }
}
const remember = (orderId: number) => {
  try {
    localStorage.setItem(KEY, JSON.stringify([orderId, ...reviewed().filter((x) => x !== orderId)].slice(0, 60)))
  } catch {}
}

const STAR = 'M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.700-4.600 6.500-.9z'

/** Пять звёзд: работают с клавиатуры как обычные переключатели, при наведении показывают будущую оценку. */
function Stars({ value, onChange, label, of, words }: { value: number; onChange: (n: number) => void; label: string; of: (n: number) => string; words: readonly string[] }) {
  const [hover, setHover] = useState(0)
  const name = useId()
  const shown = hover || value
  return (
    <fieldset className="stars" onMouseLeave={() => setHover(0)}>
      <legend className="visually-hidden">{label}</legend>
      <div className="stars__row">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= shown ? 'is-on' : ''} onMouseEnter={() => setHover(n)}>
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} aria-label={`${of(n)} — ${words[n - 1]}`} />
            <svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true">
              <path d={STAR} />
            </svg>
          </label>
        ))}
      </div>
      <p className="stars__word" aria-hidden="true">{shown ? words[shown - 1] : '\u00a0'}</p>
    </fieldset>
  )
}

/**
 * Оценка и отзыв о кафе. Отзыв не привязан к заказу и на сайте не показывается — его читает только кафе в панели.
 * orderId нужен лишь затем, чтобы не просить оценку за один заказ дважды.
 */
export function ReviewForm({ orderId, askName = false, onDone }: { orderId?: number; askName?: boolean; onDone?: () => void }) {
  const { t, lang } = useI18n()
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [name, setName] = useState('')
  const [known, setKnown] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [sent, setSent] = useState(false)
  // Имя гостя, который вошёл или уже заказывал с этого устройства, подставляем сами.
  useEffect(() => setKnown((getSession()?.name || loadCustomer().name || '').trim().slice(0, NAME_MAX)), [])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!rating || busy) return
    setBusy(true)
    setFailure('')
    const who = (known || name).trim()
    try {
      // Сервер ждёт поле comment всегда: гость ничего не написал — уходит пустая строка.
      await api('/comments', { method: 'POST', body: { target_type: 'restaurant', rating, comment: comment.trim(), ...(who ? { full_name: who } : {}) } })
      if (orderId) remember(orderId)
      setSent(true)
      onDone?.()
    } catch (err) {
      setFailure(err instanceof ApiError && err.status === 429 ? t.review.wait : errorText(err, lang))
    } finally {
      setBusy(false)
    }
  }

  if (sent) {
    return (
      <div className="rate__thanks" role="status" data-review-sent>
        <span><Icon name="check" size={26} /></span>
        <div>
          <b>{t.review.thanks}</b>
          <p>{t.review.thanksText}</p>
        </div>
      </div>
    )
  }
  return (
    <form className="rate__form" onSubmit={send} noValidate data-review>
      <Stars value={rating} onChange={(n) => (setRating(n), setFailure(''))} label={t.review.stars} of={t.review.of} words={t.review.words} />
      {tried && !rating && <p className="form-error" role="alert">{t.review.pick}</p>}
      {rating > 0 && (
        <>
          <label className="field">
            <span className="field__label">{t.review.comment}</span>
            <textarea className="input" rows={3} maxLength={COMMENT_MAX} value={comment} onChange={(e) => setComment(e.target.value)} />
            <small className="field__hint">{t.review.commentHint} · {comment.length}/{COMMENT_MAX}</small>
          </label>
          {askName && !known && (
            <label className="field">
              <span className="field__label">{t.review.name}</span>
              <input className="input" maxLength={NAME_MAX} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
              <small className="field__hint">{t.review.commentHint}</small>
            </label>
          )}
        </>
      )}
      {failure && <p className="form-error" role="alert">{failure}</p>}
      <button type="submit" className="btn btn--primary btn--wide" disabled={busy}>{t.review.send}</button>
    </form>
  )
}

/** Блок на странице заказа: появляется, когда заказ доставлен или выдан, и только один раз на заказ. */
export function OrderReview({ orderId }: { orderId: number }) {
  const { t } = useI18n()
  // null — ещё не знаем (память браузера читается после загрузки страницы).
  const [show, setShow] = useState<boolean | null>(null)
  useEffect(() => setShow(!reviewed().includes(orderId)), [orderId])
  if (!show) return null
  return (
    <section className="step rate" aria-labelledby="rate-title">
      <div className="rate__head">
        <h2 id="rate-title">{t.review.title}</h2>
        <p>{t.review.text}</p>
      </div>
      <ReviewForm orderId={orderId} />
    </section>
  )
}

/** Ссылка в подвале: отзыв можно оставить и без заказа. */
export function ReviewLink() {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="footer__review" onClick={() => setOpen(true)} data-review-open>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
          <path d={STAR} />
        </svg>
        {t.review.link}
      </button>
      {open && (
        <Modal title={t.review.title} closeLabel={t.cart.close} onClose={() => setOpen(false)}>
          <div className="rate rate--modal">
            <p className="rate__lead">{t.review.textSite}</p>
            <ReviewForm askName />
          </div>
        </Modal>
      )}
    </>
  )
}
